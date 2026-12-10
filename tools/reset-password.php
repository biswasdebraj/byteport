<?php
declare(strict_types=1);

// Reset an administrator's password from the command line, on the host computer.
// For when email is not set up and no other administrator can sign in.
//
//   php tools/reset-password.php                 list the administrators
//   php tools/reset-password.php <user or email> give that account a new temporary password

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/../lib/bootstrap.php';

$admins = db()->query('SELECT id, name, username, email FROM admins ORDER BY name COLLATE NOCASE')->fetchAll();
$who = trim($argv[1] ?? '');

if ($who === '' || in_array($who, ['-h', '--help'], true)) {
    if (!$admins) {
        echo "No administrator accounts yet. Open the admin page on this computer to create the first one.\n";
        exit(0);
    }
    echo "Administrators:\n";
    foreach ($admins as $a) {
        printf("  %-20s %-28s %s\n", $a['username'], $a['email'] ?: '(no email)', $a['name']);
    }
    echo "\nTo give one a new temporary password:\n  php tools/reset-password.php <user name or email>\n";
    exit(0);
}

$st = db()->prepare("SELECT * FROM admins WHERE username = ? COLLATE NOCASE OR (email <> '' AND email = ? COLLATE NOCASE) LIMIT 1");
$st->execute([$who, $who]);
$a = $st->fetch();
if (!$a) {
    fwrite(STDERR, "No administrator \"$who\". Run without arguments to list them.\n");
    exit(1);
}

// 12 characters, without look-alikes (0/O, 1/l/I)
$abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
$pw = '';
for ($i = 0; $i < 12; $i++) {
    $pw .= $abc[random_int(0, strlen($abc) - 1)];
}
db()->prepare("UPDATE admins SET password = ?, reset_hash = '', reset_expires = 0 WHERE id = ?")
    ->execute([password_hash($pw, PASSWORD_DEFAULT), $a['id']]);

echo "New temporary password for {$a['name']} ({$a['username']}):\n\n    $pw\n\n";
echo "Sign in with it, then choose your own under your name > Change password.\n";
echo "Any open sign-in of this account has been signed out.\n";
