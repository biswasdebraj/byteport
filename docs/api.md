# HTTP API

All responses are JSON unless noted. Errors return a non-2xx status and `{"error": "message"}`.

## Public (`api`), read-only, no authentication

| Request | Returns |
|---|---|
| `GET api?a=list&folder=<id>` | `folder`, `path` (breadcrumb), `folders`, `files`, `here` (recursive totals of this folder), `totals` (whole repository), `categories`. Use `folder=0` for Home. |
| `GET api?a=tree` | `folders` (id, parent_id, name, category_id, kids) and `categories` |
| `GET api?a=recent` | `files`: the 60 newest files, with their folder path |
| `GET api?a=search&q=<text>&folder=<id>` | `files` and `folders` matching the name (or a file's description) inside `folder` and its subfolders. `q` needs at least 2 characters. |
| `GET api?a=logo` | The uploaded site logo (404 if none) |
| `GET api?a=info` | `site` (texts) and `url` (the network address) |
| `GET dl/<id>/<filename>` | The file, as an attachment. Supports `Range`. Same as `api?a=download&id=<id>`. |
| `GET api?a=raw&id=<id>` | The file inline, for previews (images, PDF, audio, video, text) |
| `GET zip/<id>` | Redirects to `zip/<id>/<Folder name>.zip`, which streams the folder and its subfolders as a ZIP. `folder=0` is the whole repository. |
| `POST zip/selected/IITKGP-selected-<YYYYMMDD-HHMMSS>.zip` with form fields `files=1,2,3` and `folders=4,5` | One ZIP of the selection. A name of any other shape is replaced with the server's time. |

A file object looks like:

```json
{ "id": 12, "name": "Installation Guide.pdf", "size": 120000, "mime": "application/pdf",
  "kind": "pdf", "description": "", "sha256": "c2c64a75…", "downloads": 3,
  "created_at": 1765300000, "folder_id": 6, "path": "MATLAB / R2024b" }
```

Examples:

```bash
curl -s "http://10.0.0.5/BytePort/api?a=search&q=matlab&folder=0" | jq '.files[].name'
wget -c "http://10.0.0.5/BytePort/dl/12/Installation%20Guide.pdf"
curl -o pick.zip -d "files=12,13&folders=4" "http://10.0.0.5/BytePort/zip/selected/IITKGP-selected-20260101-120000.zip"
```

## Admin (`admin/api`), host PC only

Without a session (POST only):

| Action | Fields | Notes |
|---|---|---|
| `setup` | `name`, `username`, `email`, `password` | Creates the first account; refused once one exists |
| `login` | `who` (user name or email), `password` | |
| `forgot` | `who` | Emails a one-hour reset link if the account has an email address. 409 if email is off |
| `reset` | `token`, `password` | Uses a reset or invitation link and signs in |

Every other action needs:

- the `BYTEPORT_ADMIN` session cookie
- the `POST` method
- an `X-CSRF` header carrying the token embedded in the admin page

| Group | Actions |
|---|---|
| Own account | `me`, `account_save` (`name`, `username`, `email`), `password` (`current`, `password`), `logout` |
| Administrators | `admins`, `admin_add` (`name`, `username`, `email`, `mode` = `password` with `password`, or `invite`), `admin_update` (`id`, `name`, `username`, `email`), `admin_password` (`id`, `password`), `admin_send_link` (`id`), `admin_delete` (`id`) |
| Email | `mail_get`, `mail_save` and `mail_test` (`method` = `off`/`smtp`/`mail`, `preset`, `host`, `port`, `secure` = `tls`/`ssl`/`none`, `user`, `pass` (empty keeps the saved one), `clear_pass`, `from`, `from_name`, `verify`; `mail_test` also `to`) |
| Browse | `list`, `tree`, `stats` |
| Upload | `upload_status`, `upload_chunk` (raw body, `key`, `offset`), `upload_finish` (`key`, `size`, `name`, `folder`), `upload_cancel` |
| Folders and files | `mkdir`, `ensure_path`, `rename`, `describe`, `move`, `delete` |
| Categories | `categories`, `category_save` (`id?`, `name`, `icon`), `category_delete`, `set_category` |
| Logo | `logo_upload` (multipart field `logo`), `logo_remove`, `logo_badge` (`on`) |
| Maintenance | `checksum_next` (hashes files without a SHA-256), `settings` (`title`, `org`, `notice`, `contact`, `copyright`, `links` as JSON `[{label, url, newtab}]`) |

The admin API exists for the admin panel and may change between versions.
