# Admin guide

Open **http://localhost/BytePort/admin/** on the host PC. The admin panel uses the same Explorer as the public page, plus the tools below. It can't be opened from other devices.

## Uploading

- **Drag files or folders** from your computer onto the window. They upload into the folder you're viewing, and dropped folders keep their structure.
- Or use **Upload → Files / Folder** in the command bar.
- Files of any size are sent in 8 MB chunks. If an upload is interrupted (network drop, closed tab, restart), add the same file to the same folder again and it **resumes** where it stopped.
- The uploads panel shows progress and speed. You can cancel each upload.
- Uploading a file with the same name as an existing one in that folder gives it a new name (`setup (2).exe`); nothing is overwritten.

## Organising

| Task | How |
|---|---|
| New folder | **New folder** or **Ctrl+Shift+N**. You can set a category for top-level folders in the same dialog. |
| Rename | Select, then **F2** (in place), or **Properties** |
| Move | Drag items onto a folder, a tree entry or a part of the address bar, or use **Move to…** |
| Delete | **Del**, or **Delete** in the context menu. Deleting is permanent and removes folders with everything inside. |
| Folder notes | **Folder notes**: text shown to visitors in the details pane (links become clickable). Useful for licence servers and install steps. |
| File description | **Properties** on a file. Descriptions are searchable. |

## Categories and icons

Categories group the **top-level** folders on the home page and in the navigation pane. You can edit them from:

- **Categories** in the masthead: the full list, with **New category**, **Edit** and **Delete** on each row
- the navigation pane: hover a category and click the pencil, right-click it, or use the **+** next to *Categories*
- the **Edit** button on a category's group header at Home
- the category field in folder dialogs: **New** creates one there and selects it; the pencil edits the selected one

The editor has a name field, a searchable grid of [Material Symbols](https://fonts.google.com/icons) icons (search words like `pdf`, `video`, `security`, `book`) and a live preview. Deleting a category keeps its folders; they become *Uncategorised*.

To add icons to the picker, add Material Symbols names to `cat_icons()` in `lib/bootstrap.php`. The font URL includes only the icons listed there, to keep it small.

## Storage and checksums

The bottom of the navigation pane shows disk usage, the number of files, the total shared size, total downloads and the network address (with copy and QR buttons).

New uploads get a SHA-256 checksum automatically. Files added before checksums existed show an info bar with **Compute now**; it hashes them in the background.

## Site settings

The **settings** button in the masthead edits:

- **Logo**: upload a PNG, JPG, WebP, GIF or SVG (up to 2 MB; square works best). It becomes the browser-tab icon and appears in the details pane at Home, in the footer and on the admin header. It takes effect as soon as it's uploaded. **Remove** goes back to the built-in logo in `assets/img/`, if there is one. An optional white badge keeps dark logos visible on the dark-blue admin header.
- **Title** and **organisation line**: shown in the details pane at Home and in the footer
- **Notice**: the banner at the top of the public page (leave empty to hide it)
- **Contact** and **Copyright**: shown in the footer
- **Footer links**: the links at the right of the footer. Add, edit, reorder (↑ ↓) or remove them (up to 10), and choose for each whether it opens in a new tab. Addresses must start with `https://`, `http://` or `mailto:`. **Restore defaults** brings back IIT Kharagpur, CIC and the GitHub link.

## Administrators

**Admins** in the masthead lists the administrator accounts. Every administrator has the same rights: upload, manage files and settings, and add or remove other administrators. The admin panel still opens only on the host PC.

- **Add administrator:** give a name, a user name (used to sign in, along with the email address) and an email address. Then either set a password now and tell them, or, once email is set up, **email them an invitation** to choose their own (the link works once, for 7 days).
- **⋮ next to an administrator:** edit, set a new password for them, email a reset link (or resend an invitation), or remove them. You can't remove yourself, and the last administrator can't be removed. Setting someone's password signs out any session of theirs that is open.
- **Your name in the masthead:** *My account* (name, user name, email), *Change password* and *Log out*.

Accounts from before this feature: the old single password became the account **admin**. Sign in with user name `admin` and the same password, then add your email under *My account* so you can reset the password later.

## Forgotten password

1. **Email link:** on the sign-in page choose **Forgot password?** and enter your user name or email. If the account has an email address and email is set up, a link arrives that works once, for one hour, and only on the host PC.
2. **Another administrator** can set a new password for you, or send you a reset link, from **Admins**.
3. **Command line**, on the host PC, when neither of the above is possible:

   ```
   D:\WebServer\php\php.exe tools\reset-password.php            (lists the administrators)
   D:\WebServer\php\php.exe tools\reset-password.php admin      (prints a new temporary password)
   ```

   Run it in the BytePort folder. Sign in with the temporary password, then change it.

## Email (SMTP)

**Email** in the masthead sets how password-reset links and invitations are sent.

- **Through an SMTP server** (recommended). Choose a mail service to fill in the server, port and encryption:

  | Service | Server | Port | Encryption | Notes |
  |---|---|---|---|---|
  | IIT Kharagpur mail | `iitkgpmail.iitkgp.ac.in` | 587 | STARTTLS | Sign in with your full institute address and its password, as in the campus's other portals |
  | Gmail / Google Workspace | `smtp.gmail.com` | 587 | STARTTLS | Needs an app password |
  | Microsoft 365 / Outlook | `smtp.office365.com` | 587 | STARTTLS | SMTP AUTH must be allowed for the mailbox |
  | Yahoo Mail | `smtp.mail.yahoo.com` | 465 | SSL/TLS | Needs an app password |
  | Zoho Mail (India) | `smtp.zoho.in` | 465 | SSL/TLS | `smtp.zoho.com` outside India |
  | Other server | any | 587 / 465 / 25 | STARTTLS / SSL/TLS / none | |

  The password is stored encrypted (AES-256-GCM, key in `storage/mail.key`) and is never shown again; leave the field empty to keep it. **Verify the server certificate** stays on unless the server is a trusted internal one with its own certificate. The **From** address defaults to the SMTP user name when that is an email address.
- **PHP's built-in mail()** uses the SMTP server set in `php.ini` (`SMTP`, `smtp_port`, `sendmail_from`).
- **Off:** passwords can then be reset only by another administrator or on the command line.

**Send test** sends a message with the settings as they are in the form, before saving, and shows the mail server's answer if it fails.
