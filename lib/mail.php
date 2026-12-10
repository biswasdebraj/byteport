<?php
declare(strict_types=1);

// Outgoing email: settings, presets and a small SMTP client (no libraries).
// Methods: "off", "smtp" (STARTTLS, SSL/TLS or plain; AUTH PLAIN/LOGIN) and
// "mail" (PHP's mail(), which uses the SMTP server set in php.ini).

/** Well-known servers. The IIT Kharagpur entry matches the campus's other portals. */
const BP_MAIL_PRESETS = [
    'iitkgp'    => ['label' => 'IIT Kharagpur mail',         'host' => 'iitkgpmail.iitkgp.ac.in', 'port' => 587, 'secure' => 'tls',
                    'help' => 'Sign in with your full institute address (for example name@adm.iitkgp.ac.in) and its password.'],
    'gmail'     => ['label' => 'Gmail / Google Workspace',   'host' => 'smtp.gmail.com',          'port' => 587, 'secure' => 'tls',
                    'help' => 'Use an app password (Google Account → Security → App passwords). Your normal password will be refused.'],
    'microsoft' => ['label' => 'Microsoft 365 / Outlook',    'host' => 'smtp.office365.com',      'port' => 587, 'secure' => 'tls',
                    'help' => 'SMTP AUTH must be allowed for the mailbox. Accounts with two-step sign-in need an app password.'],
    'yahoo'     => ['label' => 'Yahoo Mail',                 'host' => 'smtp.mail.yahoo.com',     'port' => 465, 'secure' => 'ssl',
                    'help' => 'Use an app password (Account security → Generate app password).'],
    'zoho'      => ['label' => 'Zoho Mail (India)',          'host' => 'smtp.zoho.in',            'port' => 465, 'secure' => 'ssl',
                    'help' => 'Use smtp.zoho.com for accounts outside India. App passwords are needed with two-step sign-in.'],
    'custom'    => ['label' => 'Other server',               'host' => '',                        'port' => 587, 'secure' => 'tls',
                    'help' => 'Any SMTP server. Port 587 usually means STARTTLS, 465 SSL/TLS, 25 no encryption.'],
];

/** The saved settings. The password is returned only when $withPassword is true. */
function mail_settings(bool $withPassword = false): array
{
    $s = [
        'method'    => setting('mail_method', 'off'),
        'preset'    => setting('smtp_preset', 'iitkgp'),
        'host'      => setting('smtp_host', ''),
        'port'      => (int)setting('smtp_port', '587'),
        'secure'    => setting('smtp_secure', 'tls'),
        'user'      => setting('smtp_user', ''),
        'from'      => setting('smtp_from', ''),
        'from_name' => setting('smtp_from_name', ''),
        'verify'    => setting('smtp_verify', '1') === '1',
        'has_pass'  => setting('smtp_pass', '') !== '',
    ];
    if ($withPassword) {
        $s['pass'] = mail_secret_open((string)setting('smtp_pass', ''));
    }
    return $s;
}

function mail_ready(): bool
{
    $s = mail_settings();
    return $s['method'] === 'mail' || ($s['method'] === 'smtp' && $s['host'] !== '');
}

/** The address mail is sent from: the From setting, else the SMTP user name if it is an address. */
function mail_from_address(array $s): string
{
    if ($s['from'] !== '') {
        return $s['from'];
    }
    if (filter_var($s['user'], FILTER_VALIDATE_EMAIL)) {
        return $s['user'];
    }
    return 'no-reply@' . (preg_replace('/[^a-z0-9.-]/i', '', gethostname() ?: '') ?: 'localhost');
}

// --- the SMTP password at rest: AES-256-GCM with a key kept in storage/ ---

function mail_key(): string
{
    $file = BP_STORAGE . '/mail.key';
    $key = is_file($file) ? (string)file_get_contents($file) : '';
    if (strlen($key) !== 32) {
        $key = random_bytes(32);
        file_put_contents($file, $key, LOCK_EX);
    }
    return $key;
}

function mail_secret_seal(string $plain): string
{
    if ($plain === '') {
        return '';
    }
    $iv  = random_bytes(12);
    $tag = '';
    $ct  = openssl_encrypt($plain, 'aes-256-gcm', mail_key(), OPENSSL_RAW_DATA, $iv, $tag);
    return 'v1:' . base64_encode($iv . $tag . $ct);
}

function mail_secret_open(string $sealed): string
{
    if (!str_starts_with($sealed, 'v1:')) {
        return '';
    }
    $raw = base64_decode(substr($sealed, 3), true);
    if ($raw === false || strlen($raw) < 29) {
        return '';
    }
    $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', mail_key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $plain === false ? '' : $plain;
}

// --- sending -------------------------------------------------------------

/**
 * Send one message. Throws RuntimeException with a readable reason on failure.
 * $override: settings to use instead of the saved ones (for "Send test email").
 */
