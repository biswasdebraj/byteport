/* BytePort: admin panel (Explorer host + uploads + dialogs) */
(function () {
  'use strict';
  const { icon, esc, size, msi } = BP;
  const CFG = window.BP_CONFIG;
  const PUBLIC = '../';
  const $ = (id) => document.getElementById(id);
  const plural = (n, w) => `${Number(n).toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  let shareUrl = CFG.url;
  let xp = null;

  // ---------- API ----------
  async function api(action, params = {}) {
    const r = await fetch(`api.php?a=${action}`, {
      method: 'POST',
      headers: { 'X-CSRF': CFG.csrf },
      body: new URLSearchParams(params),
    });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { location.reload(); throw new Error('Logged out'); }
    if (!r.ok) throw Object.assign(new Error(d.error || r.statusText), { status: r.status, data: d });
    return d;
  }

  // ---------- masthead buttons ----------
  const head = [
    ['public-link', 'external', 'Public site', 'Open the public site'],
    ['btn-categories', 'folder', 'Categories', 'Manage categories (names and icons)'],
    ['btn-settings', 'gear', 'Site settings', 'Site settings'],
    ['btn-password', 'key', 'Password', 'Change password'],
    ['btn-logout', 'logout', 'Log out', 'Log out'],
  ];
  head.forEach(([id, ic, label, title]) => { $(id).innerHTML = `${icon(ic)} <span class="hide-sm">${label}</span>`; $(id).title = title; });
  $('up-close').innerHTML = icon('close');

  // ---------- dialogs ----------
  function formDialog({ title, fields, submit, onSubmit, danger = false, cls = 'small' }) {
    const m = BP.modal({
      title, cls,
      body: `<form id="dlg-form-${++formDialog.n}" class="dlg-form">${fields}<p class="error-text" data-err></p></form>`,
      foot: `<button class="btn" data-close>Cancel</button>
             <button class="btn ${danger ? 'danger' : 'primary'}" form="dlg-form-${formDialog.n}" type="submit">${submit}</button>`,
    });
    const form = m.querySelector('form');
    const first = form.querySelector('input:not([type=hidden]), textarea');
    if (first) { first.focus(); if (first.select) first.select(); }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = m.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        await onSubmit(form);
        m.close();
      } catch (err) {
        form.querySelector('[data-err]').textContent = err.message;
      } finally { btn.disabled = false; }
    });
    return m;
  }
  formDialog.n = 0;

  // =====================================================================
  // Categories: create / edit (name + Material icon) / delete
  // =====================================================================
  const iconLabel = (n) => n.replace(/_/g, ' ');
  // extra search words for the icon picker (icon names are searched by word prefix too)
  const ICON_WORDS = {
    functions: 'math maths statistics sigma', calculate: 'math calculator', analytics: 'statistics chart',
    scatter_plot: 'statistics data', query_stats: 'statistics', monitoring: 'chart graph',
    architecture: 'cad drafting', draw: 'cad design pen', precision_manufacturing: 'robot cad mechanical',
    engineering: 'mechanical civil', electric_bolt: 'electrical power', developer_board: 'electronics hardware',
    memory: 'chip cpu hardware', terminal: 'linux shell command console', desktop_windows: 'windows os pc',
    laptop: 'os pc', deployed_code: 'package installer', code: 'programming developer ide',
    data_object: 'json programming', database: 'sql', science: 'chemistry lab', experiment: 'chemistry lab',
    biotech: 'biology microscope', genetics: 'biology dna bioinformatics', eco: 'environment agriculture',
    medical_services: 'health medicine', psychology: 'brain ai neural', public: 'geography globe earth',
    map: 'gis geography', satellite_alt: 'space remote sensing', view_in_ar: '3d model cube', movie: 'video film',
    videocam: 'video camera', photo_camera: 'photo picture', image: 'photo picture graphics', mic: 'audio sound',
    music_note: 'audio sound', palette: 'colour color art graphics', brush: 'paint art', description: 'document office word',
    edit_document: 'document office', table_chart: 'spreadsheet excel office', menu_book: 'ebook reference manual documents',
    school: 'education learning course', translate: 'language', security: 'antivirus protection', shield: 'antivirus protection',
    lock: 'password encryption', vpn_lock: 'vpn', lan: 'network', router: 'network wifi', hub: 'network', dns: 'server',
    cloud: 'server online', build: 'tools utility', settings: 'config tools', tune: 'config', usb: 'driver device',
    sports_esports: 'games', work: 'office business', inventory_2: 'archive box', gavel: 'law legal', apps: 'other misc',
    picture_as_pdf: 'pdf document', article: 'document text notes', library_books: 'books library documents',
    auto_stories: 'book reading ebook', slideshow: 'presentation slides lecture', assignment: 'assignment form document',
    quiz: 'exam question paper', newspaper: 'news circular notice', policy: 'rules policy guidelines', event: 'calendar schedule',
    groups: 'people students staff', video_library: 'video lectures recordings', photo_library: 'photos pictures gallery',
    folder_zip: 'zip archive', help: 'help faq support', campaign: 'announcement notice',
  };
  const iconMatches = (n, q) => !q || n.startsWith(q)
    || `${n} ${ICON_WORDS[n] || ''}`.split(/[\s_]+/).some((w) => w.startsWith(q));

  // an embedded Material Symbols picker: search box + grid; returns { get value() }
  function iconGrid(host, current, onChange) {
    let value = current;
    host.innerHTML = `
      <label class="icon-pop-search">${icon('search')}<input type="search" placeholder="Search icons, e.g. pdf, math, network" aria-label="Search icons" autocomplete="off"></label>
      <div class="icon-grid" role="listbox" aria-label="Icons">${CFG.icons.map((n) => `
        <button type="button" role="option" class="icon-opt ${n === current ? 'on' : ''}" data-icon="${n}"
          title="${iconLabel(n)}" aria-label="${iconLabel(n)}" aria-selected="${n === current}">${msi(n)}</button>`).join('')}</div>
      <p class="icon-pop-empty" hidden>No matching icons</p>`;
    const search = host.querySelector('input'), grid = host.querySelector('.icon-grid');
    const pick = (n) => {
      value = n;
      grid.querySelectorAll('.icon-opt').forEach((b) => { const on = b.dataset.icon === n; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
      onChange?.(n);
    };
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      let shown = 0;
      grid.querySelectorAll('.icon-opt').forEach((b) => {
        const hit = iconMatches(b.dataset.icon, q.replace(/\s+/g, '_')) || q.split(/\s+/).every((w) => iconMatches(b.dataset.icon, w));
        b.hidden = !hit; shown += hit;
      });
      host.querySelector('.icon-pop-empty').hidden = shown > 0;
    });
    search.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); grid.querySelector('.icon-opt:not([hidden])')?.click(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); grid.querySelector('.icon-opt:not([hidden])')?.focus(); }
    });
    grid.addEventListener('keydown', (e) => {
      const opts = [...grid.querySelectorAll('.icon-opt:not([hidden])')];
      const i = opts.indexOf(document.activeElement);
      if (i < 0) return;
      const cols = Math.round(grid.clientWidth / opts[0].offsetWidth) || 8;
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(document.activeElement.dataset.icon); return; }
      if (step === undefined) return;
      e.preventDefault();
      if (e.key === 'ArrowUp' && i - cols < 0) return search.focus();
      opts[Math.max(0, Math.min(opts.length - 1, i + step))].focus();
    });
    grid.addEventListener('click', (e) => { const b = e.target.closest('.icon-opt'); if (b) pick(b.dataset.icon); });
    requestAnimationFrame(() => grid.querySelector('.icon-opt.on')?.scrollIntoView({ block: 'center' }));
    return { get value() { return value; } };
  }

  // New / edit category: name + icon, with a live preview of how it will look
  function categoryDialog(cat, onSaved) {
    const isNew = !cat;
    let iconName = cat?.icon || CFG.defaultIcon;
    const m = formDialog({
      title: isNew ? 'New category' : `Edit category`,
      cls: 'medium',
      fields: `
        <div class="cat-edit">
          <div class="cat-edit-main">
            <div class="field"><label for="c-name">Name</label>
              <input id="c-name" required maxlength="80" placeholder="e.g. Lecture notes, Bioinformatics" value="${esc(cat?.name || '')}"></div>
            <div class="field"><label>Icon <span class="cat-edit-picked"></span></label><div class="cat-icon-grid"></div></div>
          </div>
          <div class="cat-edit-preview" aria-label="Preview">
            <div class="cep-label">Preview</div>
            <div class="cep-tile"><span class="cep-ico">${msi(iconName)}</span></div>
            <div class="cep-row"><span class="xt-cat">${msi(iconName)}</span><span class="cep-name"></span></div>
            <div class="cep-folder"><span class="xi-folder">${BP.folderSvg()}<span class="xi-badge">${msi(iconName)}</span></span><span class="cep-name"></span></div>
            ${!isNew ? `<p class="cep-note">${plural(cat.titles || 0, 'folder')} in this category</p>` : ''}
          </div>
        </div>`,
      submit: isNew ? 'Create category' : 'Save changes',
      onSubmit: async (f) => {
        const name = f.querySelector('#c-name').value;
        const r = await api('category_save', { id: cat?.id || 0, name, icon: grid.value });
        BP.toast(isNew ? `Category “${name.trim()}” created` : 'Category updated');
        await refreshCategories();
        onSaved?.(r.id);
      },
    });
    const sync = () => {
      const name = m.querySelector('#c-name').value.trim() || 'Category name';
      m.querySelectorAll('.cep-name').forEach((e) => (e.textContent = name));
      m.querySelectorAll('.cat-edit-preview .msi').forEach((e) => (e.textContent = iconName));
      m.querySelector('.cat-edit-picked').textContent = `· ${iconLabel(iconName)}`;
    };
    const grid = iconGrid(m.querySelector('.cat-icon-grid'), iconName, (n) => { iconName = n; sync(); });
    m.querySelector('#c-name').addEventListener('input', sync);
    sync();
    return m;
  }

  function deleteCategory(cat, after) {
    formDialog({
      title: 'Delete category',
      fields: `<p style="margin:0 0 6px">Delete the category <b>${esc(cat.name)}</b>?
        ${cat.titles ? `Its ${plural(cat.titles, 'folder')} will stay, but become uncategorised.` : 'No folders use it.'}</p>`,
      submit: 'Delete', danger: true,
      onSubmit: async () => {
        await api('category_delete', { id: cat.id });
        BP.toast('Category deleted');
        await refreshCategories();
        if (xp.route?.kind === 'category' && xp.route.id === cat.id) xp.go({ kind: 'folder', id: 0 });
        after?.();
      },
    });
  }

  async function refreshCategories() {
    const { categories } = await api('categories');
    xp.setCategories(categories);
    xp.reload();
    return categories;
  }

  // Categories manager (masthead button)
  $('btn-categories').onclick = () => {
    const m = BP.modal({
      title: 'Categories',
      cls: 'medium',
      body: `<div class="cat-mgr-top"><p class="summary">Categories group the top-level folders on the home page and in the navigation pane.
          Deleting one keeps its folders; they just become uncategorised.</p>
          <button class="btn primary" data-cat-new>${icon('plus')} New category</button></div>
        <ul class="cat-list" id="cat-list"></ul>`,
      foot: `<button class="btn" data-close>Done</button>`,
    });
    const draw = async () => {
      const { categories } = await api('categories');
      m.querySelector('#cat-list').innerHTML = categories.length ? categories.map((c) => `
        <li data-id="${c.id}">
          <span class="cat-li-ico">${msi(c.icon)}</span>
          <span class="cat-li-name">${esc(c.name)}<small>${plural(c.titles, 'folder')} · icon: ${iconLabel(c.icon)}</small></span>
          <button class="btn" data-cat-edit title="Edit name and icon">${msi('edit')} Edit</button>
          <button class="btn icon-btn" data-cat-del title="Delete category" aria-label="Delete ${esc(c.name)}">${icon('trash')}</button>
        </li>`).join('') : '<li class="summary">No categories yet.</li>';
      m._cats = categories;
    };
    m.addEventListener('click', (e) => {
      if (e.target.closest('[data-cat-new]')) return categoryDialog(null, draw);
      const li = e.target.closest('li[data-id]');
      if (!li) return;
      const c = m._cats.find((x) => x.id === +li.dataset.id);
      if (e.target.closest('[data-cat-edit]')) categoryDialog(c, draw);
      else if (e.target.closest('[data-cat-del]')) deleteCategory(c, draw);
    });
    m.querySelector('#cat-list').addEventListener('dblclick', (e) => {
      const li = e.target.closest('li[data-id]');
      if (li) categoryDialog(m._cats.find((x) => x.id === +li.dataset.id), draw);
    });
    draw();
  };

  // category picker used in folder dialogs (top-level folders only)
  function categoryField(current) {
    const cats = xp.categories;
    const cur = cats.find((c) => c.id === current);
    return `<div class="field cat-field"><label for="f-cat">Category</label>
      <div class="cat-select">
        <span class="cat-ico">${msi(cur ? cur.icon : (current === -1 ? 'category' : 'block'))}</span>
        <select id="f-cat">${current === -1 ? '<option value="" selected disabled>Choose a category…</option>' : ''}<option value="0" data-icon="block">No category</option>
          ${cats.map((c) => `<option value="${c.id}" data-icon="${esc(c.icon)}" ${c.id === current ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <button type="button" class="btn" data-cat-new title="Create a new category">${icon('plus')} New</button>
        <button type="button" class="btn icon-btn" data-cat-edit title="Edit the selected category" ${cur ? '' : 'disabled'}>${msi('edit')}</button>
      </div>
      <div class="help">Groups this folder on the home page and in the navigation pane.</div></div>`;
  }
  function wireCategoryField(m) {
    const f = m.querySelector('.cat-field');
    if (!f) return;
    const sel = f.querySelector('select'), ico = f.querySelector('.cat-select .msi'), edit = f.querySelector('[data-cat-edit]');
    const sync = () => {
      ico.textContent = sel.selectedOptions[0]?.dataset.icon || 'category';
      edit.disabled = !(+sel.value > 0);
    };
    const rebuild = (selectId) => {
      const keep = selectId ?? sel.value;
      sel.querySelectorAll('option[value]:not([value="0"]):not([value=""])').forEach((o) => o.remove());
      xp.categories.forEach((c) => { const o = new Option(c.name, c.id); o.dataset.icon = c.icon; sel.add(o); });
      sel.value = String(keep);
      sync();
    };
    sel.addEventListener('change', sync);
    f.querySelector('[data-cat-new]').onclick = () => categoryDialog(null, (id) => rebuild(id));
    edit.onclick = () => { const c = xp.categories.find((x) => x.id === +sel.value); if (c) categoryDialog(c, () => rebuild()); };
    sync();
  }

  // =====================================================================
  // Item dialogs
  // =====================================================================
  function newFolderDialog() {
    const parent = xp.folderId();
    if (parent === null) return BP.toast('Open a folder first.');
    const atRoot = parent === 0;
    const m = formDialog({
      title: 'New folder',
      fields: `<div class="field"><label for="f-name">Folder name</label>
          <input id="f-name" required maxlength="200" placeholder="${atRoot ? 'e.g. MATLAB, Lecture notes, Forms' : 'New folder'}"></div>
        ${atRoot ? categoryField(0) : ''}`,
      submit: 'Create',
      onSubmit: async (f) => {
        const r = await api('mkdir', { parent, name: f.querySelector('#f-name').value, category: f.querySelector('#f-cat')?.value || 0 });
        await xp.refresh();
        xp.selectKeys([`folder:${r.id}`]);
        loadStats();
      },
    });
    wireCategoryField(m);
  }

  function folderDialog(it) {
    const d = it.d;
    const top = d.parent_id === 0;
    const m = formDialog({
      title: 'Folder properties',
      cls: 'medium',
      fields: `<div class="field"><label for="f-name">Folder name</label><input id="f-name" required maxlength="200" value="${esc(d.name)}"></div>
        ${top ? categoryField(d.category_id) : ''}
        <div class="field"><label for="f-notes">Notes shown to visitors</label>
          <div class="help">Install steps, licence server address, supported versions, contact. Links become clickable.</div>
          <textarea id="f-notes" rows="8" maxlength="5000">${esc(d.description)}</textarea></div>`,
      submit: 'Save',
      onSubmit: async (f) => {
        const newName = f.querySelector('#f-name').value;
        if (newName !== d.name) await api('rename', { type: 'folder', id: d.id, name: newName });
        await api('describe', { type: 'folder', id: d.id, description: f.querySelector('#f-notes').value });
        const cat = f.querySelector('#f-cat');
        if (cat) await api('set_category', { category: cat.value, folders: String(d.id) });
        await xp.refresh();
      },
    });
    wireCategoryField(m);
  }

  function fileDialog(it) {
    const d = it.d;
    formDialog({
      title: 'File properties',
      fields: `<div class="field"><label for="f-name">Name</label><input id="f-name" required maxlength="200" value="${esc(d.name)}"></div>
        <div class="field"><label for="f-desc">Description (shown to visitors)</label><textarea id="f-desc" rows="4" maxlength="2000">${esc(d.description)}</textarea></div>`,
      submit: 'Save',
      onSubmit: async (f) => {
        const name = f.querySelector('#f-name').value;
        if (name !== d.name) await api('rename', { type: 'file', id: d.id, name });
        await api('describe', { id: d.id, description: f.querySelector('#f-desc').value });
        await xp.refresh();
      },
    });
  }

  function currentFolderDialog() {
    const d = xp.data?.folder;
    if (!d || d.id === 0) return;
    folderDialog({ type: 'folder', id: d.id, d: { ...d, parent_id: d.parent_id } });
  }

  function setCategoryDialog(items) {
    const m = formDialog({
      title: `Set category for ${plural(items.length, 'folder')}`,
      fields: categoryField(items.length === 1 ? items[0].d.category_id : -1),
      submit: 'Apply',
      onSubmit: async (f) => {
        const v = f.querySelector('#f-cat').value;
        if (v === '') throw new Error('Choose a category first.');
        await api('set_category', { category: v, folders: items.map((r) => r.id).join(',') });
        BP.toast('Category updated');
        await xp.refresh();
      },
    });
    wireCategoryField(m);
  }

  function deleteDialog(items) {
    const folders = items.filter((r) => r.type === 'folder').length;
    const what = items.length === 1 ? `“${esc(items[0].name)}”` : plural(items.length, 'item');
    formDialog({
      title: 'Delete',
      fields: `<p style="margin:0 0 6px">Permanently delete ${what}? ${folders ? 'Folders are deleted with everything inside them. ' : ''}This can't be undone.</p>`,
      submit: 'Delete', danger: true,
      onSubmit: async () => {
        const r = await api('delete', { items: JSON.stringify(items.map((i) => ({ type: i.type, id: i.id }))) });
        BP.toast(`Deleted ${plural(r.removed, 'file')}`);
        xp.clearSelection();
        await xp.refresh();
        loadStats();
      },
    });
  }

  async function moveItems(refs, target) {
    try {
      await api('move', { target, items: JSON.stringify(refs) });
      const name = target === 0 ? 'Home' : (xp.tree.find((f) => f.id === target)?.name || 'folder');
      BP.toast(`Moved ${plural(refs.length, 'item')} to ${name}`);
      xp.clearSelection();
      await xp.refresh();
    } catch (e) { BP.toast(e.message); }
  }

  function moveDialog(items) {
    const refs = items.map((i) => ({ type: i.type, id: i.id }));
    const children = {};
    xp.tree.forEach((f) => (children[f.parent_id] ||= []).push(f));
    const blocked = new Set(refs.filter((r) => r.type === 'folder').map((r) => r.id));
    let rows = `<button type="button" data-target="0">${msi('home')} Home</button>`;
    const walk = (pid, depth, off) => (children[pid] || []).forEach((f) => {
      const dis = off || blocked.has(f.id);
      rows += `<button type="button" data-target="${f.id}" style="padding-left:${12 + depth * 18}px" ${dis ? 'disabled' : ''}>${BP.folderSvg()} ${esc(f.name)}</button>`;
      walk(f.id, depth + 1, dis);
    });
    walk(0, 1, false);
    let target = null;
    const m = formDialog({
      title: `Move ${plural(items.length, 'item')} to…`,
      fields: `<p class="summary" style="margin:0 0 8px">Tip: you can also drag items onto a folder, the navigation pane or the address bar.</p><div class="folder-select">${rows}</div>`,
      submit: 'Move here',
      onSubmit: async () => {
        if (target === null) throw new Error('Pick a folder.');
        await moveItems(refs, target);
      },
    });
    m.querySelector('.folder-select').addEventListener('click', (e) => {
      const b = e.target.closest('[data-target]');
      if (!b || b.disabled) return;
      m.querySelectorAll('.folder-select .on').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      target = +b.dataset.target;
    });
  }

  // ---------- site settings / password / logout ----------
  // logo: uploaded straight away (multipart), independent of the Save button
  async function logoRequest(action, body) {
    const r = await fetch(`api.php?a=${action}`, { method: 'POST', headers: { 'X-CSRF': CFG.csrf }, body });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || r.statusText);
    return d;
  }
  function wireLogoField(m, logo) {
    const box = m.querySelector('.logo-field');
    const paint = () => {
      box.querySelector('.logo-prev').innerHTML = logo.url
        ? `<img src="${esc(logo.url)}" alt="Current logo">` : `<span class="logo-none">${msi('image')}No logo</span>`;
      box.querySelector('.logo-dark').classList.toggle('badge', logo.custom && logo.badge);
      box.querySelector('.logo-dark').innerHTML = logo.url ? `<img src="${esc(logo.url)}" alt="">` : '';
      box.querySelector('[data-logo-remove]').hidden = !logo.custom;
      box.querySelector('.logo-badge').hidden = !logo.custom;
      box.querySelector('#s-badge').checked = logo.badge;
      box.querySelector('.logo-src').textContent = logo.custom ? 'Uploaded logo' : logo.url ? 'Built-in logo (assets/img)' : 'No logo set';
    };
    const input = box.querySelector('input[type=file]');
    box.querySelector('[data-logo-pick]').onclick = () => input.click();
    const err = (t) => { box.querySelector('.logo-err').textContent = t || ''; };
    input.onchange = async () => {
      const f = input.files[0]; input.value = '';
      if (!f) return;
      err();
      if (f.size > 2 * 1024 * 1024) return err('The logo must be 2 MB or smaller.');
      const fd = new FormData(); fd.append('logo', f);
      try {
        const d = await logoRequest('logo_upload', fd);
        Object.assign(logo, { url: d.url, custom: true }); paint(); m.logoChanged = true;
        BP.toast('Logo updated');
      } catch (e) { err(e.message); }
    };
    box.querySelector('[data-logo-remove]').onclick = async () => {
      err();
      try {
        const d = await logoRequest('logo_remove', new URLSearchParams());
        Object.assign(logo, { url: d.url, custom: false }); paint(); m.logoChanged = true;
        BP.toast('Logo removed');
      } catch (e) { err(e.message); }
    };
    box.querySelector('#s-badge').onchange = async (e) => {
      logo.badge = e.target.checked; paint(); m.logoChanged = true;
      try { await api('logo_badge', { on: logo.badge ? '1' : '0' }); } catch (x) { err(x.message); }
    };
    paint();
  }

  // footer links editor: rows of label + address + "new tab", reorderable
  function wireLinksField(m, links, defaults) {
    const box = m.querySelector('.links-field'), list = box.querySelector('.link-list');
    const MAX = 10;
    const row = (l = { label: '', url: 'https://', newtab: true }) => `
      <li class="link-row">
        <input class="l-label" maxlength="60" placeholder="Label, e.g. IIT Kharagpur" value="${esc(l.label)}" aria-label="Link label">
        <input class="l-url" maxlength="500" placeholder="https://…" value="${esc(l.url)}" aria-label="Link address" spellcheck="false">
        <label class="l-tab" title="Open in a new tab"><input type="checkbox" class="l-newtab" ${l.newtab ? 'checked' : ''}>New tab</label>
        <span class="l-move">
          <button type="button" class="xb icon-only" data-l="up" title="Move up" aria-label="Move up">${msi('arrow_upward')}<span class="lbl">Up</span></button>
          <button type="button" class="xb icon-only" data-l="down" title="Move down" aria-label="Move down">${msi('arrow_downward')}<span class="lbl">Down</span></button>
          <button type="button" class="xb icon-only danger" data-l="del" title="Remove link" aria-label="Remove link">${msi('delete')}<span class="lbl">Remove</span></button>
        </span>
      </li>`;
    const sync = () => {
      const n = list.children.length;
      box.querySelector('[data-l-add]').disabled = n >= MAX;
      box.querySelector('.links-empty').hidden = n > 0;
      [...list.children].forEach((li, i) => {
        li.querySelector('[data-l="up"]').disabled = i === 0;
        li.querySelector('[data-l="down"]').disabled = i === n - 1;
      });
    };
    const fill = (arr) => { list.innerHTML = arr.map(row).join(''); sync(); };
    box.querySelector('[data-l-add]').onclick = () => {
      list.insertAdjacentHTML('beforeend', row()); sync();
      list.lastElementChild.querySelector('.l-label').focus();
    };
    box.querySelector('[data-l-reset]').onclick = () => fill(defaults);
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-l]'); if (!b) return;
      const li = b.closest('li');
      if (b.dataset.l === 'del') li.remove();
      else if (b.dataset.l === 'up' && li.previousElementSibling) li.previousElementSibling.before(li);
      else if (b.dataset.l === 'down' && li.nextElementSibling) li.nextElementSibling.after(li);
      sync();
      if (b.isConnected && !b.disabled) b.focus();
    });
    fill(links);
    // read + validate: returns the list, or throws with a message pointing at the bad row
    return () => [...list.children].map((li, i) => {
      const label = li.querySelector('.l-label').value.trim(), url = li.querySelector('.l-url').value.trim();
      if (!label && (!url || url === 'https://')) return null;          // blank row: ignore
      if (!label) { li.querySelector('.l-label').focus(); throw new Error(`Footer link ${i + 1}: enter a label.`); }
      if (!/^(https?:\/\/[^\s<>"]+\.[^\s<>"]+|mailto:[^\s<>"]+@[^\s<>"]+)$/i.test(url)) {
        li.querySelector('.l-url').focus();
        throw new Error(`Footer link “${label}”: enter a full address starting with https:// (or mailto:).`);
      }
      return { label, url, newtab: li.querySelector('.l-newtab').checked };
    }).filter(Boolean);
  }

  $('btn-settings').onclick = async () => {
    const { site, logo, links, default_links: defaultLinks } = await api('stats');
    let readLinks = () => links;
    const m = formDialog({
      title: 'Site settings',
      cls: 'medium',
      fields: `
        <div class="field logo-field"><label>Logo</label>
          <div class="help">Used as the browser-tab icon, in the details pane at Home, in the footer and on the admin header. PNG, JPG, WebP, GIF or SVG, up to 2 MB; a square image works best.</div>
          <div class="logo-row">
            <div class="logo-prev"></div>
            <div class="logo-dark" title="How it looks on the admin header"></div>
            <div class="logo-actions">
              <div class="logo-src"></div>
              <div class="logo-btns">
                <button type="button" class="btn" data-logo-pick>${msi('upload')}Upload logo…</button>
                <button type="button" class="btn ghost" data-logo-remove>${msi('delete')}Remove</button>
              </div>
              <label class="logo-badge check"><input type="checkbox" id="s-badge"> White badge behind the logo on the dark header</label>
            </div>
          </div>
          <input type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.svg,image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden>
          <p class="error-text logo-err"></p>
        </div>
        <div class="field"><label for="s-title">Repository name</label><input id="s-title" required maxlength="120" value="${esc(site.title)}"></div>
        <div class="field"><label for="s-org">Organisation line</label><input id="s-org" maxlength="160" value="${esc(site.org)}"></div>
        <div class="field"><label for="s-notice">Notice banner</label><div class="help">Shown under the header on every page. Leave empty to hide it.</div>
          <textarea id="s-notice" rows="3" maxlength="1000">${esc(site.notice)}</textarea></div>
        <div class="field"><label for="s-contact">Footer contact</label><div class="help">For example: "Questions? Contact the repository administrator at ext. 1234"</div>
          <input id="s-contact" maxlength="300" value="${esc(site.contact)}"></div>
        <div class="field"><label for="s-copy">Copyright holder (footer)</label>
          <input id="s-copy" maxlength="200" value="${esc(site.copyright)}"></div>
        <div class="field links-field"><label>Footer links</label>
          <div class="help">Shown at the right of the footer, in this order. Up to 10. GitHub addresses get the GitHub icon.</div>
          <ul class="link-list"></ul>
          <p class="links-empty help" hidden>No links. The footer shows only the name and copyright.</p>
          <div class="link-btns">
            <button type="button" class="btn" data-l-add>${msi('add')}Add link</button>
            <button type="button" class="btn ghost" data-l-reset>${msi('refresh')}Restore defaults</button>
          </div>
        </div>`,
      submit: 'Save settings',
      onSubmit: async (f) => {
        const v = (id) => f.querySelector(id).value;
        const footerLinks = readLinks();
        await api('settings', { title: v('#s-title'), org: v('#s-org'), notice: v('#s-notice'), contact: v('#s-contact'), copyright: v('#s-copy'), links: JSON.stringify(footerLinks) });
        location.reload();
      },
    });
    wireLogoField(m, logo);
    readLinks = wireLinksField(m, links, defaultLinks);
    // a new logo takes effect everywhere after a reload, even if the dialog is just closed
    new MutationObserver((_, obs) => { if (!m.isConnected) { obs.disconnect(); if (m.logoChanged) location.reload(); } })
      .observe(document.body, { childList: true, subtree: true });
  };

  $('btn-password').onclick = () => formDialog({
    title: 'Change password',
    fields: `<div class="field"><label for="p0">Current password</label><input id="p0" type="password" required autocomplete="current-password"></div>
             <div class="field"><label for="p1">New password</label><input id="p1" type="password" minlength="6" required autocomplete="new-password"></div>
             <div class="field"><label for="p2">Repeat new password</label><input id="p2" type="password" minlength="6" required autocomplete="new-password"></div>`,
    submit: 'Change password',
    onSubmit: async (f) => {
      const v = (id) => f.querySelector(id).value;
      if (v('#p1') !== v('#p2')) throw new Error('The new passwords do not match.');
      await api('password', { current: v('#p0'), password: v('#p1') });
      BP.toast('Password changed');
    },
  });

  $('btn-logout').onclick = async () => { await api('logout'); location.reload(); };

  // ---------- stats (navigation-pane footer, like a drive in Explorer) ----------
  async function loadStats() {
    let s;
    try { s = await api('stats'); } catch { return; }
    shareUrl = s.url;
    const usedPct = s.disk_total ? Math.round(((s.disk_total - s.disk_free) / s.disk_total) * 100) : 0;
    xp.setSideFoot(`
      <div class="drive">
        <div class="drive-top">${msi('hard_drive')}<b>Storage</b><span>${usedPct}% used</span></div>
        <div class="drive-bar ${usedPct > 90 ? 'warn' : ''}" title="Disk ${usedPct}% used"><span style="width:${usedPct}%"></span></div>
        <div class="drive-meta">${size(s.disk_free)} free${s.disk_total ? ` of ${size(s.disk_total)}` : ''}</div>
        <div class="drive-meta">${plural(s.files, 'file')} · ${size(s.bytes)} shared · ${plural(s.downloads, 'download')}</div>
        <div class="drive-url"><code title="${esc(s.url)}">${esc(s.url)}</code>
          <button type="button" class="xb icon-only" data-copy-url title="Copy network address">${msi('content_copy')}<span class="lbl">Copy</span></button>
          <button type="button" class="xb icon-only" data-qr-url title="QR code">${msi('qr_code_2')}<span class="lbl">QR</span></button></div>
      </div>`);
    xp.setInfobar('sha', s.missing_sha ? `<div class="xp-bar">${msi('warning')}<span id="sha-msg">${plural(s.missing_sha, 'file')} ${s.missing_sha === 1 ? 'has' : 'have'} no SHA-256 checksum yet (uploaded before checksums were added).</span><button type="button" class="btn" data-sha-fill>Compute now</button></div>` : '');
  }
  async function fillChecksums(btn) {
    btn.disabled = true;
    const msg = $('sha-msg');
    try {
      for (;;) {
        msg.textContent = 'Computing checksums… large files take a while.';
        const r = await api('checksum_next');
        if (!r.remaining) break;
        msg.textContent = `${r.remaining} remaining…`;
      }
      BP.toast('All checksums computed');
    } catch (e) { BP.toast(e.message); }
    loadStats();
    xp.reload();
  }
  document.addEventListener('click', (e) => {
    const sha = e.target.closest('[data-sha-fill]');
    if (sha) return fillChecksums(sha);
    if (e.target.closest('[data-copy-url]')) BP.copy(shareUrl);
    if (e.target.closest('[data-qr-url]')) BP.showQR('Repository on your network', shareUrl, 'Anyone on the same network can scan this to open the download page.');
  });

  // =====================================================================
  // Explorer
  // =====================================================================
  const one = (items) => items.length === 1 ? items[0] : null;
  const oneFile = (items) => one(items)?.type === 'file' ? items[0] : null;
  const inFolder = (items, x) => x.folderId() !== null;

  const commands = [
    { id: 'new', label: 'New folder', icon: 'create_new_folder', bg: true, ctx: false, kbd: 'Ctrl+Shift+N',
      when: (items, x) => inFolder(items, x), keys: (e) => (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n',
      run: newFolderDialog },
    { id: 'upload', label: 'Upload', icon: 'upload_file', primary: true, ctx: false, title: 'Upload files or a whole folder into this folder',
      when: (items, x) => inFolder(items, x),
      menu: () => [
        { label: 'Files…', icon: 'upload_file', run: () => $('pick-files').click() },
        { label: 'Folder…', icon: 'drive_folder_upload', run: () => $('pick-folder').click() },
      ] },
    { id: 'upload-files', label: 'Upload files…', icon: 'upload_file', bar: false, ctx: false, bg: true, when: (items, x) => inFolder(items, x), run: () => $('pick-files').click() },
    { id: 'upload-folder', label: 'Upload folder…', icon: 'drive_folder_upload', bar: false, ctx: false, bg: true, when: (items, x) => inFolder(items, x), run: () => $('pick-folder').click() },
    { sep: true },
    { id: 'rename', label: 'Rename', icon: 'drive_file_rename_outline', kbd: 'F2', group: 'edit',
      when: (items) => !!one(items), keys: (e) => e.key === 'F2',
      run: (items, x) => x.items.some((i) => i.key === items[0].key) ? x.startRename(items[0]) : (items[0].type === 'folder' ? folderDialog(items[0]) : fileDialog(items[0])) },
    { id: 'props', label: 'Properties', icon: 'edit_note', pane: true, kbd: 'Alt+Enter', group: 'edit', paneLabel: 'Edit',
      title: 'Name, notes / description and category',
      when: (items) => !!one(items), keys: (e) => e.altKey && e.key === 'Enter',
      run: (items) => items[0].type === 'folder' ? folderDialog(items[0]) : fileDialog(items[0]) },
    { id: 'category', label: 'Category', icon: 'sell', pane: true, group: 'edit', title: 'Set the category of the selected top-level folders',
      ctxLabel: 'Set category…',
      when: (items) => items.length > 0 && items.every((i) => i.type === 'folder' && i.d.parent_id === 0),
      run: setCategoryDialog },
    { id: 'move', label: 'Move to', icon: 'drive_file_move', pane: true, group: 'edit', ctxLabel: 'Move to…',
      when: (items) => items.length > 0, run: moveDialog },
    { id: 'delete', label: 'Delete', icon: 'delete', danger: true, pane: true, kbd: 'Del', group: 'del',
      when: (items) => items.length > 0, keys: (e) => e.key === 'Delete', run: deleteDialog },
    { sep: true },
    { id: 'notes', label: 'Folder notes', icon: 'notes', ctx: false, bg: true, title: 'Edit the notes visitors see for this folder',
      when: (items, x) => !items.length && x.route?.kind === 'folder' && x.route.id !== 0, run: currentFolderDialog },
    { id: 'download', label: (items) => oneFile(items) ? 'Download' : 'Download as ZIP', icon: 'download', pane: true, group: 'share', bar: false,
      when: (items) => items.length > 0,
      run: (items) => { const f = oneFile(items); if (f) location.href = PUBLIC + BP.dlPath(f.d); else BP.zipDownload(items, PUBLIC); } },
    { id: 'preview', label: 'Preview', icon: 'visibility', pane: true, group: 'share', bar: false,
      when: (items) => !!oneFile(items) && items[0].d.kind !== 'none', run: (items) => BP.preview(items[0].d, PUBLIC) },
    { id: 'copylink', label: 'Copy link', icon: 'link', pane: true, group: 'share', bar: false,
      when: (items) => !!oneFile(items), run: (items) => BP.copy(shareUrl + BP.dlPath(items[0].d), 'Download link copied') },
    { id: 'info', label: 'Link, checksum & QR', icon: 'qr_code_2', group: 'share', bar: false,
      when: (items) => !!oneFile(items), run: (items) => BP.showInfo(items[0].d, PUBLIC, shareUrl) },
  ];

  xp = BP.Explorer($('explorer'), {
    scope: 'admin',
    base: PUBLIC,
    admin: true,
    homeName: 'Home',
    commands,
    api: {
      list: (id) => api('list', { folder: id }),
      tree: () => api('tree'),
      recent: () => BP.getJSON(`${PUBLIC}api.php?a=recent`),
      search: (q, folder) => BP.getJSON(`${PUBLIC}api.php?a=search&folder=${folder}&q=${encodeURIComponent(q)}`),
    },
    openLabel: (it) => it.d.kind !== 'none' ? 'Preview' : 'Properties',
    openFile: (it) => it.d.kind !== 'none' ? BP.preview(it.d, PUBLIC) : fileDialog(it),
    onRename: (it, name) => api('rename', { type: it.type, id: it.id, name }),
    onMove: (refs, target) => moveItems(refs, target),
    onCategoryEdit: (cat) => categoryDialog(cat),
    onCategoryDelete: (cat) => deleteCategory(cat),
    treeMenu: (f) => [
      { sep: true },
      { label: 'Properties…', icon: 'edit_note', run: async () => { const d = await api('list', { folder: f.id }); folderDialog({ type: 'folder', id: f.id, d: { ...d.folder } }); } },
    ],
    paneEmpty: (x) => {
      const d = x.data, r = x.route;
      if (!d) return '';
      if (r.kind === 'folder' && r.id === 0) {
        const t = d.totals || {};
        return `${CFG.logo ? `<div class="xpn-preview home"><img src="${esc(CFG.logo)}" alt="" onerror="this.parentNode.remove()"></div>` : ''}
          <h3 class="xpn-title">${esc(CFG.title)}</h3><div class="xpn-type">Administrator view</div>
          <dl class="xpn-props"><dt>Files</dt><dd>${(t.files || 0).toLocaleString()}</dd><dt>Total size</dt><dd>${size(t.size || 0)}</dd></dl>
          <div class="xpn-tips"><h4>${msi('info')}Shortcuts</h4><ul>
            <li>Drag files or folders from your computer onto this window to upload them here.</li>
            <li>Drag items onto a folder, the navigation pane or the address bar to move them.</li>
            <li><b>F2</b> rename · <b>Del</b> delete · <b>Alt+Enter</b> properties · <b>Ctrl+Shift+N</b> new folder.</li>
            <li>Right-click a category in the navigation pane to edit its name and icon.</li></ul></div>`;
      }
      if (r.kind === 'folder') {
        const f = d.folder, t = d.here || {};
        return `<div class="xpn-preview">${BP.folderSvg(true)}</div><h3 class="xpn-title">${esc(f.name)}</h3><div class="xpn-type">${BP.FOLDER_TYPE}</div>
          <dl class="xpn-props"><dt>Contains</dt><dd>${plural(t.files || 0, 'file')}</dd><dt>Size</dt><dd>${size(t.size || 0)}</dd>
            ${f.category ? `<dt>Category</dt><dd><span class="xi-cat">${msi(f.category.icon)}${esc(f.category.name)}</span></dd>` : ''}</dl>
          <div class="xpn-notes"><h4>${msi('notes')}Notes shown to visitors</h4><div>${f.description ? BP.linkify(f.description) : '<span class="xi-dim">None yet.</span>'}</div></div>`;
      }
      if (r.kind === 'category') {
        const c = r.id === 0 ? null : x.catById(r.id);
        return `<div class="xpn-preview"><span class="xpn-cat">${msi(c?.icon || 'apps')}</span></div>
          <h3 class="xpn-title">${esc(c?.name || 'Uncategorised')}</h3><div class="xpn-type">Category · ${plural(x.items.length, 'folder')}</div>
          ${c ? `<div class="xpn-acts"><button type="button" class="btn primary" data-cat-edit="${c.id}">${msi('edit')}Edit name and icon</button></div>` : ''}`;
      }
      return '';
    },
  });

  // =====================================================================
  // Uploads: chunked, sequential, resumable (also across page reloads)
  // =====================================================================
  const queue = [];
  let running = false;
  let paused = false;
  let xhr = null;
  let uid = 0;
  const pathCache = new Map();

  // short non-crypto hash -> hex key (crypto.subtle is unavailable on plain-HTTP LAN origins)
  function hashKey(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57, h3 = 0x12345678, h4 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
      h3 = Math.imul(h3 ^ c, 2246822507); h4 = Math.imul(h4 ^ c, 3266489909);
    }
    return [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
  }

  function enqueue(entries) {
    // entries: [{file, dir}]  dir = relative folder path ('' for none)
    const folder = xp.folderId();
    if (folder === null) { BP.toast('Open a folder first, then upload into it.'); return; }
    const folderName = folder === 0 ? 'Home' : (xp.data?.folder?.name || 'folder');
    for (const { file, dir } of entries) {
      queue.push({ id: ++uid, file, dir, folder, folderName, sent: 0, status: 'queued', error: '' });
    }
    $('uploads').hidden = false;
    renderQueue();
    run();
  }

  async function ensurePath(folder, dir) {
    if (!dir) return folder;
    const k = `${folder}/${dir}`;
    if (!pathCache.has(k)) pathCache.set(k, api('ensure_path', { parent: folder, path: dir }).then((r) => r.id));
    return pathCache.get(k);
  }

  function sendChunk(key, offset, blob, onProgress) {
    return new Promise((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open('POST', `api.php?a=upload_chunk&key=${key}&offset=${offset}`);
      xhr.setRequestHeader('X-CSRF', CFG.csrf);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = (e) => onProgress(e.loaded);
      xhr.onload = () => {
        let d = {};
        try { d = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status === 200 || xhr.status === 409) resolve(d);
        else reject(new Error(d.error || `Server error ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error('Network error'));
      xhr.onabort = () => reject(Object.assign(new Error('aborted'), { aborted: true }));
      xhr.send(blob);
    });
  }

  async function uploadOne(item) {
    item.status = 'uploading';
    const target = await ensurePath(item.folder, item.dir);
    const f = item.file;
    const key = hashKey(`${target}|${item.dir}|${f.name}|${f.size}|${f.lastModified}`);
    item.key = key;

    let { offset } = await api('upload_status', { key });
    if (offset > f.size) { await api('upload_cancel', { key }); offset = 0; }
    item.sent = offset;
    item.started = performance.now();
    item.startOffset = offset;

    while (offset < f.size) {
      if (paused || item.status === 'canceled') throw Object.assign(new Error('stopped'), { aborted: true });
      const end = Math.min(offset + CFG.chunk, f.size);
      const res = await sendChunk(key, offset, f.slice(offset, end), (loaded) => {
        item.sent = offset + loaded;
        renderQueueThrottled();
      });
      offset = res.offset;
      item.sent = offset;
    }
    const done = await api('upload_finish', {
      key, size: f.size, name: f.name, folder: target,
    });
    item.status = 'done';
    item.finalName = done.name;
    item.sent = f.size;
  }

  async function run() {
    if (running) return;
    running = true;
    let changed = false;
    while (!paused) {
      const item = queue.find((q) => q.status === 'queued');
      if (!item) break;
      try {
        await uploadOne(item);
        changed = true;
      } catch (err) {
        if (item.status === 'canceled') {
          if (item.key) api('upload_cancel', { key: item.key }).catch(() => {});
        } else if (err.aborted) {
          item.status = 'queued';         // paused: picks up where it stopped
        } else {
          item.status = 'error';
          item.error = err.message;
        }
      }
      renderQueue();
    }
    running = false;
    xhr = null;
    renderQueue();
    if (changed) { xp.refresh(); loadStats(); }
  }

  function speedOf(item) {
    const secs = (performance.now() - item.started) / 1000;
    return secs > 0.5 ? (item.sent - item.startOffset) / secs : 0;
  }

  let rqTimer = null;
  function renderQueueThrottled() {
    if (rqTimer) return;
    rqTimer = setTimeout(() => { rqTimer = null; renderQueue(); }, 150);
  }

  function renderQueue() {
    const active = queue.filter((q) => q.status !== 'canceled');
    const total = active.reduce((n, q) => n + q.file.size, 0);
    const sent = active.reduce((n, q) => n + (q.status === 'done' ? q.file.size : q.sent), 0);
    const done = active.filter((q) => q.status === 'done').length;
    const errors = active.filter((q) => q.status === 'error').length;
    const pending = active.filter((q) => q.status === 'queued' || q.status === 'uploading').length;
    const pct = total ? Math.floor((sent / total) * 100) : 100;

    $('up-title').textContent = pending
      ? (paused ? 'Uploads paused' : `Uploading ${done + 1} of ${active.length}`)
      : `${done} upload${done === 1 ? '' : 's'} complete`;
    $('up-sub').textContent = pending ? `${pct}% · ${size(sent)} of ${size(total)}` : (errors ? `${errors} failed` : '');
    $('up-bar').style.width = pct + '%';
    $('up-toggle').innerHTML = icon(paused ? 'play' : 'pause');
    $('up-toggle').title = paused ? 'Resume' : 'Pause all';
    $('up-toggle').hidden = !pending;

    $('up-list').innerHTML = queue.slice().reverse().slice(0, 200).map((q) => {
      const p = q.file.size ? Math.floor((q.sent / q.file.size) * 100) : 0;
      let status;
      switch (q.status) {
        case 'uploading': {
          const sp = speedOf(q);
          status = `${p}% · ${size(q.sent)} of ${size(q.file.size)}${sp ? ` · ${size(sp)}/s` : ''}`;
          break;
        }
        case 'queued': status = paused && q.sent ? `Paused at ${p}%` : `Waiting · ${size(q.file.size)}`; break;
        case 'done': status = `Uploaded to ${q.dir ? q.folderName + ' / ' + q.dir : q.folderName}`; break;
        case 'error': status = `Failed: ${q.error}`; break;
        case 'canceled': status = 'Canceled'; break;
      }
      const label = q.dir ? `${q.dir}/${q.file.name}` : q.file.name;
      const btn = q.status === 'error'
        ? `<button class="btn icon-btn x" data-retry="${q.id}" title="Retry">${icon('play')}</button>`
        : (q.status === 'queued' || q.status === 'uploading')
          ? `<button class="btn icon-btn x" data-cancel="${q.id}" title="Cancel">${icon('close')}</button>` : '';
      return `<li class="${q.status}"><span class="n" title="${esc(label)}">${esc(label)}</span>
        <span class="s">${esc(status)}</span><span class="b"><span style="width:${p}%"></span></span>${btn}</li>`;
    }).join('');
  }

  $('up-list').addEventListener('click', (e) => {
    const c = e.target.closest('[data-cancel]');
    if (c) {
      const item = queue.find((q) => q.id === +c.dataset.cancel);
      const wasActive = item.status === 'uploading';
      item.status = 'canceled';
      if (wasActive && xhr) xhr.abort();
      else if (item.key) api('upload_cancel', { key: item.key }).catch(() => {});
      renderQueue();
    }
    const r = e.target.closest('[data-retry]');
    if (r) {
      const item = queue.find((q) => q.id === +r.dataset.retry);
      item.status = 'queued';
      item.error = '';
      renderQueue();
      run();
    }
  });

  $('up-toggle').onclick = () => {
    paused = !paused;
    if (paused && xhr) xhr.abort();
    renderQueue();
    if (!paused) run();
  };

  $('up-close').onclick = () => {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (['done', 'canceled', 'error'].includes(queue[i].status)) queue.splice(i, 1);
    }
    if (!queue.length) $('uploads').hidden = true;
    renderQueue();
  };

  window.addEventListener('beforeunload', (e) => {
    if (queue.some((q) => q.status === 'uploading' || q.status === 'queued')) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ---------- pickers ----------

  $('pick-files').onchange = (e) => {
    enqueue([...e.target.files].map((file) => ({ file, dir: '' })));
    e.target.value = '';
  };
  $('pick-folder').onchange = (e) => {
    enqueue([...e.target.files].map((file) => {
      const rel = file.webkitRelativePath || file.name;
      return { file, dir: rel.split('/').slice(0, -1).join('/') };
    }));
    e.target.value = '';
  };

  // ---------- drag & drop (files and whole folders) ----------
  let dragDepth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    $('drop-target').textContent = xp.folderId() === null ? '(open a folder first)' : xp.folderId() === 0 ? 'Home' : (xp.data?.folder?.name || '');
    $('dropzone').hidden = false;
  });
  document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('dragleave', () => {
    if (--dragDepth <= 0) { dragDepth = 0; $('dropzone').hidden = true; }
  });
  document.addEventListener('drop', async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    $('dropzone').hidden = true;
    const roots = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (!roots.length) {
      return enqueue([...e.dataTransfer.files].map((file) => ({ file, dir: '' })));
    }
    const out = [];
    await Promise.all(roots.map((entry) => collect(entry, '', out)));
    enqueue(out);
  });

  function collect(entry, dir, out) {
    if (entry.isFile) {
      return new Promise((res) => entry.file((file) => { out.push({ file, dir }); res(); }, () => res()));
    }
    const reader = entry.createReader();
    const sub = dir ? `${dir}/${entry.name}` : entry.name;
    return new Promise((res) => {
      const all = [];
      const next = () => reader.readEntries(async (batch) => {
        if (!batch.length) {
          await Promise.all(all.map((c) => collect(c, sub, out)));
          return res();
        }
        all.push(...batch);
        next();                      // readEntries returns at most 100 at a time
      }, () => res());
      next();
    });
  }

  // ---------- boot ----------
  loadStats();
  window.BP_XP = xp;
})();
