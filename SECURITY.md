# Security

## Model

BytePort is built for a **trusted local network**. Visitors can only read; one administrator, working at the host PC, can change anything.

- **Public side:** read-only. Users can list, search, preview and download, and nothing else. There are no accounts and no uploads.
- **Admin side:** reachable only from the host PC. `admin/.htaccess` uses `Require local`, and `admin/_auth.php` checks the client address again.
  - Login is by password; it is stored with `password_hash()`.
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
