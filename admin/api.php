<?php
declare(strict_types=1);

require __DIR__ . '/_auth.php';

$action = (string)param('a', '');

// --- endpoints that work without a session -------------------------------
if (in_array($action, ['setup', 'login', 'forgot', 'reset'], true) && ($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail('Use POST', 405);
}

if ($action === 'setup') {
    // the very first account; afterwards admins are added from inside the panel
    if (admin_count() > 0) {
        fail('An administrator already exists. Sign in instead.', 409);
    }
    $f  = admin_clean_fields($_POST);
    $pw = (string)param('password', '');
    admin_check_new_password($pw);
    db()->prepare('INSERT INTO admins(name, username, email, password, created_at) VALUES(?, ?, ?, ?, ?)')
        ->execute([$f['name'], $f['username'], $f['email'], password_hash($pw, PASSWORD_DEFAULT), time()]);
    admin_login(admin_get((int)db()->lastInsertId()));
    json_out(['ok' => true]);
}

if ($action === 'login') {
    $a = admin_find((string)param('who', ''));
    if (!$a || !admin_verify($a, (string)param('password', ''))) {
        usleep(600000);
        fail('Wrong user name or password.', 401);
    }
    admin_login($a);
    json_out(['ok' => true]);
}

if ($action === 'forgot') {
    $fallback = 'Ask another administrator to reset it, or run "php tools/reset-password.php" in the BytePort folder on this computer.';
    if (!mail_ready()) {
        fail('Email is not set up, so no reset link can be sent. ' . $fallback, 409);
    }
    $a = admin_find((string)param('who', ''));
    usleep(300000);
    if ($a && $a['email'] !== '' && (int)$a['reset_sent_at'] < time() - 60) {
        try {
            admin_send_link($a, $a['password'] === '');
        } catch (RuntimeException $e) {
            error_log('BytePort reset mail: ' . $e->getMessage());
            fail('The email could not be sent: ' . $e->getMessage(), 502);
        }
    }
    json_out(['ok' => true, 'message' => 'If that account exists and has an email address, a reset link is on its way. '
        . 'It works for one hour. No email address on the account? ' . $fallback]);
}

if ($action === 'reset') {
    $a = admin_by_token((string)param('token', ''));
    if (!$a) {
        fail('This link has expired or was already used. Ask for a new one.', 410);
    }
    $pw = (string)param('password', '');
    admin_check_new_password($pw);
    admin_set_password((int)$a['id'], $pw);
    admin_login(admin_get((int)$a['id']));
    json_out(['ok' => true]);
}

// --- everything below needs a logged-in admin + CSRF token ---------------
$me = admin_current();
if (!$me) {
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

    // ----- own account -----
    case 'me':
        json_out(['me' => admin_public($me), 'mail_ready' => mail_ready()]);

    case 'account_save':
        $f = admin_clean_fields($_POST, (int)$me['id']);
        db()->prepare('UPDATE admins SET name = ?, username = ?, email = ? WHERE id = ?')
            ->execute([$f['name'], $f['username'], $f['email'], $me['id']]);
        json_out(['ok' => true, 'me' => admin_public(admin_get((int)$me['id']))]);

    case 'password':
        if (!admin_verify($me, (string)param('current', ''))) {
            fail('Current password is wrong.', 401);
        }
        $pw = (string)param('password', '');
        admin_check_new_password($pw);
        admin_set_password((int)$me['id'], $pw);
        session_start();
        admin_refresh_session((int)$me['id']);
        json_out(['ok' => true]);

    // ----- administrators -----
    case 'admins':
        $rows = db()->query('SELECT * FROM admins ORDER BY name COLLATE NOCASE')->fetchAll();
        json_out(['admins' => array_map('admin_public', $rows), 'me' => (int)$me['id'], 'mail_ready' => mail_ready(),
                  'min_password' => BP_MIN_PASSWORD]);

    case 'admin_add':
        $f = admin_clean_fields($_POST);
        $invite = param('mode') === 'invite';
        if ($invite) {
            if ($f['email'] === '') {
                fail('Enter an email address to send the invitation to.');
            }
            if (!mail_ready()) {
                fail('Email is not set up. Set a password instead, or set up email first.');
            }
            $hash = '';
        } else {
            $pw = (string)param('password', '');
            admin_check_new_password($pw);
            $hash = password_hash($pw, PASSWORD_DEFAULT);
        }
        db()->prepare('INSERT INTO admins(name, username, email, password, created_at) VALUES(?, ?, ?, ?, ?)')
            ->execute([$f['name'], $f['username'], $f['email'], $hash, time()]);
        $id = (int)db()->lastInsertId();
        if ($invite) {
            try {
                admin_send_link(admin_get($id), true, $me);
            } catch (RuntimeException $e) {
                db()->prepare('DELETE FROM admins WHERE id = ?')->execute([$id]);
                fail('The invitation could not be sent, so the account was not added: ' . $e->getMessage(), 502);
            }
        }
        json_out(['ok' => true, 'admin' => admin_public(admin_get($id))]);

    case 'admin_update':
        $a = admin_get(int_param('id')) ?? fail('Administrator not found', 404);
        $f = admin_clean_fields($_POST, (int)$a['id']);
        db()->prepare('UPDATE admins SET name = ?, username = ?, email = ? WHERE id = ?')
            ->execute([$f['name'], $f['username'], $f['email'], $a['id']]);
        json_out(['ok' => true]);

    case 'admin_password':
        // set another administrator's password (one's own goes through "password", which asks for the current one)
        $a = admin_get(int_param('id')) ?? fail('Administrator not found', 404);
        if ((int)$a['id'] === (int)$me['id']) {
            fail('Use Change password for your own account.');
        }
        $pw = (string)param('password', '');
        admin_check_new_password($pw);
        admin_set_password((int)$a['id'], $pw);
        json_out(['ok' => true]);

    case 'admin_send_link':
        $a = admin_get(int_param('id')) ?? fail('Administrator not found', 404);
        if (!mail_ready()) {
            fail('Email is not set up.');
        }
        try {
            admin_send_link($a, $a['password'] === '', $me);
        } catch (RuntimeException $e) {
            fail('The email could not be sent: ' . $e->getMessage(), 502);
        }
        json_out(['ok' => true]);

    case 'admin_delete':
        $a = admin_get(int_param('id')) ?? fail('Administrator not found', 404);
        if ((int)$a['id'] === (int)$me['id']) {
            fail('You cannot remove your own account. Ask another administrator.');
        }
        if (admin_count() <= 1) {
            fail('The last administrator cannot be removed.');
        }
        db()->prepare('DELETE FROM admins WHERE id = ?')->execute([$a['id']]);
        json_out(['ok' => true]);

    // ----- email (SMTP) -----
    case 'mail_get':
        json_out(['mail' => mail_settings(), 'presets' => BP_MAIL_PRESETS, 'me' => admin_public($me)]);

    case 'mail_save':
    case 'mail_test':
        $method = (string)param('method', 'off');
        if (!in_array($method, ['off', 'smtp', 'mail'], true)) {
            fail('Unknown sending method.');
        }
        $secure = (string)param('secure', 'tls');
        if (!in_array($secure, ['tls', 'ssl', 'none'], true)) {
            fail('Unknown encryption setting.');
        }
        $preset = (string)param('preset', 'custom');
        $cfg = [
            'method'    => $method,
            'preset'    => isset(BP_MAIL_PRESETS[$preset]) ? $preset : 'custom',
            'host'      => trim((string)param('host', '')),
            'port'      => int_param('port', 0) ?: ($secure === 'ssl' ? 465 : 587),
            'secure'    => $secure,
            'user'      => trim((string)param('user', '')),
            'from'      => trim((string)param('from', '')),
            'from_name' => mb_substr(trim((string)param('from_name', '')), 0, 120),
            'verify'    => param('verify') === '1',
        ];
        if ($cfg['host'] !== '' && !preg_match('/^[A-Za-z0-9.-]+$/', $cfg['host'])) {
            fail('Server: enter a host name such as smtp.example.com, without http:// or a port.');
        }
        if ($cfg['port'] < 1 || $cfg['port'] > 65535) {
            fail('Port must be between 1 and 65535.');
        }
        if ($cfg['from'] !== '' && !filter_var($cfg['from'], FILTER_VALIDATE_EMAIL)) {
            fail('"From" address does not look right.');
        }
        if ($method === 'smtp' && $cfg['host'] === '') {
            fail('Enter the SMTP server.');
        }
        if ($method !== 'off' && $cfg['from'] === '' && !filter_var($cfg['user'], FILTER_VALIDATE_EMAIL)) {
            fail('Enter a "From" address. Mail servers refuse mail without one, and the user name is not an email address.');
        }
        $newPass = (string)param('pass', '');
        $clear   = param('clear_pass') === '1';
        if ($action === 'mail_test') {
            $to = trim((string)param('to', ''));
            if ($method === 'off') {
                fail('Choose how to send email first.');
            }
            $cfg['pass'] = $newPass !== '' ? $newPass : ($clear ? '' : mail_settings(true)['pass']);
            try {
                send_mail($to, 'Test email from ' . site()['title'],
                    "This is a test email from the admin panel of " . site()['title'] . ".\n\nIf you can read it, email works and password-reset links will arrive.\n",
                    mail_html('Email works', ['This is a test email from the admin panel of ' . site()['title'] . '.',
                        'If you can read it, password-reset links and invitations will arrive too.']), $cfg);
            } catch (RuntimeException $e) {
                fail($e->getMessage(), 502);
            }
            json_out(['ok' => true]);
        }
        set_setting('mail_method', $cfg['method']);
        set_setting('smtp_preset', $cfg['preset']);
        set_setting('smtp_host', $cfg['host']);
        set_setting('smtp_port', (string)$cfg['port']);
        set_setting('smtp_secure', $cfg['secure']);
        set_setting('smtp_user', $cfg['user']);
        set_setting('smtp_from', $cfg['from']);
        set_setting('smtp_from_name', $cfg['from_name']);
        set_setting('smtp_verify', $cfg['verify'] ? '1' : '0');
        if ($newPass !== '') {
            set_setting('smtp_pass', mail_secret_seal($newPass));
        } elseif ($clear) {
            set_setting('smtp_pass', '');
        }
        json_out(['ok' => true, 'mail' => mail_settings()]);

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
