<?php
declare(strict_types=1);

require __DIR__ . '/_auth.php';

$action = (string)param('a', '');

// --- endpoints that work without a session -------------------------------
if ($action === 'setup') {
    if (admin_has_password()) {
        fail('Password already set', 409);
    }
    $pw = (string)param('password', '');
    if (strlen($pw) < 6) {
        fail('Use at least 6 characters.');
    }
    admin_set_password($pw);
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    json_out(['ok' => true]);
}

if ($action === 'login') {
    if (!admin_check_password((string)param('password', ''))) {
        usleep(600000);
        fail('Wrong password.', 401);
    }
    session_regenerate_id(true);
    $_SESSION['admin'] = true;
    json_out(['ok' => true]);
}

// --- everything below needs a logged-in admin + CSRF token ---------------
if (!admin_logged_in()) {
    fail('Not logged in', 401);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST'
    || !hash_equals($_SESSION['csrf'], (string)($_SERVER['HTTP_X_CSRF'] ?? ''))) {
    fail('Bad request token', 403);
}
session_write_close(); // don't hold the session lock during long uploads

function upload_key(): string
{
    $key = (string)param('key', '');
    if (!preg_match('/^[a-f0-9]{16,64}$/', $key)) {
        fail('Bad upload key');
    }
    return $key;
}

function part_path(string $key): string
{
    return BP_CHUNKS . '/' . $key . '.part';
}

function require_folder(int $id): array
{
    $f = get_folder($id);
    if (!$f) {
        fail('Folder not found', 404);
    }
    return $f;
}

function delete_folder_tree(int $id): int
{
    $removed = 0;
    foreach (array_reverse(folder_descendants($id)) as $fid) {
        $st = db()->prepare('SELECT id, stored FROM files WHERE folder_id = ?');
        $st->execute([$fid]);
        foreach ($st->fetchAll() as $f) {
            @unlink(BP_FILES . '/' . $f['stored']);
            db()->prepare('DELETE FROM files WHERE id = ?')->execute([$f['id']]);
            $removed++;
        }
        db()->prepare('DELETE FROM folders WHERE id = ?')->execute([$fid]);
    }
    return $removed;
}

