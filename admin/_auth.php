<?php
declare(strict_types=1);

require __DIR__ . '/../lib/bootstrap.php';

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

function admin_has_password(): bool
{
    return setting('admin_password') !== null;
}

function admin_logged_in(): bool
{
    return !empty($_SESSION['admin']);
}

function admin_check_password(string $password): bool
{
    $hash = setting('admin_password');
    return $hash !== null && password_verify($password, $hash);
}

function admin_set_password(string $password): void
{
    set_setting('admin_password', password_hash($password, PASSWORD_DEFAULT));
}
