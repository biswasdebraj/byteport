/* BytePort — helpers shared by the public page and the admin panel */
(function () {
  'use strict';

  const BP = (window.BP = window.BP || {});

  // ---------- icons (inline SVG, stroke-based) ----------
  const paths = {
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    zip: '<path d="M4 4h16v16H4z"/><path d="M12 4v2m0 2v2m0 2v2m-2 2h4v3h-4z"/>',
    upload: '<path d="M12 20V9m0 0-4 4m4-4 4 4M5 4h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    move: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M10 13h6m-2-2 2 2-2 2"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-4 4 3 3"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14a6.5 6.5 0 0 1 3 6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
    folderUp: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 16v-5m0 0-2.5 2.5M12 11l2.5 2.5"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    port: '<path d="M4 12h6m4 0h6M10 8v8m4-8v8"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    shield: '<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/><path d="M12 8v4M12 15.5h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  };
  // Google Material Symbols (category icons). If the font can't be fetched (no internet on
  // the network), icons are hidden instead of showing their ligature names as text.
  BP.msi = (name, cls = '') => `<span class="msi ${cls}" aria-hidden="true">${BP.esc(name || 'category')}</span>`;
  (function () {
    const root = document.documentElement;
    const off = () => { if (!root.classList.contains('msi-ok')) root.classList.add('msi-off'); };
    const timer = setTimeout(off, 5000);
    if (!document.fonts?.load) return off();
    document.fonts.load('24px "Material Symbols Rounded"', 'category').then((faces) => {
      clearTimeout(timer);
      if (faces.length) { root.classList.remove('msi-off'); root.classList.add('msi-ok'); } else off();
    }, off);
  })();

  BP.icon = (name, cls = '') =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;

  // ---------- formatting ----------
  BP.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  BP.size = (n) => {
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return n.toFixed(n < 10 ? 1 : 0) + ' ' + u[i];
  };

  BP.date = (ts) => {
    if (!ts) return '';
    const d = new Date(ts * 1000);
    const now = new Date();
    const sameYear = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
  };

  BP.dateTime = (ts) => new Date(ts * 1000).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  // ---------- file type badge ----------
  const groups = {
    image: 'jpg jpeg png gif webp bmp svg heic tif tiff ico avif raw',
    video: 'mp4 mkv mov avi webm m4v wmv flv ogv ts',
    audio: 'mp3 wav flac aac ogg m4a wma opus',
    doc: 'pdf doc docx odt rtf txt md ppt pptx odp epub tex',
    sheet: 'xls xlsx ods csv tsv',
    archive: 'zip rar 7z tar gz tgz bz2 xz iso img dmg',
    code: 'js ts py php c h cpp java go rs html htm css json xml yml yaml sql sh bat ps1 ipynb',
    app: 'exe msi apk deb rpm appimage jar pkg',
  };
  const extGroup = {};
  Object.entries(groups).forEach(([g, list]) => list.split(' ').forEach((e) => (extGroup[e] = g)));

  BP.ext = (name) => {
    const m = /\.([a-z0-9]{1,8})$/i.exec(name);
    return m ? m[1].toLowerCase() : '';
  };
  BP.badge = (name) => {
    const ext = BP.ext(name);
    const label = ext ? ext.slice(0, 4) : 'file';
    return `<span class="badge ${extGroup[ext] || ''}">${BP.esc(label)}</span>`;
  };
  BP.folderBadge = () => `<span class="badge folder">${BP.icon('folder')}</span>`;

  // ---------- file types (Explorer-style "Type" column and icons) ----------
  const TYPES = [
    ['pdf', 'PDF document', 'picture_as_pdf', 'red'],
    ['doc docx odt rtf dot dotx', 'Word document', 'description', 'blue'],
    ['xls xlsx xlsm ods', 'Spreadsheet', 'table_chart', 'green'],
    ['csv tsv', 'CSV data', 'table_chart', 'green'],
    ['ppt pptx odp pps ppsx', 'Presentation', 'slideshow', 'orange'],
    ['txt log nfo', 'Text document', 'article', 'slate'],
    ['md', 'Markdown document', 'article', 'slate'],
    ['tex bib', 'LaTeX source', 'article', 'slate'],
    ['epub mobi djvu azw3', 'E-book', 'menu_book', 'brown'],
    ['jpg jpeg png gif webp bmp svg heic tif tiff ico avif', '* image', 'image', 'purple'],
    ['mp4 mkv mov avi webm m4v wmv flv ogv ts', '* video', 'movie', 'pink'],
    ['mp3 wav flac aac ogg m4a wma opus', '* audio', 'audio_file', 'teal'],
    ['zip rar 7z tar gz tgz bz2 xz zst', 'Compressed (*) archive', 'folder_zip', 'amber'],
    ['iso img dmg vhd vhdx vmdk ova', 'Disc image', 'album', 'slate'],
    ['exe', 'Application', 'install_desktop', 'indigo'],
    ['msi msix appx appxbundle', 'Windows Installer package', 'install_desktop', 'indigo'],
    ['apk aab xapk', 'Android package', 'android', 'green'],
    ['deb rpm appimage snap flatpak run', 'Linux package', 'deployed_code', 'indigo'],
    ['pkg', 'macOS package', 'deployed_code', 'indigo'],
    ['jar war', 'Java archive', 'deployed_code', 'brown'],
    ['html htm', 'Web page', 'html', 'orange'],
    ['ipynb', 'Jupyter notebook', 'data_object', 'orange'],
    ['json xml yml yaml ini cfg conf toml reg', 'Configuration file', 'data_object', 'slate'],
    ['js ts py php c h cpp hpp java go rs css sql sh bat cmd ps1 m r jl f f90 cs vb lua pl rb', 'Source code', 'code', 'teal'],
    ['lic key pem crt cer pfx', 'Licence / key file', 'key', 'amber'],
  ];
  const typeByExt = {};
  TYPES.forEach(([exts, label, msi, tone]) => exts.split(' ').forEach((e) => (typeByExt[e] = { label, msi, tone })));
  BP.fileType = (name) => {
    const ext = BP.ext(name);
    const t = typeByExt[ext];
    if (!t) return { ext, label: ext ? `${ext.toUpperCase()} file` : 'File', msi: 'draft', tone: 'slate' };
    return { ext, label: t.label.replace('*', ext.toUpperCase()), msi: t.msi, tone: t.tone };
  };
  BP.FOLDER_TYPE = 'File folder';

  // Windows 11-style folder (inline SVG, so it works without the icon font)
  BP.folderSvg = (open = false) => `<svg class="fsvg" viewBox="0 0 48 48" aria-hidden="true">
    <path class="f-back" d="M4 11.5A3.5 3.5 0 0 1 7.5 8h11.1c.9 0 1.8.4 2.5 1l2.9 2.9c.6.6 1.5 1 2.4 1h14.1a3.5 3.5 0 0 1 3.5 3.5V19H4z"/>
    <path class="f-front" d="${open ? 'M2.4 21.6A2.5 2.5 0 0 1 4.8 18.5h40.6a2 2 0 0 1 1.9 2.5l-4 16.3a3.5 3.5 0 0 1-3.4 2.7H7.4a3.5 3.5 0 0 1-3.4-2.7z' : 'M4 18.5A2.5 2.5 0 0 1 6.5 16h35a2.5 2.5 0 0 1 2.5 2.5v18a3.5 3.5 0 0 1-3.5 3.5h-33A3.5 3.5 0 0 1 4 36.5z'}"/>
    <path class="f-shine" d="M6.5 16h35a2.5 2.5 0 0 1 2.5 2.5v.8H4v-.8A2.5 2.5 0 0 1 6.5 16z"/></svg>`;

  // icon for a file: tonal tile + Material symbol; the extension shows instead when the font is missing
  BP.fileIcon = (name) => {
    const t = BP.fileType(name);
    return `<span class="ft tone-${t.tone}">${BP.msi(t.msi)}<span class="ft-ext">${BP.esc((t.ext || 'file').slice(0, 4))}</span></span>`;
  };

  // ---------- menus (context menus, dropdowns, submenus) ----------
  // items: [{label, icon, kbd, run, checked, radio, disabled, danger, sub:[...], sep:true, bold}]
  let openMenus = [];
  BP.closeMenus = () => { openMenus.forEach((m) => m.remove()); openMenus = []; };
  BP.menu = (items, at, { anchor = null, level = 0, onClose = null } = {}) => {
    if (level === 0) BP.closeMenus();
    openMenus.slice(level).forEach((m) => m.remove());
    openMenus = openMenus.slice(0, level);
    const el = document.createElement('div');
    el.className = 'menu';
    el.setAttribute('role', 'menu');
    const live = items.filter((it) => it && !it.hidden);
    // drop leading, trailing and doubled separators
    const clean = live.filter((it, i) => !it.sep || (i > 0 && i < live.length - 1 && !live[i - 1].sep));
    el.innerHTML = clean.map((it, i) => it.sep ? '<div class="menu-sep" role="separator"></div>'
      : it.heading ? `<div class="menu-head">${BP.esc(it.heading)}</div>`
      : `<button type="button" class="menu-item ${it.danger ? 'danger' : ''} ${it.bold ? 'bold' : ''}" role="${it.radio ? 'menuitemradio' : it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}"
          data-i="${i}" ${it.disabled ? 'disabled' : ''} ${it.checked !== undefined ? `aria-checked="${!!it.checked}"` : ''} ${it.sub ? 'aria-haspopup="menu"' : ''}>
          <span class="mi-ico">${it.checked !== undefined ? (it.checked ? BP.msi(it.radio ? 'check' : 'check') : '') : it.icon ? BP.msi(it.icon) : ''}</span>
          <span class="mi-label">${BP.esc(it.label)}</span>
          ${it.kbd ? `<span class="mi-kbd">${BP.esc(it.kbd)}</span>` : ''}
          ${it.sub ? `<span class="mi-sub">${BP.msi('chevron_right')}</span>` : ''}</button>`).join('');
    document.body.appendChild(el);
    openMenus.push(el);
    // position: at {x, y} (context menu) or below an anchor element
    const w = el.offsetWidth, h = el.offsetHeight;
    let x, y;
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      if (level > 0) { x = r.right - 2; y = r.top - 5; if (x + w > innerWidth - 6) x = r.left - w + 2; }
      else { x = r.left; y = r.bottom + 4; if (y + h > innerHeight - 6) y = r.top - h - 4; }
    } else { x = at.x; y = at.y; if (y + h > innerHeight - 6) y = Math.max(6, at.y - h); }
    el.style.left = `${Math.max(6, Math.min(x, innerWidth - w - 6))}px`;
    el.style.top = `${Math.max(6, Math.min(y, innerHeight - h - 6))}px`;

    const btns = () => [...el.querySelectorAll('.menu-item:not(:disabled)')];
    const openSub = (b) => {
      const it = clean[+b.dataset.i];
      if (it?.sub) BP.menu(it.sub, null, { anchor: b, level: level + 1 });
    };
    el.addEventListener('pointerover', (e) => {
      const b = e.target.closest('.menu-item');
      if (!b) return;
      b.focus({ preventScroll: true });
      clearTimeout(el._t);
      el._t = setTimeout(() => {
        if (clean[+b.dataset.i]?.sub) openSub(b);
        else { openMenus.slice(level + 1).forEach((m) => m.remove()); openMenus = openMenus.slice(0, level + 1); }
      }, 160);
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.menu-item');
      if (!b || b.disabled) return;
      const it = clean[+b.dataset.i];
      if (it.sub) return openSub(b);
      BP.closeMenus();
      onClose?.();
      it.run?.();
    });
    el.addEventListener('keydown', (e) => {
      const list = btns(), i = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
      else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); }
      else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus(); }
      else if (e.key === 'ArrowRight' && document.activeElement?.getAttribute('aria-haspopup')) {
        e.preventDefault(); openSub(document.activeElement);
        openMenus[level + 1]?.querySelector('.menu-item:not(:disabled)')?.focus();
      } else if (e.key === 'ArrowLeft' && level > 0) {
        e.preventDefault(); el.remove(); openMenus = openMenus.slice(0, level); anchor?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (level > 0) { el.remove(); openMenus = openMenus.slice(0, level); anchor?.focus(); }
        else { BP.closeMenus(); onClose?.(); }
      } else if (e.key === 'Tab') { e.preventDefault(); }
    });
    (level === 0 ? btns()[0] : null)?.focus({ preventScroll: true });
    return el;
  };
  document.addEventListener('pointerdown', (e) => { if (openMenus.length && !e.target.closest('.menu')) BP.closeMenus(); }, true);
  window.addEventListener('blur', () => BP.closeMenus());
  window.addEventListener('resize', () => BP.closeMenus());

  // "Download selected": a normal form POST so the browser streams the (possibly huge) ZIP itself
  BP.zipDownload = (items, base = '') => {
    const form = document.createElement('form');
    form.method = 'post';
    // the ZIP's name sits in the URL so every browser's save dialog shows it, not "api"
    const t = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const stamp = `${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}`;
    form.action = `${base}zip/selected/IITKGP-selected-${stamp}.zip`;
    for (const [name, type] of [['files', 'file'], ['folders', 'folder']]) {
      const inp = document.createElement('input');
      inp.type = 'hidden';
      inp.name = name;
      inp.value = items.filter((i) => i.type === type).map((i) => i.id).join(',');
      form.appendChild(inp);
    }
    document.body.appendChild(form);
    form.submit();
    form.remove();
    BP.toast('Your ZIP download is starting…');
  };

  // monogram for a software title: "COMSOL Multiphysics" -> "CM", "MATLAB" -> "MA"
  BP.mark = (name) => {
    const words = String(name).replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
    let txt = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 2);
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return `<span class="mono-mark tone-${h % 6}">${BP.esc(txt.toUpperCase())}</span>`;
  };

  // clean direct link: dl/<id>/<name>, so wget/curl save it under the right name
  BP.dlPath = (f) => `dl/${f.id}/${encodeURIComponent(f.name)}`;

  // escape, then turn bare URLs into links (used for folder notes)
  BP.linkify = (text) => BP.esc(text).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

  // ---------- requests ----------
  BP.getJSON = async (url) => {
    const r = await fetch(url, { cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || r.statusText);
    return data;
  };

  // ---------- toast ----------
  let toastTimer;
  BP.toast = (msg) => {
    let el = document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2600);
  };

  BP.copy = async (text, msg = 'Link copied') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // clipboard API needs a secure origin; fall back for plain-HTTP LAN use
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    BP.toast(msg);
  };

  // ---------- modal ----------
  BP.modal = ({ title, body, foot = '', cls = '', bodyCls = '' }) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `
      <div class="modal-box ${cls}" role="dialog" aria-modal="true">
        <div class="modal-head"><h2>${BP.esc(title)}</h2>
          <button class="btn icon-btn" data-close aria-label="Close">${BP.icon('close')}</button></div>
        <div class="modal-body ${bodyCls}">${body}</div>
        ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
      </div>`;
    const close = () => {
      wrap.querySelectorAll('video, audio').forEach((m) => m.pause());
      wrap.remove();
      document.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const all = document.querySelectorAll('.modal');
      if (all[all.length - 1] === wrap) { e.preventDefault(); close(); }
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.closest('[data-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    wrap.close = close;
    return wrap;
  };

  // ---------- QR ----------
  BP.qrSvg = (text) => {
    const qr = window.qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  };

  BP.showQR = (title, url, note) => {
    const m = BP.modal({
      title,
      cls: 'small',
      body: `<div class="qr">
        <div class="code">${BP.qrSvg(url)}</div>
        <p>${BP.esc(note)}</p>
        <div class="url">${BP.esc(url)}</div>
      </div>`,
      foot: `<button class="btn" data-copy>${BP.icon('copy')} Copy link</button>
             <button class="btn primary" data-close>Done</button>`,
    });
    m.querySelector('[data-copy]').onclick = () => BP.copy(url);
  };

  // ---------- preview ----------
  // base: URL prefix of the public api (differs between / and /admin/)
  BP.preview = (file, base) => {
    const raw = `${base}api?a=raw&id=${file.id}`;
    const dl = base + BP.dlPath(file);
    let body = '';
    let bodyCls = 'media';
    switch (file.kind) {
      case 'image': body = `<img src="${raw}" alt="${BP.esc(file.name)}">`; break;
      case 'video': body = `<video src="${raw}" controls autoplay playsinline></video>`; break;
      case 'audio': body = `<audio src="${raw}" controls autoplay></audio>`; break;
      case 'pdf':   body = `<iframe src="${raw}" title="${BP.esc(file.name)}"></iframe>`; break;
      case 'text':  body = '<pre>Loading…</pre>'; bodyCls = ''; break;
      default: return;
    }
    const m = BP.modal({
      title: file.name,
      body,
      bodyCls,
      foot: `<span class="summary" style="margin-right:auto">${BP.size(file.size)}</span>
             <a class="btn" href="${raw}" target="_blank" rel="noopener">${BP.icon('external')} Open in new tab</a>
             <a class="btn primary" href="${dl}">${BP.icon('download')} Download</a>`,
    });
    if (file.kind === 'text') {
      const limit = 256 * 1024;
      fetch(raw, { headers: { Range: `bytes=0-${limit - 1}` } })
        .then((r) => r.text())
        .then((t) => {
          const more = file.size > limit ? '\n\n… preview truncated. Download the file to see all of it.' : '';
          m.querySelector('pre').textContent = t + more;
        })
        .catch(() => (m.querySelector('pre').textContent = 'Could not load preview.'));
    }
  };

  // ---------- file info sheet: checksum, direct link, wget, QR ----------
  // site: absolute base URL other machines use (http://10.x.x.x/BytePort/)
  BP.showInfo = (file, base, site) => {
    const url = site + BP.dlPath(file);
    const wget = `wget "${url}"`;
    const line = (value, label) => `<div class="copyline"><code>${BP.esc(value)}</code>
      <button class="btn icon-btn" data-copy="${BP.esc(value)}" title="Copy ${label}">${BP.icon('copy')}</button></div>`;
    const m = BP.modal({
      title: file.name,
      cls: 'medium',
      body: `<div class="info">
        <dl>
          <dt>Size</dt><dd>${BP.size(file.size)} <span class="summary">(${file.size.toLocaleString()} bytes)</span></dd>
          <dt>Added</dt><dd>${BP.esc(BP.dateTime(file.created_at))}</dd>
          ${file.path !== undefined ? `<dt>Folder</dt><dd>${BP.esc(file.path || 'Home')}</dd>` : ''}
          <dt>Downloads</dt><dd>${file.downloads.toLocaleString()}</dd>
          ${file.description ? `<dt>Notes</dt><dd>${BP.linkify(file.description)}</dd>` : ''}
          <dt>SHA-256</dt><dd>${file.sha256 ? line(file.sha256, 'checksum') : '<span class="summary">Not available</span>'}</dd>
          <dt>Direct link</dt><dd>${line(url, 'link')}</dd>
          <dt>Linux</dt><dd>${line(wget, 'command')}</dd>
        </dl>
        <div class="qrside"><div class="code">${BP.qrSvg(url)}</div>Scan to download<br>on a phone</div>
      </div>`,
      foot: `<button class="btn" data-close>Close</button>
             <a class="btn primary" href="${base + BP.dlPath(file)}">${BP.icon('download')} Download</a>`,
    });
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-copy]');
      if (b) BP.copy(b.dataset.copy, 'Copied');
    });
  };

  // ---------- first-load screen ----------
  BP.bootDone = () => {
    const b = document.getElementById('boot');
    if (!b || b.classList.contains('out')) return;
    b.classList.add('out');
    setTimeout(() => b.remove(), 300);
  };
  setTimeout(BP.bootDone, 20000);   // never leave it up if something goes wrong

  // ---------- theme: auto (by time of day) / light / dark ----------
  const THEME_KEY = 'swrepo-theme';
  const isNight = () => { const h = new Date().getHours(); return h < 6 || h >= 18; };
  BP.themeMode = () => { try { return localStorage.getItem(THEME_KEY) || 'auto'; } catch { return 'auto'; } };
  BP.applyTheme = (mode = BP.themeMode()) => {
    const dark = mode === 'dark' || (mode === 'auto' && isNight());
    const el = document.documentElement;
    el.setAttribute('data-theme', dark ? 'dark' : 'light');
    el.setAttribute('data-theme-mode', mode);
    el.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelectorAll('[data-theme-set]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.themeSet === mode)));
    const t = BP.THEMES[mode] || BP.THEMES.auto;
    document.querySelectorAll('[data-theme-btn]').forEach((b) => {
      b.querySelector('.msi')?.replaceWith(Object.assign(document.createElement('span'), { innerHTML: BP.msi(t.icon) }).firstElementChild);
      b.title = `Theme: ${t.label}`;
      const l = b.querySelector('.lbl'); if (l) l.textContent = t.short;
    });
  };
  BP.THEMES = {
    auto:  { icon: 'brightness_auto', short: 'Auto',  label: 'Automatic (light by day, dark after 6 pm)' },
    light: { icon: 'light_mode',      short: 'Light', label: 'Light' },
    dark:  { icon: 'dark_mode',       short: 'Dark',  label: 'Dark' },
  };
  BP.setTheme = (mode) => {
    try { localStorage.setItem(THEME_KEY, mode); } catch {}
    BP.applyTheme(mode);
    BP.toast(mode === 'auto' ? 'Theme: automatic (light by day, dark after 6 pm)' : `Theme: ${mode}`);
  };
  /** Auto / Light / Dark menu under a button. */
  BP.themeMenu = (anchor) => {
    const cur = BP.themeMode();
    BP.menu(Object.entries(BP.THEMES).map(([m, t]) => ({ label: t.label, radio: true, checked: m === cur, run: () => BP.setTheme(m) })), null, { anchor });
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-set]');
    if (b) return BP.setTheme(b.dataset.themeSet);
    const m = e.target.closest('[data-theme-btn]');
    if (m) BP.themeMenu(m);
  });
  BP.applyTheme();
  setInterval(() => { if (BP.themeMode() === 'auto') BP.applyTheme('auto'); }, 60 * 1000);

  // ---------- sorting ----------
  BP.sortRows = (rows, key, dir) => {
    const mul = dir === 'desc' ? -1 : 1;
    return rows.slice().sort((a, b) => {
      let x = a[key], y = b[key];
      if (key === 'name') return mul * String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
      return mul * ((x || 0) - (y || 0));
    });
  };
})();