switch ($action) {
    case 'logout':
        session_start();
        $_SESSION = [];
        session_destroy();
        json_out(['ok' => true]);

    case 'password':
        if (!admin_check_password((string)param('current', ''))) {
            fail('Current password is wrong.', 401);
        }
        $pw = (string)param('password', '');
        if (strlen($pw) < 6) {
            fail('Use at least 6 characters.');
        }
        admin_set_password($pw);
        json_out(['ok' => true]);

    case 'list':
        json_out(folder_listing(int_param('folder')));

    case 'stats':
        $row = db()->query('SELECT COUNT(*) AS files, COALESCE(SUM(size),0) AS bytes, COALESCE(SUM(downloads),0) AS downloads FROM files')->fetch();
        json_out([
            'files'     => (int)$row['files'],
            'bytes'     => (int)$row['bytes'],
            'downloads' => (int)$row['downloads'],
            'folders'   => (int)db()->query('SELECT COUNT(*) FROM folders')->fetchColumn(),
            'disk_free' => (int)@disk_free_space(BP_FILES),
            'disk_total'=> (int)@disk_total_space(BP_FILES),
            'url'       => lan_base_url(),
            'site'      => site(),
            'links'     => footer_links(),
            'default_links' => default_footer_links(),
            'logo'      => ['url' => logo_url('../'), 'custom' => site_logo_file() !== null, 'badge' => setting('site_logo_badge', '1') === '1'],
            'missing_sha' => (int)db()->query("SELECT COUNT(*) FROM files WHERE sha256 = ''")->fetchColumn(),
        ]);

    case 'tree':
        json_out(['folders' => folder_tree(), 'categories' => categories()]);

    // ---- chunked upload -------------------------------------------------
    case 'upload_status':
        $p = part_path(upload_key());
        clearstatcache(true, $p);
        json_out(['offset' => is_file($p) ? filesize($p) : 0, 'chunk' => BP_CHUNK_SIZE]);

    case 'upload_chunk':
        $p      = part_path(upload_key());
        $offset = int_param('offset', -1);
        $fh     = fopen($p, 'c+b');
        if (!$fh || !flock($fh, LOCK_EX)) {
            fail('Could not open upload file', 500);
        }
        clearstatcache(true, $p);
        $current = filesize($p);
        if ($offset !== $current) {
            flock($fh, LOCK_UN);
            fclose($fh);
            json_out(['error' => 'offset mismatch', 'offset' => $current], 409);
        }
        // Read the whole chunk first: a request cut off mid-way writes nothing,
        // so the file and its running SHA-256 always stay in step.
        $body     = (string)file_get_contents('php://input');
        $expected = (int)($_SERVER['CONTENT_LENGTH'] ?? -1);
        if ($expected !== strlen($body)) {
            flock($fh, LOCK_UN);
            fclose($fh);
            json_out(['error' => 'incomplete chunk', 'offset' => $current], 409);
        }
        $hashFile = $p . '.sha';
        $ctx = null;
        if ($current > 0 && is_file($hashFile)) {
            $ctx = @unserialize((string)file_get_contents($hashFile), ['allowed_classes' => [HashContext::class]]);
        }
        if ($current === 0) {
            $ctx = hash_init('sha256');
        }
        fseek($fh, $current);
        fwrite($fh, $body);
        fflush($fh);
        if ($ctx instanceof HashContext) {
            hash_update($ctx, $body);
            file_put_contents($hashFile, serialize($ctx));
        } else {
            @unlink($hashFile); // state lost: checksum is computed in full at the end
        }
        flock($fh, LOCK_UN);
        fclose($fh);
        json_out(['offset' => $current + strlen($body)]);

    case 'upload_finish':
        $key      = upload_key();
        $p        = part_path($key);
        $size     = int_param('size', -1);
        $folderId = int_param('folder');
        require_folder($folderId);
        $name = clean_name((string)param('name', ''));
        if ($name === '') {
            fail('Missing file name');
        }
        clearstatcache(true, $p);
        if (!is_file($p) && $size === 0) {
            touch($p); // empty file
        }
        if (!is_file($p) || filesize($p) !== $size) {
            fail('Upload incomplete', 409);
        }
        $sha = '';
        $ctx = is_file($p . '.sha')
            ? @unserialize((string)file_get_contents($p . '.sha'), ['allowed_classes' => [HashContext::class]])
            : null;
        if ($ctx instanceof HashContext) {
            $sha = hash_final($ctx);
        } else {
            set_time_limit(0);
            $sha = (string)hash_file('sha256', $p);
        }
        @unlink($p . '.sha');
        $stored = bin2hex(random_bytes(16));
        if (!rename($p, BP_FILES . '/' . $stored)) {
            fail('Could not store file', 500);
        }
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime  = $finfo->file(BP_FILES . '/' . $stored) ?: 'application/octet-stream';
        if ($mime === 'application/octet-stream' || $mime === 'text/plain') {
            $mime = guess_mime($name, $mime);
        }
        $name = unique_file_name($folderId, $name);
        db()->prepare('INSERT INTO files(folder_id, name, stored, size, mime, description, created_at, sha256)
                       VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$folderId, $name, $stored, $size, $mime, trim((string)param('description', '')), time(), $sha]);
        json_out(['ok' => true, 'id' => (int)db()->lastInsertId(), 'name' => $name]);

    case 'upload_cancel':
        $p = part_path(upload_key());
        @unlink($p);
        @unlink($p . '.sha');
        json_out(['ok' => true]);

    // ---- categories ------------------------------------------------------
    case 'categories':
        json_out(['categories' => categories()]);

    case 'category_save':
        $id   = int_param('id');
        $name = mb_substr(trim(preg_replace('/\s+/u', ' ', (string)param('name', ''))), 0, 80);
        if ($name === '') {
            fail('Category name is empty.');
        }
        $st = db()->prepare('SELECT id FROM categories WHERE name = ? COLLATE NOCASE AND id != ?');
        $st->execute([$name, $id]);
        if ($st->fetchColumn()) {
            fail('That category already exists.', 409);
        }
        $icon = (string)param('icon', '');
        if ($icon !== '' && !valid_cat_icon($icon)) {
            fail('Unknown icon.');
        }
        if ($id > 0) {
            if (category_name($id) === null) {
                fail('Category not found', 404);
            }
            db()->prepare("UPDATE categories SET name = ?, icon = CASE WHEN ? = '' THEN icon ELSE ? END WHERE id = ?")
                ->execute([$name, $icon, $icon, $id]);
        } else {
            db()->prepare('INSERT INTO categories(name, icon, created_at) VALUES(?, ?, ?)')
                ->execute([$name, $icon !== '' ? $icon : BP_DEFAULT_CAT_ICON, time()]);
            $id = (int)db()->lastInsertId();
        }
        json_out(['ok' => true, 'id' => $id]);

    case 'category_delete':
        $id = int_param('id');
        db()->prepare('UPDATE folders SET category_id = 0 WHERE category_id = ?')->execute([$id]);
        db()->prepare('DELETE FROM categories WHERE id = ?')->execute([$id]);
        json_out(['ok' => true]);

    case 'set_category':
        $cat = int_param('category');
        if ($cat > 0 && category_name($cat) === null) {
            fail('Category not found', 404);
        }
        $ids = array_filter(array_map('intval', explode(',', (string)param('folders', ''))));
        $st  = db()->prepare('UPDATE folders SET category_id = ? WHERE id = ?');
        foreach ($ids as $fid) {
            $st->execute([$cat, $fid]);
        }
        json_out(['ok' => true]);

    case 'checksum_next':
        // Backfill SHA-256 for files uploaded before checksums existed: one file per call.
        set_time_limit(0);
        $f = db()->query("SELECT id, stored, name FROM files WHERE sha256 = '' ORDER BY size LIMIT 1")->fetch();
        if ($f) {
            $path = BP_FILES . '/' . $f['stored'];
            $sha  = is_file($path) ? (string)hash_file('sha256', $path) : 'missing';
            db()->prepare('UPDATE files SET sha256 = ? WHERE id = ?')->execute([$sha === 'missing' ? '' : $sha, $f['id']]);
            if ($sha === 'missing') {
                fail('File missing on disk: ' . $f['name'], 500);
            }
        }
        json_out([
            'done'      => $f ? $f['name'] : null,
            'remaining' => (int)db()->query("SELECT COUNT(*) FROM files WHERE sha256 = ''")->fetchColumn(),
        ]);

    case 'settings':
        foreach (['title' => 120, 'org' => 160, 'notice' => 1000, 'contact' => 300, 'copyright' => 200] as $k => $max) {
            if (param($k) !== null) {
                set_setting('site_' . $k, mb_substr(trim((string)param($k)), 0, $max));
            }
        }
        if (param('links') !== null) {
            $links = json_decode((string)param('links'), true);
            if (!is_array($links)) {
                fail('Footer links could not be read.');
            }
            set_setting('site_links', json_encode(clean_footer_links($links), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
        }
        json_out(['ok' => true]);

    case 'logo_upload':
        $up = $_FILES['logo'] ?? null;
        if (!$up || ($up['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            fail('No image received.');
        }
        if ($up['size'] > BP_LOGO_MAX) {
            fail('The logo must be 2 MB or smaller.');
        }
        $ext = strtolower(pathinfo((string)$up['name'], PATHINFO_EXTENSION));
        $ext = $ext === 'jpeg' ? 'jpg' : $ext;
        if (!isset(BP_LOGO_TYPES[$ext])) {
            fail('Use a PNG, JPG, WebP, GIF or SVG image.');
        }
        if ($ext === 'svg') {
            $head = (string)file_get_contents($up['tmp_name'], false, null, 0, 4096);
            if (!preg_match('/<svg[\s>]/i', $head)) {
                fail('That file is not a valid SVG image.');
            }
        } else {
            $info = @getimagesize($up['tmp_name']);
            if (!$info || ($info['mime'] ?? '') !== BP_LOGO_TYPES[$ext]) {
                fail('That file is not a valid ' . strtoupper($ext) . ' image.');
            }
        }
        foreach (glob(BP_STORAGE . '/logo.*') ?: [] as $old) {
            @unlink($old);
        }
        if (!move_uploaded_file($up['tmp_name'], BP_STORAGE . '/logo.' . $ext)) {
            fail('Could not save the logo.', 500);
        }
        set_setting('site_logo', 'logo.' . $ext);
        set_setting('site_logo_v', (string)time());
        json_out(['ok' => true, 'url' => logo_url('../')]);

    case 'logo_remove':
        foreach (glob(BP_STORAGE . '/logo.*') ?: [] as $old) {
            @unlink($old);
        }
        set_setting('site_logo', '');
        json_out(['ok' => true, 'url' => logo_url('../')]);

    case 'logo_badge':
        set_setting('site_logo_badge', param('on') === '1' ? '1' : '0');
        json_out(['ok' => true]);

    // ---- folders ----------------------------------------------------------
    case 'mkdir':
        $parent = int_param('parent');
        require_folder($parent);
        $name = clean_name((string)param('name', ''));
        if ($name === '') {
            fail('Folder name is empty.');
        }
        $st = db()->prepare('SELECT id FROM folders WHERE parent_id = ? AND name = ? COLLATE NOCASE');
        $st->execute([$parent, $name]);
        if ($st->fetchColumn()) {
            fail('A folder with that name already exists here.', 409);
        }
        $cat = int_param('category');
        db()->prepare('INSERT INTO folders(parent_id, name, created_at, category_id) VALUES(?, ?, ?, ?)')
            ->execute([$parent, $name, time(), category_name($cat) !== null ? $cat : 0]);
        json_out(['ok' => true, 'id' => (int)db()->lastInsertId()]);

    case 'ensure_path':
        // "Photos/2026/Trip" under parent -> id of the deepest folder, creating as needed
        $id = int_param('parent');
        require_folder($id);
        $find = db()->prepare('SELECT id FROM folders WHERE parent_id = ? AND name = ? COLLATE NOCASE');
        $make = db()->prepare('INSERT INTO folders(parent_id, name, created_at) VALUES(?, ?, ?)');
        foreach (explode('/', str_replace('\\', '/', (string)param('path', ''))) as $part) {
            $part = clean_name($part);
            if ($part === '') {
                continue;
            }
            $find->execute([$id, $part]);
            $existing = $find->fetchColumn();
            if ($existing) {
                $id = (int)$existing;
            } else {
                $make->execute([$id, $part, time()]);
                $id = (int)db()->lastInsertId();
            }
        }
        json_out(['id' => $id]);

    // ---- edits applying to files or folders ------------------------------
    case 'rename':
        $type = (string)param('type');
        $id   = int_param('id');
        $name = clean_name((string)param('name', ''));
        if ($name === '') {
            fail('Name is empty.');
        }
        if ($type === 'file') {
            $f = get_file($id) ?? fail('File not found', 404);
            $name = unique_file_name((int)$f['folder_id'], $name, $id);
            db()->prepare('UPDATE files SET name = ? WHERE id = ?')->execute([$name, $id]);
        } elseif ($type === 'folder' && $id > 0) {
            $f = get_folder($id) ?? fail('Folder not found', 404);
            $st = db()->prepare('SELECT id FROM folders WHERE parent_id = ? AND name = ? COLLATE NOCASE AND id != ?');
            $st->execute([(int)$f['parent_id'], $name, $id]);
            if ($st->fetchColumn()) {
                fail('A folder with that name already exists here.', 409);
            }
            db()->prepare('UPDATE folders SET name = ? WHERE id = ?')->execute([$name, $id]);
        } else {
            fail('Bad type');
        }
        json_out(['ok' => true, 'name' => $name]);

    case 'describe':
        $id   = int_param('id');
        $text = mb_substr(trim((string)param('description', '')), 0, 5000);
        if (param('type') === 'folder') {
            if ($id <= 0) {
                fail('Bad folder');
            }
            get_folder($id) ?? fail('Folder not found', 404);
            db()->prepare('UPDATE folders SET description = ? WHERE id = ?')->execute([$text, $id]);
        } else {
            get_file($id) ?? fail('File not found', 404);
            db()->prepare('UPDATE files SET description = ? WHERE id = ?')->execute([$text, $id]);
        }
        json_out(['ok' => true]);

    case 'move':
        $target = int_param('target');
        require_folder($target);
        $items = json_decode((string)param('items', '[]'), true) ?: [];
        foreach ($items as $it) {
            $id = (int)($it['id'] ?? 0);
            if (($it['type'] ?? '') === 'file') {
                $f = get_file($id);
                if ($f && (int)$f['folder_id'] !== $target) {
                    $name = unique_file_name($target, $f['name'], $id);
                    db()->prepare('UPDATE files SET folder_id = ?, name = ? WHERE id = ?')->execute([$target, $name, $id]);
                }
            } elseif (($it['type'] ?? '') === 'folder' && $id > 0) {
                if (in_array($target, folder_descendants($id), true)) {
                    fail('A folder cannot be moved into itself.', 409);
                }
                $src = get_folder($id);
                if (!$src || (int)$src['parent_id'] === $target) {
                    continue;
                }
                $dup = db()->prepare('SELECT 1 FROM folders WHERE parent_id = ? AND name = ? COLLATE NOCASE AND id != ?');
                $dup->execute([$target, $src['name'], $id]);
                if ($dup->fetchColumn()) {
                    fail('The destination already has a folder named "' . $src['name'] . '".', 409);
                }
                db()->prepare('UPDATE folders SET parent_id = ? WHERE id = ?')->execute([$target, $id]);
            }
        }
        json_out(['ok' => true]);

    case 'delete':
        $items = json_decode((string)param('items', '[]'), true) ?: [];
        $removed = 0;
        db()->beginTransaction();
        foreach ($items as $it) {
            $id = (int)($it['id'] ?? 0);
            if (($it['type'] ?? '') === 'file') {
                $f = get_file($id);
                if ($f) {
                    @unlink(BP_FILES . '/' . $f['stored']);
                    db()->prepare('DELETE FROM files WHERE id = ?')->execute([$id]);
                    $removed++;
                }
            } elseif (($it['type'] ?? '') === 'folder' && $id > 0) {
                $removed += delete_folder_tree($id);
            }
        }
        db()->commit();
        json_out(['ok' => true, 'removed' => $removed]);

    default:
        fail('Unknown action', 404);
}

function guess_mime(string $name, string $fallback): string
{
    $map = [
        'mp4' => 'video/mp4', 'm4v' => 'video/mp4', 'webm' => 'video/webm', 'mov' => 'video/quicktime',
        'mkv' => 'video/x-matroska', 'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'wav' => 'audio/wav',
        'ogg' => 'audio/ogg', 'flac' => 'audio/flac', 'pdf' => 'application/pdf', 'csv' => 'text/csv',
        'md' => 'text/markdown', 'json' => 'application/json', 'iso' => 'application/x-iso9660-image',
        'apk' => 'application/vnd.android.package-archive', 'exe' => 'application/vnd.microsoft.portable-executable',
    ];
    return $map[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? $fallback;
}
