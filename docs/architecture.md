# Architecture

BytePort is plain PHP + SQLite + vanilla JavaScript. Every page is a PHP file that renders the page frame; the Explorer UI is built in the browser from JSON returned by the API.

## Files

| Path | Role |
|---|---|
| `lib/bootstrap.php` | Constants, the SQLite connection and schema migrations, settings, folder/file helpers (`folder_listing`, `folder_tree`, `folder_summary`, `file_row`), icon lists, `send_file()` with Range support |
| `lib/layout.php` | Shared HTML: `<head>` (theme before first paint, icon font), admin masthead, notice banner, footer |
| `lib/ZipStream.php` | Streams uncompressed ZIP/ZIP64 archives with an exact `Content-Length`, with no temp files and no ZipArchive |
| `index.php`, `api.php` | Public page and public read-only API |
| `admin/_auth.php` | Local-only check, session cookie (`BYTEPORT_ADMIN`, HttpOnly, SameSite=Strict), password hashing |
| `admin/index.php`, `admin/api.php` | Admin page and admin API (session + `X-CSRF` header on every POST) |
| `assets/common.js` | `BP` helpers: fetch, toasts, modals, menus (with submenus), file-type table, icons, preview, QR, theme |
| `assets/explorer.js` | `BP.Explorer(root, options)`: the reusable Explorer component |
| `assets/public.js`, `assets/admin.js` | Set up the Explorer with commands for each audience. `admin.js` also holds the dialogs, category editor and upload engine. |
| `assets/app.css`, `explorer.css`, `admin.css` | Base and theme variables, Explorer layout, admin-only styles |

## Data model (SQLite, WAL mode)

```
folders    id, parent_id, name, description, category_id, created_at, updated_at
           (id 0 is the root, "Home")
files      id, folder_id, name, stored, size, mime, description, sha256, downloads, created_at
categories id, name, icon, sort
settings   key, value      (site texts, admin password hash, migration flags)
```

Uploaded files are stored as `storage/files/<random>` and the real names are kept in the database. Renaming and moving therefore only touch the database, and odd file names are never a problem on disk.

## The Explorer component

`BP.Explorer(root, opts)` renders the whole window: top bar, command bar, navigation pane, items, details pane and status bar. Both pages use it with different options:

- **`api`**: functions that return listings (`list`, `tree`, `recent`, `search`)
- **`commands`**: a list of `{id, label, icon, when, run, keys, primary, pane, ctx, bar, menu…}`. The same list fills the command bar, the context menus, the details-pane buttons and the keyboard shortcuts.
- **Hooks:** `openFile`, `onRename`, `onMove`, `onCategoryEdit`, `paneEmpty`, `treeMenu` and others, used by the admin for inline rename, drag-to-move and category editing
- **`themeButton`**: adds the Auto / Light / Dark menu to the top bar (public page)

Navigation uses hash routes: `#/folder/<id>`, `#/category/<id>`, `#/recent` and `#/search/<folder>/<query>`. Back and Forward, bookmarks and shared links therefore work. View preferences are saved in `localStorage` under `bp-explorer-<scope>`.

## Uploads

1. The browser makes a key from the target folder and the file's name, size and date.
2. It asks `upload_status` how many bytes the server already has, then sends the rest in 8 MB chunks (`upload_chunk`), appending to `storage/chunks/<key>.part`.
3. `upload_finish` moves the part file into `storage/files/`, records it, and computes its SHA-256 while the data is still in the disk cache.

Resuming is automatic: the same file sent to the same folder has the same key.

## Downloads

- No address shows `.php`: `api` is served by `api.php`, `admin/api` by `admin/api.php`, and a GET for any `x.php` (or `index.php`) redirects to the clean URL. POSTs are rewritten, never redirected, so they keep their body.
- Every download URL ends in the file's name, because a browser's save dialog (and `wget`/`curl`) falls back to the last part of the URL. `dl/<id>/<name>` is rewritten to `api.php?a=download&id=<id>`; `zip/<id>` redirects to `zip/<id>/<Folder name>.zip`; the selection ZIP posts to `zip/selected/<name>.zip`. The real file name, sent in `Content-Disposition`, comes from the database.
- `send_file()` handles `Range` requests (resume, video seeking), and the download counter goes up once per download.
- `zip` and `zip_sel` stream a ZIP of a folder, or of any selection of files and folders, with unique entry names.
