# User guide

BytePort works like the file explorer on your computer, in the browser. Open the address your administrator gave you, e.g. `http://10.0.0.5/BytePort/`.

## Finding things

- **Navigation pane (left):** Home and its folder tree, **Recent** (the newest files) and **Categories**. On a phone, open it with the ☰ button.
- **Address bar:** shows where you are, e.g. *Home › MATLAB › R2024b*. Click any part to jump there. The small arrow after a part lists that folder's subfolders.
- **Back / Forward / Up / Refresh** buttons work like a browser's. Every folder has its own address, so you can bookmark or share it.
- **Search (Ctrl+F):** searches the current folder and everything inside it, by file name, folder name or description.

## Views

Open **View** in the command bar:

| View | Best for |
|---|---|
| Large icons | Pictures (they show as thumbnails) |
| Tiles | Icon, name, type and size side by side |
| List | Many items in compact columns |
| Details | Sortable, resizable columns: Name, Date modified, Type, Size (plus Location in search and Recent) |

The same menu sets **Group by** (category, type, date or none). Click a group header to collapse it. **Sort** sets the order; in Details you can also click a column header. The **Details** button shows or hides the details pane. Your choices are remembered in this browser.

## Selecting

- **Click** an item to highlight it. The details pane shows it, and the buttons act on it. A plain click never ticks anything.
- **Tick** items to pick several: use the check box (it appears when you point at an item), **Ctrl+click**, **Shift+click** for a range, **Space** on the focused item, **Ctrl+A**, or drag a box around items.
- Ticked items stay ticked when you move to another folder, so you can collect files from several places. A plain highlight stays behind in its folder.
- **Esc**, clicking empty space or **Clear selection** removes the ticks.

## Downloading

| You want | Do this |
|---|---|
| One file | Double-click it (documents, images, video and text open a preview first), or select it and press **Download** |
| Several items | Select them and press **Download as ZIP**. Folders are included with everything inside them. |
| A whole folder | Open it and press **Download folder** with nothing selected |
| A link for later or for another PC | Select the file, then **Copy link**. The link works with `wget` and `curl` and keeps the file name. |
| Download on your phone | Select the file and choose **QR code** in the details pane |

The details pane and **Properties (Alt+Enter)** show the file's size, date, location and **SHA-256 checksum**. Compare the checksum with your downloaded copy to make sure it arrived intact:

```powershell
Get-FileHash .\setup.exe -Algorithm SHA256      # Windows
```
```bash
sha256sum setup.iso                             # Linux / macOS: shasum -a 256
```

Downloads support resuming: `wget -c <link>` or `curl -C - -O <link>` carries on an interrupted download.

## Keyboard shortcuts

| Key | Action |
|---|---|
| Arrow keys | Move between items |
| Enter | Open the folder, or preview / download the file |
| Backspace / Alt+Up | Go up one folder |
| Alt+Left / Alt+Right | Back / Forward |
| Ctrl+A | Select all |
| Ctrl+F | Search this folder |
| F5 | Refresh |
| Alt+Enter | Properties |
| Typing letters | Jump to the item whose name starts with them |
| Menu key / Shift+F10 / right-click | Context menu |
| Esc | Close a menu or dialog |

## Theme

The theme button (top right of the window) switches between **Auto** (light from 6:00 to 18:00, dark otherwise), **Light** and **Dark**.
