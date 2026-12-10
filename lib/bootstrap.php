<?php
declare(strict_types=1);

// ---------------------------------------------------------------------------
// BytePort: shared bootstrap
// ---------------------------------------------------------------------------

const BP_NAME       = 'BytePort';
const BP_REPO_URL   = 'https://github.com/biswasdebraj/byteport';
const BP_ROOT       = __DIR__ . '/..';
const BP_STORAGE    = BP_ROOT . '/storage';
const BP_FILES      = BP_STORAGE . '/files';
const BP_CHUNKS     = BP_STORAGE . '/chunks';
const BP_DB         = BP_STORAGE . '/byteport.sqlite';
const BP_CHUNK_SIZE = 8 * 1024 * 1024;   // must stay below PHP post_max_size (40M)

mb_internal_encoding('UTF-8');
date_default_timezone_set(@date_default_timezone_get() ?: 'UTC');

foreach ([BP_STORAGE, BP_FILES, BP_CHUNKS] as $dir) {
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo) {
        return $pdo;
    }
    $pdo = new PDO('sqlite:' . BP_DB, null, null, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $pdo->exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    $pdo->exec('
        CREATE TABLE IF NOT EXISTS folders (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            parent_id  INTEGER NOT NULL DEFAULT 0,
            name       TEXT    NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS files (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            folder_id   INTEGER NOT NULL DEFAULT 0,
            name        TEXT    NOT NULL,
            stored      TEXT    NOT NULL UNIQUE,
            size        INTEGER NOT NULL,
            mime        TEXT    NOT NULL,
            description TEXT    NOT NULL DEFAULT \'\',
            downloads   INTEGER NOT NULL DEFAULT 0,
            created_at  INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_files_folder   ON files(folder_id);
        CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
    ');
    // migrations for databases created by earlier versions
    $cols = fn(string $t) => array_column($pdo->query("PRAGMA table_info($t)")->fetchAll(), 'name');
    if (!in_array('description', $cols('folders'), true)) {
        $pdo->exec("ALTER TABLE folders ADD COLUMN description TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('sha256', $cols('files'), true)) {
        $pdo->exec("ALTER TABLE files ADD COLUMN sha256 TEXT NOT NULL DEFAULT ''");
    }
    if (!in_array('category_id', $cols('folders'), true)) {
        $pdo->exec("ALTER TABLE folders ADD COLUMN category_id INTEGER NOT NULL DEFAULT 0");
    }
    $pdo->exec('CREATE TABLE IF NOT EXISTS categories (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        created_at INTEGER NOT NULL
    )');
    if (!in_array('icon', $cols('categories'), true)) {
        $pdo->exec("ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT ''");
        // give the starter categories a sensible icon (only where none is set yet)
        $set = $pdo->prepare("UPDATE categories SET icon = ? WHERE name = ? COLLATE NOCASE AND icon = ''");
        foreach (BP_STARTER_CATEGORIES as $name => $icon) {
            $set->execute([$icon, $name]);
        }
    }
    // starter categories, added once (deleting them later is respected)
    $seeded = $pdo->query("SELECT value FROM settings WHERE key = 'categories_seeded'")->fetchColumn();
    if (!$seeded) {
        $ins = $pdo->prepare('INSERT OR IGNORE INTO categories(name, icon, created_at) VALUES(?, ?, ?)');
        foreach (BP_STARTER_CATEGORIES as $c => $icon) {
            $ins->execute([$c, $icon, time()]);
        }
        $pdo->exec("INSERT OR REPLACE INTO settings(key, value) VALUES('categories_seeded', '1')");
    }
    // administrator accounts (all equal); reset_* hold a pending password-reset link
    $pdo->exec("CREATE TABLE IF NOT EXISTS admins (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        name          TEXT    NOT NULL,
        username      TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        email         TEXT    NOT NULL DEFAULT '',
        password      TEXT    NOT NULL,
        created_at    INTEGER NOT NULL,
        last_login    INTEGER NOT NULL DEFAULT 0,
        reset_hash    TEXT    NOT NULL DEFAULT '',
        reset_expires INTEGER NOT NULL DEFAULT 0,
        reset_sent_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_email ON admins(email COLLATE NOCASE) WHERE email <> '';");
    // the single password of earlier versions becomes the account "admin"
    $old = $pdo->query("SELECT value FROM settings WHERE key = 'admin_password'")->fetchColumn();
    if ($old !== false) {
        if (!$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn()) {
            $pdo->prepare("INSERT INTO admins(name, username, password, created_at) VALUES('Administrator', 'admin', ?, ?)")
                ->execute([$old, time()]);
        }
        $pdo->exec("DELETE FROM settings WHERE key = 'admin_password'");
    }
    if (!$pdo->query("SELECT value FROM settings WHERE key = 'categories_seeded_v2'")->fetchColumn()) {
        $pdo->prepare('INSERT OR IGNORE INTO categories(name, icon, created_at) VALUES(?, ?, ?)')
            ->execute(['Documents & Manuals', 'menu_book', time()]);
        $pdo->exec("INSERT OR REPLACE INTO settings(key, value) VALUES('categories_seeded_v2', '1')");
    }
    return $pdo;
}

const BP_STARTER_CATEGORIES = [
    'Engineering & Simulation' => 'engineering',
    'Mathematics & Statistics' => 'functions',
    'Design & Multimedia'      => 'palette',
    'Office & Productivity'    => 'description',
    'Operating Systems'        => 'desktop_windows',
    'Network & Security'       => 'security',
    'Utilities & Drivers'      => 'build',
];
const BP_DEFAULT_CAT_ICON = 'category';   // a category without a chosen icon
const BP_OTHER_CAT_ICON   = 'apps';       // the "Other software" group

/**
 * Google Material Symbols (Rounded) offered for categories. The font is
 * requested with exactly these glyphs, so it stays small (see cat_icon_font_url).
 */
function cat_icons(): array
{
    static $icons = null;
    if ($icons === null) {
        $icons = [
            // engineering & science
            'engineering', 'precision_manufacturing', 'architecture', 'construction', 'factory', 'electric_bolt',
            'science', 'biotech', 'experiment', 'genetics', 'eco', 'medical_services', 'psychology', 'rocket_launch',
            'satellite_alt', 'public', 'map', 'view_in_ar', 'straighten',
            // maths & data
            'functions', 'calculate', 'analytics', 'bar_chart', 'monitoring', 'query_stats', 'scatter_plot',
            'table_chart', 'database', 'storage', 'schema', 'account_tree', 'data_object',
            // code & systems
            'code', 'terminal', 'api', 'deployed_code', 'developer_board', 'memory', 'desktop_windows', 'laptop',
            'devices', 'dns', 'cloud', 'extension', 'widgets', 'apps', 'category', 'grid_view',
            // network & security
            'lan', 'router', 'hub', 'language', 'network_check', 'security', 'shield', 'lock', 'vpn_lock',
            // design & media
            'palette', 'brush', 'draw', 'design_services', 'image', 'photo_camera', 'movie', 'videocam',
            'music_note', 'mic',
            // office & learning
            'description', 'edit_document', 'menu_book', 'school', 'translate', 'print', 'work', 'chat', 'gavel',
            // documents & learning material
            'picture_as_pdf', 'article', 'library_books', 'auto_stories', 'slideshow', 'assignment', 'quiz',
            'newspaper', 'policy', 'event', 'groups', 'video_library', 'photo_library', 'folder_zip', 'help', 'campaign',
            // utilities
            'build', 'settings', 'tune', 'usb', 'download', 'update', 'inventory_2', 'sports_esports', 'folder',
        ];
    }
    return $icons;
}

/** Material Symbols used by the interface itself (file types, commands, navigation). */
function ui_icons(): array
{
    return [
        'brightness_auto', 'light_mode', 'dark_mode', 'code', 'upload', 'image',
        'arrow_back', 'arrow_forward', 'arrow_upward', 'arrow_downward', 'refresh', 'search', 'close', 'home',
        'schedule', 'chevron_right', 'expand_more', 'menu', 'more_horiz', 'folder_zip', 'visibility', 'link',
        'info', 'qr_code_2', 'content_copy', 'select_all', 'deselect', 'sort', 'check', 'grid_view', 'view_cozy',
        'list', 'table_rows', 'view_sidebar', 'open_in_new', 'create_new_folder', 'upload_file',
        'drive_folder_upload', 'drive_file_rename_outline', 'drive_file_move', 'delete', 'edit', 'edit_note',
        'sell', 'add', 'key', 'logout', 'hard_drive', 'folder_open', 'draft', 'install_desktop', 'android',
        'html', 'audio_file', 'album', 'notes', 'workspaces', 'block', 'warning', 'download', 'category', 'apps',
        'person', 'account_circle', 'more_vert', 'person_add', 'person_remove', 'forward_to_inbox', 'send',
    ];
}

function valid_cat_icon(string $icon): bool
{
    return in_array($icon, cat_icons(), true);
}

/** Google Fonts URL for Material Symbols Rounded, subset to the category icons. */
function cat_icon_font_url(): string
{
    $names = array_unique([...cat_icons(), ...ui_icons()]);
    sort($names, SORT_STRING);   // Google requires icon_names in alphabetical order
    return 'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,400..600,0..1,0'
        . '&icon_names=' . implode(',', $names) . '&display=block';
}

/** All categories with the number of top-level software folders in each. */
function categories(): array
{
    $rows = db()->query('SELECT c.id, c.name, c.icon,
                (SELECT COUNT(*) FROM folders f WHERE f.category_id = c.id AND f.parent_id = 0) AS titles
            FROM categories c ORDER BY c.name COLLATE NOCASE')->fetchAll();
    return array_map(fn($r) => [
        'id'     => (int)$r['id'],
        'name'   => $r['name'],
        'icon'   => valid_cat_icon((string)$r['icon']) ? $r['icon'] : BP_DEFAULT_CAT_ICON,
        'titles' => (int)$r['titles'],
    ], $rows);
}

function category_name(int $id): ?string
{
    if ($id <= 0) {
        return null;
    }
    $st = db()->prepare('SELECT name FROM categories WHERE id = ?');
    $st->execute([$id]);
    $n = $st->fetchColumn();
    return $n === false ? null : $n;
}

/** Site texts, editable from the admin panel. */
function site(): array
{
    static $site = null;
    if ($site !== null) {
        return $site;
    }
    $defaults = [
        'title'   => 'Software Repository',
        'org'     => 'Indian Institute of Technology Kharagpur',
        'notice'  => 'Available only on the IIT Kharagpur campus network. Licensed software is for use by institute students, faculty and staff only. Do not redistribute.',
        'contact' => '',
        'copyright' => 'Computer & Informatics Centre, Indian Institute of Technology Kharagpur',
    ];
    $site = [];
    foreach ($defaults as $k => $v) {
        $site[$k] = setting('site_' . $k, $v);
    }
    return $site;
}

// ---------------------------------------------------------------------------
// Footer links (Site settings): [{label, url, newtab}]
// ---------------------------------------------------------------------------

const BP_LINKS_MAX = 10;

function default_footer_links(): array
{
    return [
        ['label' => 'IIT Kharagpur', 'url' => 'https://www.iitkgp.ac.in/', 'newtab' => true],
        ['label' => 'Computer & Informatics Centre', 'url' => 'https://cic.iitkgp.ac.in/', 'newtab' => true],
        ['label' => BP_NAME . ' on GitHub', 'url' => BP_REPO_URL, 'newtab' => true],
    ];
}

function footer_links(): array
{
    $raw = setting('site_links');
    if ($raw === null) {
        return default_footer_links();
    }
    $links = json_decode($raw, true);
    return is_array($links) ? clean_footer_links($links) : default_footer_links();
}

/** Keeps well-formed links only: a label and an http(s) or mailto: address. */
function clean_footer_links(array $links): array
{
    $out = [];
    foreach ($links as $l) {
        if (!is_array($l)) {
            continue;
        }
        $label = mb_substr(trim(preg_replace('/\s+/u', ' ', (string)($l['label'] ?? ''))), 0, 60);
        $url   = mb_substr(trim((string)($l['url'] ?? '')), 0, 500);
        if ($label === '' || !preg_match('~^(https?://[^\s<>"]+|mailto:[^\s<>"]+)$~i', $url)) {
            continue;
        }
        $out[] = ['label' => $label, 'url' => $url, 'newtab' => !empty($l['newtab'])];
        if (count($out) >= BP_LINKS_MAX) {
            break;
        }
    }
    return $out;
}

// ---------------------------------------------------------------------------
// Site logo: one uploaded in Site settings (storage/logo.*), else an optional bundled file in assets/img
// ---------------------------------------------------------------------------

const BP_LOGO_TYPES = ['png' => 'image/png', 'jpg' => 'image/jpeg', 'webp' => 'image/webp', 'gif' => 'image/gif', 'svg' => 'image/svg+xml'];
const BP_LOGO_MAX   = 2 * 1024 * 1024;

/** The uploaded logo: ['path' => ..., 'mime' => ...], or null. */
function site_logo_file(): ?array
{
    $f = (string)setting('site_logo', '');
    $ext = pathinfo($f, PATHINFO_EXTENSION);
    if ($f === '' || !isset(BP_LOGO_TYPES[$ext]) || !is_file(BP_STORAGE . '/' . $f)) {
        return null;
    }
    return ['path' => BP_STORAGE . '/' . $f, 'mime' => BP_LOGO_TYPES[$ext]];
}

/**
 * URL of the logo, relative to $base ('' or '../'), or null when there is none.
 * $onDark: for the dark-blue admin header (the bundled fallback has a white version).
 */
function logo_url(string $base, bool $onDark = false): ?string
{
    if (site_logo_file()) {
        return $base . 'api?a=logo&v=' . rawurlencode((string)setting('site_logo_v', '1'));
    }
    $f = $onDark ? 'iit-logo-white.png' : 'iit-logo.svg';
    return is_file(BP_ROOT . '/assets/img/' . $f) ? $base . 'assets/img/' . $f : null;
}

/** <img> for the dark header: an uploaded logo sits on a light badge unless that is turned off. */
function logo_img_dark(string $base): string
{
    $url = logo_url($base, true);
    if ($url === null) {
        return '';
    }
    $badge = site_logo_file() && setting('site_logo_badge', '1') === '1';
    return '<img src="' . h($url) . '" alt="" class="site-logo' . ($badge ? ' badge' : '') . '" onerror="this.remove()">';
}

function h(?string $s): string
{
    return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
}

function setting(string $key, ?string $default = null): ?string
{
    $st = db()->prepare('SELECT value FROM settings WHERE key = ?');
    $st->execute([$key]);
    $v = $st->fetchColumn();
    return $v === false ? $default : $v;
}

function set_setting(string $key, string $value): void
{
    db()->prepare('INSERT INTO settings(key, value) VALUES(?, ?)
                   ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        ->execute([$key, $value]);
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------

function json_out(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function fail(string $message, int $status = 400): never
{
    json_out(['error' => $message], $status);
}

function param(string $key, mixed $default = null): mixed
{
    return $_POST[$key] ?? $_GET[$key] ?? $default;
}

function int_param(string $key, int $default = 0): int
{
    $v = param($key);
    return is_numeric($v) ? (int)$v : $default;
}

/** True when the request comes from this machine (localhost or one of its own IPs). */
function is_local_request(): bool
{
    $remote = $_SERVER['REMOTE_ADDR'] ?? '';
    if (in_array($remote, ['127.0.0.1', '::1'], true)) {
        return true;
    }
    if ($remote !== '' && $remote === ($_SERVER['SERVER_ADDR'] ?? '')) {
        return true;
    }
    return in_array($remote, lan_ips(), true);
}

/** This machine's IPv4 addresses, private ranges first. */
function lan_ips(): array
{
    static $ips = null;
    if ($ips !== null) {
        return $ips;
    }
    $found = @gethostbynamel(gethostname()) ?: [];
    $found = array_values(array_filter(array_unique($found), fn($ip) => !str_starts_with($ip, '127.')));
    usort($found, function ($a, $b) {
        $rank = fn($ip) => preg_match('/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/', $ip) ? 0 : 1;
        return $rank($a) <=> $rank($b);
    });
    return $ips = $found;
}

/** The URL other devices on the network should use to reach BytePort. */
function lan_base_url(): string
{
    $host   = $_SERVER['HTTP_HOST'] ?? 'localhost';
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $bare   = preg_replace('/:\d+$/', '', $host);
    if (in_array($bare, ['localhost', '127.0.0.1', '[::1]'], true) && lan_ips()) {
        $port = parse_url('http://' . $host, PHP_URL_PORT);
        $host = lan_ips()[0] . ($port ? ':' . $port : '');
    }
    $path = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
    $path = preg_replace('#/admin$#', '', $path);
    return $scheme . '://' . $host . $path . '/';
}

// ---------------------------------------------------------------------------
// Folder / file helpers
// ---------------------------------------------------------------------------

function clean_name(string $name): string
{
    if (!mb_check_encoding($name, 'UTF-8')) {
        $name = mb_convert_encoding($name, 'UTF-8', 'Windows-1252');
    }
    // Names saved from a URL ("Leave%20Form.pdf"): decode when that is clearly what happened
    // (no real spaces, at least one %20, and the result is valid UTF-8).
    if (!str_contains($name, ' ') && stripos($name, '%20') !== false) {
        $dec = rawurldecode($name);
        if (mb_check_encoding($dec, 'UTF-8')) {
            $name = $dec;
        }
    }
    $name = trim((string)preg_replace('/[\x00-\x1F\x7F\/\\\\:*?"<>|]+/u', ' ', $name));
    $name = preg_replace('/\s{2,}/u', ' ', $name);
    $name = rtrim($name, '. ');
    return mb_substr($name, 0, 200);
}

function get_folder(int $id): ?array
{
    if ($id === 0) {
        return ['id' => 0, 'parent_id' => null, 'name' => 'All files', 'created_at' => 0];
    }
    $st = db()->prepare('SELECT * FROM folders WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: null;
}

function get_file(int $id): ?array
{
    $st = db()->prepare('SELECT * FROM files WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: null;
}

/** Breadcrumb trail from root to the folder (inclusive). */
function folder_trail(int $id): array
{
    $trail = [];
    $guard = 0;
    while ($id !== 0 && $guard++ < 100) {
        $f = get_folder($id);
        if (!$f) {
            break;
        }
        array_unshift($trail, ['id' => (int)$f['id'], 'name' => $f['name']]);
        $id = (int)$f['parent_id'];
    }
    array_unshift($trail, ['id' => 0, 'name' => 'All files']);
    return $trail;
}

/** IDs of a folder and every folder beneath it. */
function folder_descendants(int $id): array
{
    $ids   = [$id];
    $queue = [$id];
    $st    = db()->prepare('SELECT id FROM folders WHERE parent_id = ?');
    while ($queue) {
        $st->execute([array_shift($queue)]);
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) as $child) {
            $ids[]   = (int)$child;
            $queue[] = (int)$child;
        }
    }
    return $ids;
}

/** Name that does not collide with an existing file in the folder: "a (2).txt". */
function unique_file_name(int $folderId, string $name, int $ignoreId = 0): string
{
    $st = db()->prepare('SELECT 1 FROM files WHERE folder_id = ? AND name = ? COLLATE NOCASE AND id != ?');
    $ext  = pathinfo($name, PATHINFO_EXTENSION);
    $base = $ext !== '' ? mb_substr($name, 0, -(mb_strlen($ext) + 1)) : $name;
    $try  = $name;
    for ($n = 2; ; $n++) {
        $st->execute([$folderId, $try, $ignoreId]);
        if (!$st->fetchColumn()) {
            return $try;
        }
        $try = $base . " ($n)" . ($ext !== '' ? ".$ext" : '');
    }
}

function file_kind(string $mime, string $name): string
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    if (str_starts_with($mime, 'image/') && $ext !== 'svg') return 'image';
    if (str_starts_with($mime, 'video/') || in_array($ext, ['mp4', 'webm', 'mov', 'm4v', 'ogv'], true)) return 'video';
    if (str_starts_with($mime, 'audio/') || in_array($ext, ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'], true)) return 'audio';
    if ($mime === 'application/pdf' || $ext === 'pdf') return 'pdf';
    $textExt = ['txt', 'md', 'csv', 'log', 'json', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'sh', 'bat', 'ps1',
                'py', 'js', 'ts', 'php', 'c', 'h', 'cpp', 'java', 'go', 'rs', 'sql', 'css', 'html', 'htm', 'tex'];
    if (str_starts_with($mime, 'text/') || in_array($ext, $textExt, true)) return 'text';
    return 'none';
}

function file_row(array $f, bool $withPath = false): array
{
    $row = [
        'id'          => (int)$f['id'],
        'folder_id'   => (int)$f['folder_id'],
        'name'        => $f['name'],
        'size'        => (int)$f['size'],
        'mime'        => $f['mime'],
        'kind'        => file_kind($f['mime'], $f['name']),
        'description' => $f['description'],
        'downloads'   => (int)$f['downloads'],
        'created_at'  => (int)$f['created_at'],
        'sha256'      => $f['sha256'] ?? '',
    ];
    if ($withPath) {
        $row['path'] = implode(' / ', array_column(array_slice(folder_trail((int)$f['folder_id']), 1), 'name'));
    }
    return $row;
}

/** One folder with its recursive file count, size and latest change (null if missing). */
function folder_summary(int $id): ?array
{
    $sub = get_folder($id);
    if (!$sub || $id === 0) {
        return null;
    }
    $ids = folder_descendants($id);
    $in  = implode(',', array_map('intval', $ids));
    $a   = db()->query("SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes, MAX(created_at) AS latest
                        FROM files WHERE folder_id IN ($in)")->fetch();
    $subs = (int)db()->query('SELECT COUNT(*) FROM folders WHERE parent_id = ' . $id)->fetchColumn();
    return [
        'id'          => $id,
        'parent_id'   => (int)$sub['parent_id'],
        'name'        => $sub['name'],
        'description' => $sub['description'] ?? '',
        'category_id' => (int)($sub['category_id'] ?? 0),
        'created_at'  => (int)$sub['created_at'],
        'updated_at'  => (int)max((int)$a['latest'], (int)$sub['created_at']),
        'files'       => (int)$a['n'],
        'folders'     => $subs,
        'size'        => (int)$a['bytes'],
        'path'        => implode(' / ', array_column(array_slice(folder_trail((int)$sub['parent_id']), 1), 'name')),
    ];
}

/** Every folder (for the navigation tree): id, parent, name, category, child count. */
function folder_tree(): array
{
    $rows = db()->query('SELECT f.id, f.parent_id, f.name, f.category_id,
                (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id) AS kids
            FROM folders f WHERE f.id > 0 ORDER BY f.name COLLATE NOCASE')->fetchAll();
    return array_map(fn($r) => [
        'id' => (int)$r['id'], 'parent_id' => (int)$r['parent_id'], 'name' => $r['name'],
        'category_id' => (int)$r['category_id'], 'kids' => (int)$r['kids'],
    ], $rows);
}

/** Folder listing used by both the public page and the admin panel. */
function folder_listing(int $folderId): array
{
    $folder = get_folder($folderId);
    if (!$folder) {
        fail('Folder not found', 404);
    }

    $st = db()->prepare('SELECT id FROM folders WHERE parent_id = ? ORDER BY name COLLATE NOCASE');
    $st->execute([$folderId]);
    $folders = array_values(array_filter(array_map('folder_summary', array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)))));

    $st = db()->prepare('SELECT * FROM files WHERE folder_id = ? ORDER BY name COLLATE NOCASE');
    $st->execute([$folderId]);
    $files = array_map('file_row', $st->fetchAll());

    // category of the top-level software folder this folder belongs to
    $trail = folder_trail($folderId);
    $catId = 0;
    if (isset($trail[1])) {
        $top   = get_folder($trail[1]['id']);
        $catId = (int)($top['category_id'] ?? 0);
    }

    $out = [
        'folder'  => [
            'id'          => (int)$folder['id'],
            'name'        => $folder['name'],
            'description' => $folder['description'] ?? '',
            'parent_id'   => (int)($folder['parent_id'] ?? 0),
            'category_id' => (int)($folder['category_id'] ?? 0),
            'category'    => $catId ? (array_values(array_filter(categories(), fn($c) => $c['id'] === $catId))[0] ?? null) : null,
        ],
        'categories' => categories(),
        'trail'   => $trail,
        'folders' => $folders,
        'files'   => $files,
    ];

    $t = db()->query('SELECT COUNT(*) AS n, COALESCE(SUM(size),0) AS bytes, MAX(created_at) AS latest FROM files')->fetch();
    $out['totals'] = ['files' => (int)$t['n'], 'size' => (int)$t['bytes'], 'updated_at' => (int)$t['latest']];
    // this folder and everything below it
    $here = $folderId === 0 ? $t : db()->query('SELECT COUNT(*) AS n, COALESCE(SUM(size),0) AS bytes, MAX(created_at) AS latest FROM files WHERE folder_id IN ('
        . implode(',', array_map('intval', folder_descendants($folderId))) . ')')->fetch();
    $out['here'] = ['files' => (int)$here['n'], 'size' => (int)$here['bytes'], 'updated_at' => (int)$here['latest']];
    if ($folderId === 0) {
        $recent = db()->query('SELECT * FROM files ORDER BY created_at DESC, id DESC LIMIT 6')->fetchAll();
        $out['recent'] = array_map(fn($f) => file_row($f, true), $recent);
    }
    return $out;
}

// ---------------------------------------------------------------------------
// Streaming
// ---------------------------------------------------------------------------

function end_buffers(): void
{
    @ini_set('zlib.output_compression', '0');
    if (function_exists('apache_setenv')) {
        @apache_setenv('no-gzip', '1');
    }
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
}

function content_disposition(string $type, string $name): string
{
    $ascii = preg_replace('/[^\x20-\x7E]/', '_', $name);
    $ascii = str_replace(['"', '\\'], '_', $ascii);
    return sprintf('%s; filename="%s"; filename*=UTF-8\'\'%s', $type, $ascii, rawurlencode($name));
}

/** Send a file with HTTP Range support (resume, seeking in video). */
function send_file(string $path, string $name, string $mime, bool $inline): void
{
    if (!is_file($path)) {
        http_response_code(404);
        exit('File missing on disk.');
    }
    set_time_limit(0);
    end_buffers();

    $size  = filesize($path);
    $start = 0;
    $end   = $size - 1;
    $etag  = '"' . dechex($size) . '-' . dechex(filemtime($path)) . '"';

    header('Accept-Ranges: bytes');
    header('ETag: ' . $etag);
    header('X-Content-Type-Options: nosniff');
    header('Content-Type: ' . $mime);
    header('Content-Disposition: ' . content_disposition($inline ? 'inline' : 'attachment', $name));
    header('Cache-Control: private, max-age=0, must-revalidate');
    if ($inline && $mime !== 'application/pdf') {
        // Previewed content never gets to run script on this origin.
        header('Content-Security-Policy: sandbox');
    }

    $range = $_SERVER['HTTP_RANGE'] ?? '';
    $ifRange = $_SERVER['HTTP_IF_RANGE'] ?? '';
    if ($range !== '' && ($ifRange === '' || $ifRange === $etag)
        && preg_match('/^bytes=(\d*)-(\d*)$/', trim($range), $m) && ($m[1] !== '' || $m[2] !== '')) {
        if ($m[1] === '') {                       // suffix: last N bytes
            $start = max(0, $size - (int)$m[2]);
        } else {
            $start = (int)$m[1];
            if ($m[2] !== '') {
                $end = min((int)$m[2], $size - 1);
            }
        }
        if ($start > $end || $start >= $size) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }

    $length = $end - $start + 1;
    header('Content-Length: ' . $length);
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'HEAD') {
        exit;
    }

    $fh = fopen($path, 'rb');
    fseek($fh, $start);
    $left = $length;
    while ($left > 0 && !feof($fh) && !connection_aborted()) {
        $buf = fread($fh, (int)min(1024 * 1024, $left));
        if ($buf === false || $buf === '') {
            break;
        }
        echo $buf;
        flush();
        $left -= strlen($buf);
    }
    fclose($fh);
}

require_once __DIR__ . '/ZipStream.php';
