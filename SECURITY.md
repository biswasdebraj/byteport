# Security

## Model

BytePort is built for a **trusted local network**. Visitors can only read; administrators, working at the host PC, can change anything.

- **Public side:** read-only. Users can list, search, preview and download, and nothing else. There are no accounts and no uploads.
- **Admin side:** reachable only from the host PC. `admin/.htaccess` uses `Require local`, and `admin/_auth.php` checks the client address again.
  - Each administrator has an account (user name or email, and a password stored with `password_hash()`).
  - Password-reset and invitation links are single-use, expire (1 hour / 7 days), and only their hash is stored.
  - The SMTP password is stored encrypted (AES-256-GCM); the key is in `storage/mail.key`. Back both up together, or re-enter the password after a restore.
  - `tools/reset-password.php` runs only from the command line; `tools/` is denied to the web.
  - The session cookie is HttpOnly and SameSite=Strict.
  - Every change needs a POST with a per-session CSRF token.
- **Storage:** `storage/` (database and files) and `lib/` deny all direct web access. Files are served only through `api.php`, which looks them up by numeric id. Stored files have random names, so the names users see never reach the file system.
- **Hidden from the web:** `.git/`, `docs/` and `*.md` are blocked by the root `.htaccess`.

## Recommendations

- Don't expose BytePort to the internet. Downloads are unauthenticated by design.
- Use HTTPS (a reverse proxy, or Apache with a certificate) if the network isn't trusted.
- Keep PHP and Apache up to date, and back up `storage/`.
- Licensed software: publish only what your licence allows to be shared on your network.

## Reporting a vulnerability

Please open a [private security advisory](https://github.com/biswasdebraj/byteport/security/advisories/new) on GitHub rather than a public issue. Include the steps to reproduce.
