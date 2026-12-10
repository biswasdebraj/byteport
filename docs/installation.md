# Installation

## Requirements

| Component | Version / setting |
|---|---|
| Web server | Apache 2.4 with `mod_rewrite`, and `AllowOverride All` for the project folder |
| PHP | 8.1 or newer (tested on 8.5) |
| PHP extensions | `pdo_sqlite`, `mbstring`, `fileinfo` (all enabled by default in XAMPP) |
| Disk | Enough free space for your files; uploads are stored inside `storage/` |

There's no database server, Composer or Node.js to install. The SQLite database is created automatically on the first request.

## Setup (Windows + XAMPP)

1. Install XAMPP and start **Apache** from the XAMPP Control Panel.
2. Copy or clone the project into the web root, for example `C:\xampp\htdocs\BytePort`:
   ```bash
   git clone https://github.com/biswasdebraj/byteport.git C:/xampp/htdocs/BytePort
   ```
3. On the same PC, open **http://localhost/BytePort/admin/** and create the first administrator account (name, user name, email and a password of at least 8 characters). Add more administrators, and set up email for password resets, from the admin panel (see the [admin guide](admin-guide.md)).
4. The admin panel shows the network address (e.g. `http://10.0.0.5/BytePort/`), with a copy button and a QR code. Share it with your users.

On Linux, give the web-server user write access to the project so it can create `storage/`:

```bash
sudo mkdir -p /var/www/html/BytePort/storage
sudo chown -R www-data: /var/www/html/BytePort/storage
```

## PHP settings

Uploads are sent in 8 MB chunks, so large files don't need large PHP limits. These values must be at least:

```ini
post_max_size = 40M          ; must exceed the 8 MB chunk size
upload_max_filesize = 40M
max_execution_time = 300     ; ZIP downloads and checksum jobs lift this themselves
```

`BP_CHUNK_SIZE` in `lib/bootstrap.php` sets the chunk size. If you raise it, raise `post_max_size` to match.

## Letting other devices connect

- **Windows Firewall:** allow inbound TCP port 80 for *Apache HTTP Server*, on the **Private** profile.
- Set the Windows network connection to **Private**, not Public.
- Give the PC a fixed IP address (a DHCP reservation, or a static IP) so the address you share doesn't change.

## Access rules

| Path | Who can reach it |
|---|---|
| `/BytePort/` and `api` | Everyone on the network (read-only) |
| `/BytePort/admin/` | Only the host PC (`Require local` in `admin/.htaccess`, plus a PHP check) |
| `storage/`, `lib/`, `docs/`, `.git/`, `*.md` | Nobody (blocked by `.htaccess`) |

## Backup and moving to another PC

Everything that changes at runtime lives in `storage/`:

- `byteport.sqlite`: folders, file details, categories, settings, administrator accounts (password hashes) and the encrypted SMTP password
- `mail.key`: the key for the SMTP password (without it, enter the SMTP password again)
- `files/`: the uploaded files, under random names
- `chunks/`: partial uploads (safe to delete when no upload is running)

To back up or move the repository, stop Apache and copy the whole `storage/` folder.

## Upgrading

```bash
cd C:/xampp/htdocs/BytePort
git pull
```

`storage/` is not tracked by git, so your data is untouched. Database changes are applied automatically on the next request.

## Reset

If you only forgot a password, see *Forgotten password* in the [admin guide](admin-guide.md). To start over completely, including the administrator accounts: stop Apache, delete `storage/byteport.sqlite*` and the contents of `storage/files/`, then start Apache again.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Others can't open the page | Check the firewall rule and that the network profile is Private. Test with `http://<ip>/BytePort/` on the host first. |
| `dl/...` links return 404 | `mod_rewrite` is off, or `AllowOverride` is not `All` |
| Admin page says it's only available on the host computer | You're opening it from another device; use `http://localhost/BytePort/admin/` on the host |
| Icons show as words | The client can't reach fonts.googleapis.com. The page still works; buttons show text labels. |
| Uploads fail immediately | `post_max_size` is below the chunk size (see PHP settings) |