function send_mail(string $to, string $subject, string $text, string $html = '', ?array $override = null): void
{
    $s = $override ?? mail_settings(true);
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('Not a valid email address: ' . $to);
    }
    $from = mail_from_address($s);
    $name = $s['from_name'] !== '' ? $s['from_name'] : site()['title'];
    $msg  = mail_build($from, $name, $to, $subject, $text, $html);

    if ($s['method'] === 'mail') {
        // mail() takes To and Subject separately and the rest as extra headers.
        [$head, $body] = explode("\r\n\r\n", $msg['data'], 2);
        $extra = implode("\r\n", array_filter(explode("\r\n", $head),
            fn($l) => !preg_match('/^(To|Subject):/i', $l)));
        if (!@mail($to, $msg['subject'], $body, $extra)) {
            $err = error_get_last()['message'] ?? 'mail() returned false';
            throw new RuntimeException('PHP mail() failed: ' . $err . '. Check the SMTP settings in php.ini.');
        }
        return;
    }
    if ($s['method'] !== 'smtp' || $s['host'] === '') {
        throw new RuntimeException('Email is not set up. Open Email settings in the admin panel.');
    }
    (new SmtpClient($s))->send($from, $to, $msg['data']);
}

/** Build a UTF-8 multipart/alternative message. Returns ['subject' => encoded, 'data' => headers + body]. */
function mail_build(string $from, string $fromName, string $to, string $subject, string $text, string $html): array
{
    foreach ([$from, $fromName, $to, $subject] as $h) {
        if (preg_match('/[\r\n]/', $h)) {
            throw new RuntimeException('Line breaks are not allowed in mail headers.');
        }
    }
    $enc  = fn(string $s) => preg_match('/[^\x20-\x7E]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s;
    $quoted = fn(string $s) => preg_match('/[^\x20-\x7E]/', $s) ? $enc($s) : '"' . addcslashes($s, '"\\') . '"';
    $domain = substr(strrchr($from, '@') ?: '@localhost', 1);
    $subj = $enc($subject);
    $head = [
        'Date: ' . date(DATE_RFC2822),
        'From: ' . $quoted($fromName) . ' <' . $from . '>',
        'To: <' . $to . '>',
        'Subject: ' . $subj,
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $domain . '>',
        'MIME-Version: 1.0',
        'X-Mailer: ' . site()['title'],
    ];
    $b64 = fn(string $s) => rtrim(chunk_split(base64_encode($s), 76, "\r\n"));
    if ($html === '') {
        $head[] = 'Content-Type: text/plain; charset=UTF-8';
        $head[] = 'Content-Transfer-Encoding: base64';
        $body = $b64($text);
    } else {
        $bnd = 'bp-' . bin2hex(random_bytes(10));
        $head[] = 'Content-Type: multipart/alternative; boundary="' . $bnd . '"';
        $body = "--$bnd\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . $b64($text)
              . "\r\n--$bnd\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . $b64($html)
              . "\r\n--$bnd--";
    }
    return ['subject' => $subj, 'data' => implode("\r\n", $head) . "\r\n\r\n" . $body];
}

/** A plain, readable HTML email: heading, paragraphs, one button. */
function mail_html(string $heading, array $paragraphs, ?string $buttonText = null, ?string $buttonUrl = null): string
{
    $p = implode('', array_map(fn($t) => '<p style="margin:0 0 14px">' . h($t) . '</p>', $paragraphs));
    $btn = $buttonUrl ? '<p style="margin:22px 0"><a href="' . h($buttonUrl) . '" style="background:#0b3a6e;color:#fff;'
        . 'text-decoration:none;padding:10px 18px;border-radius:6px;display:inline-block">' . h((string)$buttonText) . '</a></p>'
        . '<p style="margin:0 0 14px;color:#667;font-size:13px">If the button does not work, copy this address into the browser:<br>'
        . '<span style="word-break:break-all">' . h($buttonUrl) . '</span></p>' : '';
    return '<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f3f5f8;font:15px/1.5 Segoe UI,Arial,sans-serif;color:#1d2433">'
        . '<div style="max-width:520px;margin:auto;background:#fff;border:1px solid #dde3ea;border-radius:10px;overflow:hidden">'
        . '<div style="background:#0b3a6e;color:#fff;padding:14px 22px;border-bottom:3px solid #c9a227;font-weight:600">'
        . h(site()['title']) . '</div><div style="padding:22px">'
        . '<h1 style="font-size:18px;margin:0 0 12px">' . h($heading) . '</h1>' . $p . $btn
        . '</div></div></body></html>';
}

final class SmtpClient
{
    /** @var resource|null */
    private $sock = null;
    private array $log = [];

    public function __construct(private array $s) {}

    public function send(string $from, string $to, string $data): void
    {
        try {
            $this->connect();
            $ext = $this->hello();
            if ($this->s['secure'] === 'tls') {
                if (!preg_match('/^STARTTLS\b/mi', $ext)) {
                    throw new RuntimeException('The server does not offer STARTTLS. Choose SSL/TLS or no encryption.');
                }
                $this->cmd('STARTTLS', [220]);
                $this->crypto();
                $ext = $this->hello();
            }
            if ($this->s['user'] !== '') {
                $this->auth($ext);
            }
            $this->cmd('MAIL FROM:<' . $from . '>', [250]);
            $this->cmd('RCPT TO:<' . $to . '>', [250, 251]);
            $this->cmd('DATA', [354]);
            // dot-stuffing: a line that starts with "." gets one more
            $this->cmd(preg_replace('/^\./m', '..', $data) . "\r\n.", [250]);
            $this->cmd('QUIT', [221], false);
        } finally {
            if ($this->sock) {
                fclose($this->sock);
            }
        }
    }

    private function connect(): void
    {
        $verify = (bool)$this->s['verify'];
        $ssl = [
            'verify_peer'       => $verify,
            'verify_peer_name'  => $verify,
            'allow_self_signed' => !$verify,
            'peer_name'         => $this->s['host'],
            'SNI_enabled'       => true,
        ];
        if ($ca = self::caFile()) {
            $ssl['cafile'] = $ca;
        }
        $ctx = stream_context_create(['ssl' => $ssl]);
        $remote = ($this->s['secure'] === 'ssl' ? 'ssl://' : 'tcp://') . $this->s['host'] . ':' . (int)$this->s['port'];
        $this->sock = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
        if (!$this->sock) {
            $why = $errstr ?: (error_get_last()['message'] ?? 'unknown error');
            if (stripos($why, 'certificate') !== false) {
                $why .= ' (the server certificate could not be verified; untick "Verify the server certificate" only for a trusted internal server)';
            }
            throw new RuntimeException("Could not connect to {$this->s['host']}:{$this->s['port']}: $why");
        }
        stream_set_timeout($this->sock, 20);
        $this->expect([220]);
    }

    private function crypto(): void
    {
        $method = STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT') ? STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT : 0);
        if (!@stream_socket_enable_crypto($this->sock, true, $method)) {
            $why = error_get_last()['message'] ?? 'TLS handshake failed';
            throw new RuntimeException('STARTTLS failed: ' . $why);
        }
    }

    private function hello(): string
    {
        $me = preg_replace('/[^A-Za-z0-9.-]/', '', gethostname() ?: '') ?: 'localhost';
        try {
            return $this->cmd('EHLO ' . $me, [250]);
        } catch (RuntimeException) {
            return $this->cmd('HELO ' . $me, [250]);
        }
    }

    private function auth(string $ext): void
    {
        $user = $this->s['user'];
        $pass = (string)($this->s['pass'] ?? '');
        preg_match('/^AUTH[ =](.*)$/mi', $ext, $m);
        $mechs = strtoupper($m[1] ?? 'PLAIN LOGIN');
        try {
            if (str_contains($mechs, 'PLAIN')) {
                $this->cmd('AUTH PLAIN ' . base64_encode("\0" . $user . "\0" . $pass), [235], true, true);
            } elseif (str_contains($mechs, 'LOGIN')) {
                $this->cmd('AUTH LOGIN', [334]);
                $this->cmd(base64_encode($user), [334], true, true);
                $this->cmd(base64_encode($pass), [235], true, true);
            } else {
                throw new RuntimeException('The server offers no sign-in method this app supports (' . trim($mechs) . ').');
            }
        } catch (RuntimeException $e) {
            throw new RuntimeException('Sign-in to the mail server failed. Check the user name and password. ' . $e->getMessage());
        }
    }

    /** Send a line, read the reply, check its code. Returns the reply text. */
    private function cmd(string $line, array $ok, bool $strict = true, bool $secret = false): string
    {
        $this->log[] = 'C: ' . ($secret ? '********' : substr($line, 0, 200));
        if (@fwrite($this->sock, $line . "\r\n") === false) {
            throw new RuntimeException('The connection to the mail server was lost.');
        }
        return $this->expect($ok, $strict);
    }

    private function expect(array $ok, bool $strict = true): string
    {
        $reply = '';
        while (($l = fgets($this->sock, 1024)) !== false) {
            $reply .= $l;
            if (strlen($l) < 4 || $l[3] !== '-') {
                break;
            }
        }
        if ($reply === '') {
            $meta = stream_get_meta_data($this->sock);
            if ($strict) {
                throw new RuntimeException($meta['timed_out'] ? 'The mail server stopped answering (timeout).' : 'The mail server closed the connection.');
            }
            return '';
        }
        $this->log[] = 'S: ' . trim($reply);
        $code = (int)substr($reply, 0, 3);
        if ($strict && !in_array($code, $ok, true)) {
            throw new RuntimeException('The mail server said: ' . trim(preg_replace('/^\d{3}[ -]/m', '', $reply)));
        }
        // the extension list without the reply codes, one per line
        return preg_replace('/^\d{3}[ -]/m', '', $reply);
    }

    /** A CA bundle for certificate checks: php.ini's, else the one XAMPP ships with curl. */
    private static function caFile(): ?string
    {
        foreach ([ini_get('openssl.cafile'), ini_get('curl.cainfo'), dirname(PHP_BINARY) . '/curl-ca-bundle.crt',
                  dirname(PHP_BINARY) . '/../apache/bin/curl-ca-bundle.crt'] as $f) {
            if ($f && is_file($f)) {
                return $f;
            }
        }
        return null;
    }
}
