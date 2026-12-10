<?php
declare(strict_types=1);

// Public, read-only API: anyone on the network can browse and download.
require __DIR__ . '/lib/bootstrap.php';

$action = (string)param('a', '');

switch ($action) {
    case 'list':
        json_out(folder_listing(int_param('folder')));

    case 'search':
        // files and folders whose name (or file description) matches, inside a folder and its subfolders
        $q = trim((string)param('q', ''));
        if (mb_strlen($q) < 2) {
            json_out(['files' => [], 'folders' => []]);
        }
        $scope = int_param('folder');
        $like  = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $q) . '%';
        $within = '';
        $args   = [];
        if ($scope > 0) {
            $ids    = folder_descendants($scope);
            $within = ' AND folder_id IN (' . implode(',', array_map('intval', $ids)) . ')';
        }
        $st = db()->prepare("SELECT * FROM files
                             WHERE (name LIKE ? ESCAPE '\' OR description LIKE ? ESCAPE '\')$within
                             ORDER BY name COLLATE NOCASE LIMIT 300");
        $st->execute([$like, $like]);
        $files = array_map(fn($f) => file_row($f, true), $st->fetchAll());

        $fwithin = $scope > 0 ? ' AND id IN (' . implode(',', array_map('intval', array_diff(folder_descendants($scope), [$scope]) ?: [-1])) . ')' : '';
        $st = db()->prepare("SELECT id FROM folders WHERE id > 0 AND name LIKE ? ESCAPE '\'$fwithin ORDER BY name COLLATE NOCASE LIMIT 100");
        $st->execute([$like]);
        $folders = [];
        foreach ($st->fetchAll() as $r) {
            $row = folder_summary((int)$r['id']);
            if ($row) {
                $folders[] = $row;
            }
        }
        json_out(['files' => $files, 'folders' => $folders]);

    case 'recent':
        $rows = db()->query('SELECT * FROM files ORDER BY created_at DESC, id DESC LIMIT 60')->fetchAll();
        json_out(['files' => array_map(fn($f) => file_row($f, true), $rows)]);

    case 'tree':
        json_out(['folders' => folder_tree(), 'categories' => categories()]);

    case 'download':
    case 'raw':
        $file = get_file(int_param('id'));
        if (!$file) {
            http_response_code(404);
            exit('File not found.');
        }
        $inline = $action === 'raw';
        $mime   = $file['mime'];
        if ($inline) {
            $kind = file_kind($mime, $file['name']);
            if ($kind === 'none') {
                http_response_code(415);
                exit('No preview for this file type.');
            }
            if ($kind === 'text') {
                $mime = 'text/plain; charset=utf-8';
            }
        }
        // Count a download once: on a full request or on the first byte range.
        $range = $_SERVER['HTTP_RANGE'] ?? '';
        if (!$inline && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET'
            && ($range === '' || preg_match('/^bytes=0-/', $range))) {
            db()->prepare('UPDATE files SET downloads = downloads + 1 WHERE id = ?')->execute([$file['id']]);
        }
        send_file(BP_FILES . '/' . $file['stored'], $file['name'], $mime, $inline);
        exit;

    case 'zip':
        $folderId = int_param('folder');
        $folder   = get_folder($folderId);
        if (!$folder) {
            http_response_code(404);
            exit('Folder not found.');
        }
        $zipName = ($folderId === 0 ? 'IITKGP ' . site()['title'] : $folder['name']) . '.zip';
        if (!param('named')) {
            // Put the name in the URL itself, so every browser's save dialog shows it.
            $base = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'])), '/');
            header('Location: ' . $base . '/zip/' . $folderId . '/' . rawurlencode($zipName), true, 302);
            exit;
        }
        $zip = new SelectionZip();
        $zip->addFolder($folderId, '');
        if ($zip->count === 0) {
            http_response_code(404);
            exit('This folder has no files.');
        }
        $zip->send($zipName);
        exit;

    case 'zip_sel':
        // "Download selected": any mix of files and folders, as one ZIP.
        $ids = fn(string $k) => array_values(array_unique(array_filter(
            array_map('intval', explode(',', (string)param($k, ''))), fn($v) => $v > 0)));
        $fileIds   = array_slice($ids('files'), 0, 5000);
        $folderIds = array_slice($ids('folders'), 0, 500);
        $zip = new SelectionZip();
        foreach ($folderIds as $fid) {
            $f = get_folder($fid);
            if ($f) {
                $zip->addFolder($fid, $zip->uniqueName($f['name']) . '/');
            }
        }
        foreach ($fileIds as $id) {
            $f = get_file($id);
            if ($f) {
                $zip->addFile($f, '');
            }
        }
        if ($zip->count === 0) {
            http_response_code(404);
            exit('Nothing to download.');
        }
        // The page names the ZIP in the URL (zip/selected/<name>.zip); accept only that shape.
        $name = (string)param('name', '');
        if (!preg_match('/^IITKGP-selected-\d{8}-\d{6}\.zip$/', $name)) {
            $name = 'IITKGP-selected-' . date('Ymd-His') . '.zip';
        }
        $zip->send($name);
        exit;

    case 'logo':
        $logo = site_logo_file();
        if (!$logo) {
            http_response_code(404);
            exit;
        }
        header('Content-Type: ' . $logo['mime']);
        header('Content-Length: ' . filesize($logo['path']));
        header('Cache-Control: public, max-age=31536000, immutable');   // the URL carries a version
        header('X-Content-Type-Options: nosniff');
        header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox");
        readfile($logo['path']);
        exit;

    case 'info':
        json_out(['site' => site(), 'url' => lan_base_url()]);

    default:
        fail('Unknown action', 404);
}

/** Collects repository files into a streamed ZIP, keeping entry names unique. */
final class SelectionZip
{
    public int $count = 0;
    private ZipStream $zip;
    private array $names = [];

    public function __construct()
    {
        $this->zip = new ZipStream();
    }

    /** "setup.exe" -> "setup (2).exe" if that path is already in the archive. */
    public function uniqueName(string $path): string
    {
        $try = $path;
        $ext = pathinfo($path, PATHINFO_EXTENSION);
        $base = $ext !== '' ? substr($path, 0, -(strlen($ext) + 1)) : $path;
        for ($n = 2; isset($this->names[mb_strtolower($try)]); $n++) {
            $try = $base . " ($n)" . ($ext !== '' ? ".$ext" : '');
        }
        $this->names[mb_strtolower($try)] = true;
        return $try;
    }

    public function addFile(array $f, string $prefix): void
    {
        $path = BP_FILES . '/' . $f['stored'];
        if (is_file($path)) {
            $this->zip->add($path, $this->uniqueName($prefix . $f['name']), (int)filesize($path), (int)$f['created_at']);
            $this->count++;
        }
    }

    public function addFolder(int $id, string $prefix): void
    {
        $st = db()->prepare('SELECT * FROM files WHERE folder_id = ? ORDER BY name COLLATE NOCASE');
        $st->execute([$id]);
        foreach ($st->fetchAll() as $f) {
            $this->addFile($f, $prefix);
        }
        $st = db()->prepare('SELECT * FROM folders WHERE parent_id = ? ORDER BY name COLLATE NOCASE');
        $st->execute([$id]);
        foreach ($st->fetchAll() as $sub) {
            $this->addFolder((int)$sub['id'], $prefix . $sub['name'] . '/');
        }
    }

    public function send(string $name): void
    {
        $this->zip->send($name);
    }
}
