# BytePort

**A self-hosted, Explorer-style file repository for a local network.** One administrator publishes; everyone on the network browses and downloads.

BytePort runs on a plain Apache + PHP setup (e.g. XAMPP) with SQLite. It has no build step, no database server and no external PHP dependencies. It was built as the *Software Repository* of the Computer & Informatics Centre, IIT Kharagpur, and works just as well for software installers as for PDFs, documents, slides, ISOs or videos.

---

## Highlights

- **Windows Explorer-like interface** for visitors and the admin. It has a navigation pane (folder tree, Recent, Categories), Back / Forward / Up, a clickable address bar, search scoped to the current folder, a command bar, a details pane and a status bar.
- **Four views:** Large icons (with image thumbnails), Tiles, List and Details. Details has sortable, resizable columns. Items can be grouped by category, type or date.
- **Select and download:** Ctrl/Shift-click, check boxes, drag a box, or use the keyboard. Selections carry across folders and download as **one ZIP**. ZIPs are streamed on the fly, ZIP64 and of any size.
- **Categories with Material Symbols icons:** create, rename and re-icon them from a searchable picker with a live preview.
- **Admin tools:**
  - drag-and-drop upload of files and whole folders, with **resumable chunked uploads** of any size
  - drag items to move them, rename in place (F2), folder notes
  - SHA-256 checksums
  - a storage meter
  - a QR code for the network address
  - several administrator accounts, password reset by email link (or from the command line), and SMTP settings with presets for IIT Kharagpur mail, Gmail, Microsoft 365, Yahoo and Zoho
- **Friendly downloads:** clean links (`/dl/<id>/<filename>`) that work with `wget` and `curl`. HTTP Range support allows resuming and video seeking. QR codes help phones.
- **Theme:** Auto (light by day, dark at night), Light or Dark.
- **Responsive:** works on phones, and still works with no internet access (the icon font falls back to text labels).

## Quick start

```bash
# 1. Put the project in your web root (XAMPP example)
cd C:/xampp/htdocs
git clone https://github.com/biswasdebraj/byteport.git BytePort

# 2. Start Apache, then open the admin panel on the same PC
#    http://localhost/BytePort/admin/      (create the first admin account on first visit)

# 3. Share the network address shown in the admin panel
#    http://<this-pc-ip>/BytePort/
```

Requirements: **PHP 8.1+** with `pdo_sqlite`, `mbstring` and `fileinfo`, plus **Apache** with `mod_rewrite` and `AllowOverride All`. See **[docs/installation.md](docs/installation.md)** for details, PHP limits and firewall notes.

## Documentation

| Guide | What's inside |
|---|---|
| [Installation](docs/installation.md) | Requirements, setup, PHP settings, firewall, backup, upgrade, reset |
| [User guide](docs/user-guide.md) | Browsing, views, selecting and downloading, keyboard shortcuts |
| [Admin guide](docs/admin-guide.md) | Uploading, folders, categories and icons, site settings, checksums |
| [Architecture](docs/architecture.md) | Code layout, data model, how the Explorer UI is put together |
| [HTTP API](docs/api.md) | Public and admin endpoints |
| [Security](SECURITY.md) | Security model and how to report a problem |

## Project layout

```
BytePort/
├── index.php            Public page (Explorer)
├── api.php              Public read-only API: list, search, download, ZIP
├── admin/               Admin panel; only reachable from the host PC
│   ├── index.php
│   ├── api.php          Uploads, folders, categories, settings, accounts, email (session + CSRF)
│   └── _auth.php
├── lib/                 bootstrap.php (DB, helpers), layout.php, mail.php, ZipStream.php
├── tools/               reset-password.php (command line only)
├── assets/              CSS, JS (common, explorer, public, admin, auth), vendor/qrcode.js
├── docs/                Documentation
└── storage/             Created at runtime: SQLite DB, uploaded files, partial uploads
```

## Branding

The logo and page texts are editable in **Admin → Site settings**: logo upload, title, organisation line, notice banner, contact, copyright and footer links. The institutional emblem is **not** included in this repository. To use your own logo, drop it into `assets/img/`, as described in [assets/img/README.md](assets/img/README.md).

## Licence

[MIT](LICENSE) © 2026 Debraj Biswas.
Bundles [QR Code Generator](https://github.com/kazuhikoarase/qrcode-generator) by Kazuhiko Arase (MIT). Icons are [Material Symbols](https://fonts.google.com/icons) by Google (Apache 2.0), loaded from Google Fonts.
