<?php
declare(strict_types=1);

require __DIR__ . '/../lib/bootstrap.php';
require __DIR__ . '/../lib/mail.php';

// The admin area is reachable only from this computer. (.htaccess enforces
// the same rule at the Apache level; this is the second lock.)
if (!is_local_request()) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    exit('The BytePort admin panel is only available on the host computer.');
}

session_name('BYTEPORT_ADMIN');
session_set_cookie_params([
    'lifetime' => 0,
    'path'     => '/',
    'httponly' => true,
    'samesite' => 'Strict',
]);
session_start();

if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
}

const BP_MIN_PASSWORD = 8;
const BP_RESET_TTL    = 3600;      // a reset link works for an hour
const BP_INVITE_TTL   = 7 * 86400; // an invitation for a week

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

function admin_count(): int
{
    return (int)db()->query('SELECT COUNT(*) FROM admins')->fetchColumn();
}

function admin_get(int $id): ?array
{
    $st = db()->prepare('SELECT * FROM admins WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: null;
}

/** Find an account by user name or email address. */
function admin_find(string $who): ?array
{
    $who = trim($who);
    if ($who === '') {
        return null;
    }
    $st = db()->prepare("SELECT * FROM admins WHERE username = ? COLLATE NOCASE OR (email <> '' AND email = ? COLLATE NOCASE) LIMIT 1");
    $st->execute([$who, $who]);
    return $st->fetch() ?: null;
}

/** What the browser may see of an account. */
function admin_public(array $a): array
{
    return [
        'id'         => (int)$a['id'],
        'name'       => $a['name'],
        'username'   => $a['username'],
        'email'      => $a['email'],
        'created_at' => (int)$a['created_at'],
        'last_login' => (int)$a['last_login'],
        'invited'    => $a['password'] === '' && $a['reset_hash'] !== '',
    ];
}

/** Check and tidy name / username / email; fails with a message on bad input. */
function admin_clean_fields(array $in, ?int $selfId = null): array
{
    $name  = mb_substr(trim((string)($in['name'] ?? '')), 0, 80);
    $user  = trim((string)($in['username'] ?? ''));
    $email = trim((string)($in['email'] ?? ''));
    if ($name === '') {
        fail('Enter a name.');
    }
    if (!preg_match('/^[A-Za-z0-9._-]{3,32}$/', $user)) {
        fail('User name: 3 to 32 letters, digits, dots, dashes or underscores.');
    }
    if ($email !== '' && (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 160)) {
        fail('That email address does not look right.');
    }
    $st = db()->prepare('SELECT id FROM admins WHERE username = ? COLLATE NOCASE AND id <> ?');
    $st->execute([$user, $selfId ?? 0]);
    if ($st->fetchColumn()) {
        fail('Another administrator already has that user name.');
    }
    if ($email !== '') {
        $st = db()->prepare('SELECT id FROM admins WHERE email = ? COLLATE NOCASE AND id <> ?');
        $st->execute([$email, $selfId ?? 0]);
        if ($st->fetchColumn()) {
            fail('Another administrator already uses that email address.');
        }
    }
    return ['name' => $name, 'username' => $user, 'email' => $email];
}

function admin_check_new_password(string $pw): void
{
    if (mb_strlen($pw) < BP_MIN_PASSWORD) {
        fail('Use at least ' . BP_MIN_PASSWORD . ' characters for the password.');
    }
    if (strlen($pw) > 200) {
        fail('That password is too long.');
    }
}

/** Set a password; this also cancels any pending reset link and signs out the account's other sessions. */
function admin_set_password(int $id, string $password): void
{
    db()->prepare("UPDATE admins SET password = ?, reset_hash = '', reset_expires = 0 WHERE id = ?")
        ->execute([password_hash($password, PASSWORD_DEFAULT), $id]);
}

function admin_verify(array $a, string $password): bool
{
    return $a['password'] !== '' && password_verify($password, $a['password']);
}

// ---------------------------------------------------------------------------
// Session: holds the account id and a fingerprint of its password hash, so a
// password change (or a removed account) signs the old sessions out.
// ---------------------------------------------------------------------------

function admin_fingerprint(array $a): string
{
    return substr(hash('sha256', $a['password']), 0, 16);
}

function admin_login(array $a): void
{
    session_regenerate_id(true);
    $_SESSION['admin']    = (int)$a['id'];
    $_SESSION['admin_fp'] = admin_fingerprint($a);
    db()->prepare('UPDATE admins SET last_login = ? WHERE id = ?')->execute([time(), $a['id']]);
}

/** The signed-in account, or null. */
function admin_current(): ?array
{
    static $cur = false;
    if ($cur !== false) {
        return $cur;
    }
    $sid = $_SESSION['admin'] ?? null;
    // sessions from before accounts existed: they belong to the migrated "admin" account
    if ($sid === true && ($a = admin_find('admin'))) {
        $_SESSION['admin']    = (int)$a['id'];
        $_SESSION['admin_fp'] = admin_fingerprint($a);
        return $cur = $a;
    }
    $a = is_int($sid) ? admin_get($sid) : null;
    if (!$a || !hash_equals(admin_fingerprint($a), (string)($_SESSION['admin_fp'] ?? ''))) {
        return $cur = null;
    }
    return $cur = $a;
}

function admin_logged_in(): bool
{
    return admin_current() !== null;
}

/** After changing one's own password: keep this session signed in. */
function admin_refresh_session(int $id): void
{
    $a = admin_get($id);
    if ($a) {
        $_SESSION['admin_fp'] = admin_fingerprint($a);
    }
}

// ---------------------------------------------------------------------------
// Reset / invitation links
// ---------------------------------------------------------------------------

/** The admin page's address as this browser reaches it (the host computer). */
function admin_page_url(): string
{
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $host   = $_SERVER['HTTP_HOST'] ?? 'localhost';
    if (!preg_match('/^[A-Za-z0-9.\-\[\]:]+$/', $host)) {
        $host = 'localhost';
    }
    $dir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/admin/x')), '/');
    return $scheme . '://' . $host . $dir . '/';
}

/** Make a single-use link; only its hash is stored. */
function admin_make_link(int $id, int $ttl): string
{
    $token = bin2hex(random_bytes(24));
    db()->prepare('UPDATE admins SET reset_hash = ?, reset_expires = ?, reset_sent_at = ? WHERE id = ?')
        ->execute([hash('sha256', $token), time() + $ttl, time(), $id]);
    return admin_page_url() . '?reset=' . $token;
}

/** The account a reset token belongs to, if the token is valid and not expired. */
function admin_by_token(string $token): ?array
{
    if (!preg_match('/^[a-f0-9]{48}$/', $token)) {
        return null;
    }
    $st = db()->prepare("SELECT * FROM admins WHERE reset_hash = ? AND reset_expires >= ?");
    $st->execute([hash('sha256', $token), time()]);
    return $st->fetch() ?: null;
}

/** Email a reset (or invitation) link. Throws RuntimeException if sending fails. */
function admin_send_link(array $a, bool $invite, ?array $by = null): void
{
    if ($a['email'] === '') {
        throw new RuntimeException($a['name'] . ' has no email address.');
    }
    $site = site()['title'];
    $url  = admin_make_link((int)$a['id'], $invite ? BP_INVITE_TTL : BP_RESET_TTL);
    if ($invite) {
        $subject = "You are an administrator of $site";
        $lines = [
            'Hello ' . $a['name'] . ',',
            ($by ? $by['name'] : 'An administrator') . " has added you as an administrator of $site. Your user name is \"{$a['username']}\".",
            'Choose your password with the link below. It works once, for 7 days, and only on the computer that hosts the repository.',
        ];
        $button = 'Choose your password';
    } else {
        $subject = "Reset your $site admin password";
        $lines = [
            'Hello ' . $a['name'] . ',',
            "Someone asked to reset the password of the account \"{$a['username']}\".",
            'The link below works once, for one hour, and only on the computer that hosts the repository. If you did not ask for this, ignore this email: your password stays the same.',
        ];
        $button = 'Choose a new password';
    }
    $text = implode("\n\n", $lines) . "\n\n" . $button . ":\n" . $url . "\n";
    try {
        send_mail($a['email'], $subject, $text, mail_html($subject, $lines, $button, $url));
    } catch (RuntimeException $e) {
        // an email that never left must not leave a working link behind
        db()->prepare("UPDATE admins SET reset_hash = '', reset_expires = 0 WHERE id = ?")->execute([$a['id']]);
        throw $e;
    }
}
