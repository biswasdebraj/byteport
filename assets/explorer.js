/* Explorer: a file-manager view shared by the public page and the admin panel.
   Navigation pane (tree, recent, categories), address bar with back / forward / up,
   search, command bar, four views (large icons, tiles, list, details), grouping,
   details pane, status bar, context menus, keyboard and rubber-band selection. */
(function () {
  'use strict';
  const { esc, size, msi } = BP;

  const VIEWS = [
    { id: 'large', label: 'Large icons', icon: 'grid_view', kbd: 'Ctrl+Shift+1' },
    { id: 'tiles', label: 'Tiles', icon: 'view_cozy', kbd: 'Ctrl+Shift+2' },
    { id: 'list', label: 'List', icon: 'list', kbd: 'Ctrl+Shift+3' },
    { id: 'details', label: 'Details', icon: 'table_rows', kbd: 'Ctrl+Shift+4' },
  ];
  const OTHER = { id: 0, name: 'Uncategorised', icon: 'apps' };
  const THUMB_MAX = 25 * 1024 * 1024;   // images above this size show an icon instead of a thumbnail

  const plural = (n, w) => `${Number(n).toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
  const ui = (name, label, cls = '', attrs = '') =>   // icon-only button; the label shows if the icon font is missing
    `<button type="button" class="xb icon-only ${cls}" title="${esc(label)}" aria-label="${esc(label)}" ${attrs}>${msi(name)}<span class="lbl">${esc(label.replace(/\s*\(.*\)$/, ''))}</span></button>`;

  function dateGroup(ts) {
    if (!ts) return 'Unknown';
    const d = new Date(ts * 1000), now = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 86400000);
    if (diff <= 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    const dow = (now.getDay() + 6) % 7;            // Monday = 0
    if (diff <= dow) return 'Earlier this week';
    if (diff <= dow + 7) return 'Last week';
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return 'Earlier this month';
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    if (d.getFullYear() === lm.getFullYear() && d.getMonth() === lm.getMonth()) return 'Last month';
    if (d.getFullYear() === now.getFullYear()) return 'Earlier this year';
    return 'A long time ago';
  }
  const DATE_ORDER = ['Today', 'Yesterday', 'Earlier this week', 'Last week', 'Earlier this month', 'Last month', 'Earlier this year', 'A long time ago', 'Unknown'];

  BP.Explorer = function (root, opts) {
    const o = Object.assign({ base: '', admin: false, persistSelection: false, commands: [], homeName: 'Home' }, opts);
    const PREF_KEY = `bp-explorer-${o.scope || 'public'}`;
    const prefs = Object.assign({
      view: 'tiles', sort: { key: 'name', dir: 'asc' }, group: 'auto', pane: innerWidth >= 1280, side: 250,
      cols: {}, collapsed: [], expanded: [],
    }, (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; } })());
    const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {} };

    const st = { plain: null,
      route: null, data: null, items: [], groups: null,
      selected: new Map(), focus: null, anchor: null,
      tree: [], categories: [], hist: [], histAt: -1, loading: false, seq: 0, infobars: new Map(),
    };
    const expanded = new Set(prefs.expanded);
    const narrow = () => innerWidth <= 1100;
    if (narrow()) prefs.pane = false;          // on phones and small windows the pane is an overlay: start closed
    const collapsedGroups = new Set(prefs.collapsed);

    // ---------- shell ----------
    root.classList.add('xp');
    root.innerHTML = `
      <div class="xp-top">
        <div class="xp-navbtns">
          ${ui('menu', 'Navigation pane', 'xp-menu-btn', 'data-act="side"')}
          ${ui('arrow_back', 'Back (Alt+Left)', '', 'data-act="back"')}
          ${ui('arrow_forward', 'Forward (Alt+Right)', '', 'data-act="forward"')}
          ${ui('arrow_upward', 'Up to parent folder (Alt+Up)', '', 'data-act="up"')}
          ${ui('refresh', 'Refresh (F5)', '', 'data-act="refresh"')}
        </div>
        <nav class="xp-address" aria-label="Location"></nav>
        <label class="xp-search">${msi('search')}<input type="search" autocomplete="off" spellcheck="false" aria-label="Search"><kbd>Ctrl F</kbd></label>
        ${o.themeButton ? `<button type="button" class="xb xp-theme" data-theme-btn aria-haspopup="menu" title="Theme">${msi('brightness_auto')}<span class="lbl">Auto</span>${msi('expand_more')}</button>` : ''}
      </div>
      <div class="xp-cmd" role="toolbar" aria-label="Commands"></div>
      <div class="xp-body">
        <aside class="xp-side" aria-label="Navigation pane"><div class="xp-tree" role="tree"></div><div class="xp-side-foot"></div></aside>
        <div class="xp-split" role="separator" aria-orientation="vertical" title="Drag to resize"></div>
        <section class="xp-main">
          <div class="xp-infobars"></div>
          <div class="xp-scroll" tabindex="0" role="listbox" aria-multiselectable="true" aria-label="Items"></div>
        </section>
        <aside class="xp-pane" aria-label="Details pane"></aside>
        <div class="xp-scrim"></div>
      </div>
      <div class="xp-status" role="status"></div>`;
    const $ = (s) => root.querySelector(s);
    const $addr = $('.xp-address'), $search = $('.xp-search input'), $cmd = $('.xp-cmd');
    const $tree = $('.xp-tree'), $side = $('.xp-side'), $scroll = $('.xp-scroll'), $pane = $('.xp-pane');
    const $status = $('.xp-status'), $info = $('.xp-infobars'), $body = $('.xp-body');
    root.style.setProperty('--side-w', `${prefs.side}px`);
    if (o.themeButton) BP.applyTheme();

    // ---------- routing ----------
    function parseRoute() {
      const h = location.hash;
      let m;
      if ((m = /^#\/folder\/(\d+)/.exec(h))) return { kind: 'folder', id: +m[1] };
      if ((m = /^#\/category\/(\d+)/.exec(h))) return { kind: 'category', id: +m[1] };
      if (/^#\/recent/.test(h)) return { kind: 'recent' };
      if ((m = /^#\/search\/(\d+)\/(.*)$/.exec(h))) return { kind: 'search', id: +m[1], q: decodeURIComponent(m[2]) };
      return { kind: 'folder', id: 0 };
    }
    const routeHash = (r) => r.kind === 'folder' ? `#/folder/${r.id}` : r.kind === 'category' ? `#/category/${r.id}`
      : r.kind === 'recent' ? '#/recent' : `#/search/${r.id}/${encodeURIComponent(r.q)}`;
    const go = (r) => { const h = routeHash(r); if (location.hash !== h) location.hash = h; else load(); };
    const realFolder = () => st.route?.kind === 'folder' ? st.route.id : null;

    // ---------- data ----------
    async function loadTree() {
      try {
        const t = await o.api.tree();
        st.tree = t.folders || [];
        if (t.categories) st.categories = t.categories;
      } catch { st.tree = []; }
      renderTree();
    }

    async function load() {
      const r = parseRoute();
      const seq = ++st.seq;
      const sameRoute = st.route && routeHash(st.route) === routeHash(r);
      // history for the Back / Forward buttons
      const h = routeHash(r);
      if (st.hist[st.histAt] !== h) {
        if (st.hist[st.histAt - 1] === h) st.histAt--;
        else if (st.hist[st.histAt + 1] === h) st.histAt++;
        else { st.hist = st.hist.slice(0, st.histAt + 1); st.hist.push(h); st.histAt = st.hist.length - 1; }
      }
      if (!sameRoute) {
        if (st.plain) st.selected.delete(st.plain);           // a plain highlight stays in its folder
        st.plain = null;
        if (!o.persistSelection) st.selected.clear();
      }
      if (!sameRoute) { st.focus = null; st.anchor = null; }
      st.route = r;
      if (r.kind !== 'search' && document.activeElement !== $search) $search.value = '';
      st.loading = true;
      renderAddress();
      renderStatus();
      if (!sameRoute) $scroll.innerHTML = '<div class="xp-empty"><span class="xp-spin"></span></div>';
      let data;
      try {
        if (r.kind === 'folder') data = await o.api.list(r.id);
        else if (r.kind === 'category') {
          const d = await o.api.list(0);
          const known = new Set(d.categories.map((c) => c.id));
          data = { ...d, files: [], folders: d.folders.filter((f) => r.id === 0 ? !known.has(f.category_id) : f.category_id === r.id) };
        } else if (r.kind === 'recent') data = { files: (await o.api.recent()).files, folders: [] };
        else {
          const d = await o.api.search(r.q, r.id);
          data = { files: d.files || [], folders: d.folders || [] };
        }
      } catch (e) {
        if (seq !== st.seq) return;
        st.loading = false;
        st.data = null; st.items = [];
        $scroll.innerHTML = `<div class="xp-empty">${msi('warning')}<strong>This folder can't be opened</strong><span>${esc(e.message || '')}</span><button class="btn" data-act="home">Go to ${esc(o.homeName)}</button></div>`;
        renderStatus(); renderPane();
        BP.bootDone();
        return;
      }
      if (seq !== st.seq) return;
      st.loading = false;
      if (data.categories) st.categories = data.categories;
      st.data = data;
      buildItems();
      // keep the tree in step with where we are
      if (r.kind === 'folder' && data.trail) data.trail.slice(1, -1).forEach((t) => expanded.add(t.id));
      if (r.kind === 'folder' && r.id) prefs.homeShut = false;
      renderAll();
      BP.bootDone();
      o.onLoad?.(api);
    }

    const itemOf = (type, d) => ({
      key: `${type}:${d.id}`, type, id: d.id, name: d.name, size: d.size || 0, d,
      mtime: type === 'folder' ? d.updated_at : d.created_at,
      typeLabel: type === 'folder' ? BP.FOLDER_TYPE : BP.fileType(d.name).label,
      location: flatView() && d.path !== undefined ? (d.path || o.homeName) : '',
    });
    const flatView = () => st.route?.kind === 'recent' || st.route?.kind === 'search';

    function buildItems() {
      const d = st.data;
      st.items = [...(d.folders || []).map((f) => itemOf('folder', f)), ...(d.files || []).map((f) => itemOf('file', f))];
      // drop selections that no longer exist in this view (they were deleted or moved)
      if (!o.persistSelection) for (const k of [...st.selected.keys()]) if (!st.items.some((i) => i.key === k)) st.selected.delete(k);
      sortItems();
    }

    function sortItems() {
      const { key, dir } = prefs.sort;
      const mul = dir === 'desc' ? -1 : 1;
      const cmpName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      st.items.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;          // folders first, like Explorer
        let r = 0;
        if (key === 'name') r = cmpName(a, b);
        else if (key === 'type') r = a.typeLabel.localeCompare(b.typeLabel);
        else if (key === 'location') r = a.location.localeCompare(b.location);
        else r = ((a[key] ?? a.d[key]) || 0) - ((b[key] ?? b.d[key]) || 0);
        return r * mul || cmpName(a, b);
      });
    }

    // ---------- grouping ----------
    const groupMode = () => {
      const g = prefs.group;
      const atRoot = st.route?.kind === 'folder' && st.route.id === 0;
      if (g === 'auto') return atRoot && st.categories.some((c) => c.titles > 0) ? 'category' : 'none';
      if (g === 'category' && !(atRoot || st.route?.kind === 'category')) return 'none';
      return g;
    };
    const catById = (id) => st.categories.find((c) => c.id === id) || null;

    function buildGroups() {
      const mode = groupMode();
      if (mode === 'none') return null;
      const map = new Map();
      const add = (id, label, icon, item, order, extra = {}) => {
        if (!map.has(id)) map.set(id, { id, label, icon, items: [], order, ...extra });
        map.get(id).items.push(item);
      };
      for (const it of st.items) {
        if (mode === 'category') {
          if (it.type === 'folder') {
            const c = catById(it.d.category_id);
            if (c) add(`c${c.id}`, c.name, c.icon, it, c.name, { cat: c });
            else add('c0', OTHER.name, OTHER.icon, it, '￿0', { cat: OTHER });
          } else add('files', 'Files', 'draft', it, '￿1');
        } else if (mode === 'type') add(it.typeLabel, it.typeLabel, null, it, it.type === 'folder' ? '\u0000' : it.typeLabel);
        else if (mode === 'date') { const g = dateGroup(it.mtime); add(g, g, null, it, String(DATE_ORDER.indexOf(g)).padStart(2, '0')); }
      }
      const groups = [...map.values()];
      groups.sort((a, b) => String(a.order).localeCompare(String(b.order)) * (mode === 'date' && prefs.sort.key === 'mtime' && prefs.sort.dir === 'asc' ? -1 : 1));
      return groups;
    }

    // ---------- rendering ----------
    function renderAll() {
      renderTree();
      renderAddress();
      renderCmd();
      renderContent();
      renderStatus();
      renderPane();
      renderInfobars();
      root.dataset.layout = prefs.view;
      root.classList.toggle('pane-open', !!prefs.pane);
    }

    function renderAddress() {
      const r = st.route || { kind: 'folder', id: 0 };
      const seg = (label, hash, icon = '', id = null) =>
        `<span class="xa-seg"><a href="${hash}" ${id !== null ? `data-drop-folder="${id}"` : ''}>${icon}${esc(label)}</a>${id !== null && hasKids(id) ? `<button type="button" class="xa-chev" data-chev="${id}" title="Show subfolders" aria-label="Subfolders of ${esc(label)}">${msi('chevron_right')}</button>` : '<span class="xa-sep">' + msi('chevron_right') + '</span>'}</span>`;
      let html = seg(o.homeName, '#/', msi('home', 'xa-home'), 0);
      if (r.kind === 'folder' && st.data?.trail) {
        st.data.trail.slice(1).forEach((t) => { html += seg(t.name, `#/folder/${t.id}`, '', t.id); });
      } else if (r.kind === 'category') {
        const c = r.id === 0 ? OTHER : catById(r.id);
        html += seg('Categories', '#/', msi('category', 'xa-home')) + seg(c?.name || 'Category', routeHash(r), c ? msi(c.icon, 'xa-home') : '');
      } else if (r.kind === 'recent') html = seg('Recent', '#/recent', msi('schedule', 'xa-home'));
      else if (r.kind === 'search') {
        const where = r.id === 0 ? o.homeName : (st.tree.find((f) => f.id === r.id)?.name || 'folder');
        html += `<span class="xa-seg"><a href="${routeHash(r)}">${msi('search', 'xa-home')}Search results in ${esc(where)}</a></span>`;
      }
      $addr.innerHTML = `<div class="xa-track">${html}</div>`;
      // strip the trailing separator and keep the end of long paths visible
      $addr.querySelector('.xa-seg:last-child .xa-sep')?.remove();
      $addr.scrollLeft = $addr.scrollWidth;
      const name = r.kind === 'folder' ? (r.id === 0 ? o.homeName : st.data?.folder?.name || '') : r.kind === 'search' ? (r.id === 0 ? o.homeName : st.tree.find((f) => f.id === r.id)?.name || '') : o.homeName;
      $search.placeholder = `Search ${name || o.homeName}`;
      root.querySelector('[data-act="back"]').disabled = st.histAt <= 0;
      root.querySelector('[data-act="forward"]').disabled = st.histAt >= st.hist.length - 1;
      root.querySelector('[data-act="up"]').disabled = !(r.kind === 'folder' && r.id !== 0) && r.kind === 'folder';
    }
    const hasKids = (id) => id === 0 ? st.tree.some((f) => f.parent_id === 0) : st.tree.some((f) => f.parent_id === id);

    function renderTree() {
      const r = st.route || { kind: 'folder', id: 0 };
      const cur = r.kind === 'folder' ? r.id : null;
      const kids = {};
      st.tree.forEach((f) => (kids[f.parent_id] ||= []).push(f));
      const node = (f, depth) => {
        const has = (kids[f.id] || []).length > 0, open = expanded.has(f.id);
        const cat = depth === 1 ? catById(f.category_id) : null;
        return `<div class="xt-row ${cur === f.id ? 'on' : ''}" role="treeitem" aria-level="${depth + 1}" ${has ? `aria-expanded="${open}"` : ''}
            style="--d:${depth}" data-folder="${f.id}" data-drop-folder="${f.id}" tabindex="-1" title="${esc(f.name)}${cat ? ` · ${esc(cat.name)}` : ''}">
            <span class="xt-tw" ${has ? `data-tw="${f.id}"` : ''}>${has ? msi('chevron_right') : ''}</span>
            ${BP.folderSvg(open && has)}<span class="xt-l">${esc(f.name)}</span></div>
          ${has && open ? (kids[f.id] || []).map((c) => node(c, depth + 1)).join('') : ''}`;
      };
      const homeOpen = !prefs.homeShut;
      const cats = st.categories.filter((c) => o.admin || c.titles > 0);
      const uncategorised = st.tree.filter((f) => f.parent_id === 0 && !catById(f.category_id)).length;
      $tree.innerHTML = `
        <div class="xt-sec">
          <a class="xt-row ${r.kind === 'folder' && r.id === 0 ? 'on' : ''}" href="#/" data-drop-folder="0" role="treeitem" style="--d:0" aria-expanded="${homeOpen}">
            <span class="xt-tw" data-tw="0">${hasKids(0) ? msi('chevron_right') : ''}</span>${msi('home', 'xt-ico home')}<span class="xt-l">${esc(o.homeName)}</span></a>
          ${homeOpen ? (kids[0] || []).map((f) => node(f, 1)).join('') : ''}
          <a class="xt-row ${r.kind === 'recent' ? 'on' : ''}" href="#/recent" role="treeitem" style="--d:0"><span class="xt-tw"></span>${msi('schedule', 'xt-ico recent')}<span class="xt-l">Recent</span></a>
        </div>
        ${cats.length || o.admin ? `<div class="xt-sec">
          <div class="xt-head"><span>Categories</span>${o.admin ? ui('add', 'New category', 'xt-add', 'data-act="cat-new"') : ''}</div>
          ${cats.map((c) => `<a class="xt-row cat ${r.kind === 'category' && r.id === c.id ? 'on' : ''}" href="#/category/${c.id}" data-cat="${c.id}" role="treeitem" style="--d:0">
              <span class="xt-tw"></span><span class="xt-cat">${msi(c.icon)}</span><span class="xt-l">${esc(c.name)}</span><span class="xt-n">${c.titles || ''}</span>
              ${o.admin ? `<button type="button" class="xt-edit" data-cat-edit="${c.id}" title="Edit category" aria-label="Edit ${esc(c.name)}">${msi('edit')}</button>` : ''}</a>`).join('')}
          ${uncategorised && cats.some((c) => c.titles) ? `<a class="xt-row cat ${r.kind === 'category' && r.id === 0 ? 'on' : ''}" href="#/category/0" role="treeitem" style="--d:0"><span class="xt-tw"></span><span class="xt-cat">${msi(OTHER.icon)}</span><span class="xt-l">${OTHER.name}</span><span class="xt-n">${uncategorised}</span></a>` : ''}
        </div>` : ''}`;
      $tree.querySelector('.xt-row.on')?.scrollIntoView({ block: 'nearest' });
    }

    // ---- commands ----
    const sel = () => [...st.selected.values()];
    const selHere = () => st.items.filter((i) => st.selected.has(i.key));
    const cmdVisible = (c, items) => !c.when || c.when(items, api);
    const cmdEnabled = (c, items) => !c.enabled || c.enabled(items, api);
    const runCmd = (c, items = sel()) => { if (cmdVisible(c, items) && cmdEnabled(c, items)) c.run(items, api); };
    const commands = () => o.commands;
    const L = (c, items) => typeof c.label === 'function' ? c.label(items, api) : c.label;

    function viewMenu() {
      return [
        ...VIEWS.map((v) => ({ label: v.label, icon: v.icon, radio: true, checked: prefs.view === v.id, kbd: v.kbd, run: () => setView(v.id) })),
        { sep: true },
        { label: 'Details pane', checked: !!prefs.pane, kbd: 'Alt+Shift+P', run: togglePane },
        { label: 'Navigation pane', checked: !root.classList.contains('side-hidden'), run: toggleSide },
      ];
    }
    function sortMenu(withGroup = true) {
      const cols = columns().filter((c) => c.sort);
      return [
        ...cols.map((c) => ({ label: c.label, radio: true, checked: prefs.sort.key === c.sort, run: () => setSort(c.sort, prefs.sort.key === c.sort ? prefs.sort.dir : c.sort === 'name' || c.sort === 'type' || c.sort === 'location' ? 'asc' : 'desc') })),
        { sep: true },
        { label: 'Ascending', radio: true, checked: prefs.sort.dir === 'asc', run: () => setSort(prefs.sort.key, 'asc') },
        { label: 'Descending', radio: true, checked: prefs.sort.dir === 'desc', run: () => setSort(prefs.sort.key, 'desc') },
        ...(withGroup ? [{ sep: true }, { label: 'Group by', icon: 'workspaces', sub: groupMenu() }] : []),
      ];
    }
    function groupMenu() {
      const canCat = (st.route?.kind === 'folder' && st.route.id === 0) || st.route?.kind === 'category';
      const mode = groupMode();
      return [
        { label: 'Category', radio: true, checked: mode === 'category', disabled: !canCat, run: () => setGroup('category') },
        { label: 'Type', radio: true, checked: mode === 'type', run: () => setGroup('type') },
        { label: 'Date modified', radio: true, checked: mode === 'date', run: () => setGroup('date') },
        { label: '(None)', radio: true, checked: mode === 'none', run: () => setGroup('none') },
      ];
    }

    function renderCmd() {
      const items = sel();
      const list = commands().filter((c) => c.bar !== false && cmdVisible(c, items));
      const btn = (c) => c.sep ? '<span class="xc-sep"></span>' : `<button type="button" class="xc ${c.primary ? 'primary' : ''}" data-cmd="${c.id}"
          ${cmdEnabled(c, items) ? '' : 'disabled'} title="${esc(c.title || L(c, items))}${c.kbd ? ` (${c.kbd})` : ''}">${msi(c.icon)}<span class="xc-l">${esc(L(c, items))}</span>${c.menu ? msi('expand_more', 'xc-dd') : ''}</button>`;
      // collapse doubled separators
      const out = [];
      list.forEach((c) => { if (c.sep && (!out.length || out[out.length - 1].sep)) return; out.push(c); });
      while (out.length && out[out.length - 1].sep) out.pop();
      const v = VIEWS.find((x) => x.id === prefs.view);
      $cmd.innerHTML = `<div class="xc-left">${out.map(btn).join('')}</div>
        <div class="xc-right">
          <button type="button" class="xc" data-act="sort-menu" title="Sort and group">${msi('sort')}<span class="xc-l">Sort</span>${msi('expand_more', 'xc-dd')}</button>
          <button type="button" class="xc" data-act="view-menu" title="Layout options">${msi(v.icon)}<span class="xc-l">View</span>${msi('expand_more', 'xc-dd')}</button>
          <span class="xc-sep"></span>
          <button type="button" class="xc ${prefs.pane ? 'on' : ''}" data-act="pane" title="Details pane (Alt+Shift+P)" aria-pressed="${!!prefs.pane}">${msi('view_sidebar')}<span class="xc-l">Details</span></button>
        </div>`;
    }

    // ---- columns (details view) ----
    function columns() {
      const r = st.route || {};
      const flat = r.kind === 'recent' || r.kind === 'search';
      const atRoot = (r.kind === 'folder' && r.id === 0) || r.kind === 'category';
      const cols = [
        { id: 'name', label: 'Name', sort: 'name', w: 340 },
        flat ? { id: 'location', label: 'Location', sort: 'location', w: 220 } : null,
        atRoot ? { id: 'category', label: 'Category', w: 210 } : null,
        { id: 'date', label: r.kind === 'recent' ? 'Date added' : 'Date modified', sort: 'mtime', w: 170 },
        { id: 'type', label: 'Type', sort: 'type', w: 190 },
        { id: 'size', label: 'Size', sort: 'size', w: 110, right: true },
        o.admin ? { id: 'downloads', label: 'Downloads', sort: 'downloads', w: 110, right: true } : null,
      ].filter(Boolean);
      cols.forEach((c) => { c.w = prefs.cols[c.id] || c.w; });
      return cols;
    }

    function iconFor(it, big = false) {
      if (it.type === 'folder') {
        const c = it.d.parent_id === 0 || st.route?.kind === 'category' ? catById(it.d.category_id) : null;
        return `<span class="xi-folder">${BP.folderSvg()}${c && big ? `<span class="xi-badge" title="${esc(c.name)}">${msi(c.icon)}</span>` : ''}</span>`;
      }
      if (big && it.d.kind === 'image' && it.size <= THUMB_MAX) {
        return `<span class="xi-thumb"><img src="${o.base}api.php?a=raw&id=${it.id}" alt="" loading="lazy" decoding="async" draggable="false" onerror="this.parentNode.classList.add('broken')">${BP.fileIcon(it.name)}</span>`;
      }
      return BP.fileIcon(it.name);
    }

    function cell(it, col) {
      switch (col.id) {
        case 'name': return `<span class="xi-check" data-check aria-hidden="true">${msi('check')}</span>${iconFor(it)}<span class="xi-name">${esc(it.name)}</span>`;
        case 'location': return esc(it.location);
        case 'category': {
          if (it.type !== 'folder') return '';
          const c = catById(it.d.category_id);
          return c ? `<span class="xi-cat">${msi(c.icon)}${esc(c.name)}</span>` : '<span class="xi-dim">—</span>';
        }
        case 'date': return `<span title="${esc(it.mtime ? BP.dateTime(it.mtime) : '')}">${it.mtime ? esc(BP.dateTime(it.mtime)) : ''}</span>`;
        case 'type': return esc(it.typeLabel);
        case 'size': return it.type === 'folder' ? (it.d.files ? `<span class="xi-dim">${size(it.size)}</span>` : '') : size(it.size);
        case 'downloads': return it.type === 'file' ? String(it.d.downloads) : '';
      }
      return '';
    }

    function itemHtml(it, cols) {
      const on = st.selected.has(it.key);
      const common = `class="xi ${on ? 'on' : ''} ${on && it.key !== st.plain ? 'ticked' : ''} ${st.focus === it.key ? 'focus' : ''}" role="option" aria-selected="${on}" data-key="${it.key}"
        tabindex="${st.focus === it.key ? 0 : -1}" ${o.admin ? 'draggable="true"' : ''} ${it.type === 'folder' ? `data-drop-folder="${it.id}"` : ''}
        title="${esc(tooltip(it))}"`;
      switch (prefs.view) {
        case 'details':
          return `<div ${common}>${cols.map((c) => `<span class="xd-c c-${c.id} ${c.right ? 'r' : ''}">${cell(it, c)}</span>`).join('')}</div>`;
        case 'list':
          return `<div ${common}><span class="xi-check" data-check aria-hidden="true">${msi('check')}</span>${iconFor(it)}<span class="xi-name">${esc(it.name)}</span></div>`;
        case 'tiles': {
          const sub = it.type === 'folder'
            ? [it.d.folders ? plural(it.d.folders, 'folder') : '', it.d.files ? plural(it.d.files, 'file') : (it.d.folders ? '' : 'Empty')].filter(Boolean).join(', ')
            : it.typeLabel;
          const meta = it.type === 'folder' ? (it.d.files ? size(it.size) : '') : size(it.size);
          return `<div ${common}><span class="xi-check" data-check aria-hidden="true">${msi('check')}</span>${iconFor(it, true)}
            <span class="xi-text"><span class="xi-name">${esc(it.name)}</span><span class="xi-sub">${esc(sub)}</span><span class="xi-sub">${esc(meta)}${it.location ? ` · ${esc(it.location)}` : ''}</span></span></div>`;
        }
        default:
          return `<div ${common}><span class="xi-check" data-check aria-hidden="true">${msi('check')}</span>${iconFor(it, true)}<span class="xi-name">${esc(it.name)}</span></div>`;
      }
    }
    function tooltip(it) {
      const lines = [it.name, `Type: ${it.typeLabel}`];
      if (it.type === 'file' || it.d.files) lines.push(`Size: ${size(it.size)}`);
      if (it.type === 'folder') lines.push(`Contains: ${plural(it.d.files, 'file')}${it.d.folders ? `, ${plural(it.d.folders, 'folder')}` : ''}`);
      if (it.mtime) lines.push(`${it.type === 'file' ? 'Added' : 'Modified'}: ${BP.dateTime(it.mtime)}`);
      if (it.location) lines.push(`Location: ${it.location}`);
      if (it.d.description) lines.push('', it.d.description.slice(0, 200));
      return lines.join('\n');
    }

    function renderContent() {
      if (!st.data) return;
      const cols = columns();
      root.style.setProperty('--xd-cols', cols.map((c, i) => i === 0 ? `minmax(${c.w}px, 1fr)` : `${c.w}px`).join(' '));
      root.style.setProperty('--xd-min', `${cols.reduce((n, c) => n + c.w, 0) + 24}px`);
      if (!st.items.length) {
        const r = st.route;
        const msg = r.kind === 'search' ? [`No items match “${esc(r.q)}”`, 'Check the spelling, or try a shorter word.']
          : r.kind === 'recent' ? ['Nothing added yet', 'New uploads will be listed here.']
          : r.kind === 'category' ? ['No folders in this category', `<a href="#/">Go to ${esc(o.homeName)}</a>`]
          : [o.admin ? 'This folder is empty' : 'This folder is empty', o.admin ? 'Drag files here, or use Upload.' : 'Check back later.'];
        $scroll.innerHTML = `<div class="xp-empty">${BP.folderSvg(true)}<strong>${msg[0]}</strong><span>${msg[1]}</span></div>`;
        return;
      }
      st.groups = buildGroups();
      const sortKey = prefs.sort.key, dir = prefs.sort.dir;
      const head = prefs.view === 'details' ? `<div class="xd-head" role="row">${cols.map((c) => `
          <span class="xd-h c-${c.id} ${c.right ? 'r' : ''} ${c.sort ? 'sortable' : ''} ${sortKey === c.sort ? 'sorted' : ''}" ${c.sort ? `data-sort="${c.sort}"` : ''} role="columnheader"
            aria-sort="${sortKey === c.sort ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}">${c.id === 'name' ? `<span class="xi-check all" data-check-all title="Select all">${msi('check')}</span>` : ''}<span class="xd-hl">${esc(c.label)}</span>${sortKey === c.sort ? msi(dir === 'asc' ? 'arrow_upward' : 'arrow_downward', 'xd-arrow') : ''}
            <span class="xd-rs" data-resize="${c.id}" aria-hidden="true"></span></span>`).join('')}</div>` : '';
      const block = (items) => `<div class="xv xv-${prefs.view}">${items.map((it) => itemHtml(it, cols)).join('')}</div>`;
      let body;
      if (st.groups) {
        body = st.groups.map((g) => {
          const shut = collapsedGroups.has(g.id);
          const editable = o.admin && g.cat && g.cat.id > 0;
          return `<section class="xg ${shut ? 'shut' : ''}" data-group="${esc(g.id)}">
            <div class="xg-head"><button type="button" class="xg-tog" data-group-toggle="${esc(g.id)}" aria-expanded="${!shut}">
              ${msi('expand_more', 'xg-chev')}${g.icon && groupMode() === 'category' ? `<span class="xg-ico">${msi(g.icon)}</span>` : ''}<span class="xg-l">${esc(g.label)}</span><span class="xg-n">(${g.items.length})</span></button>
              ${g.cat && g.cat.id > 0 && st.route.kind !== 'category' ? `<a class="xg-open" href="#/category/${g.cat.id}" title="Open this category">${msi('open_in_new')}</a>` : ''}
              ${editable ? `<button type="button" class="xg-edit" data-cat-edit="${g.cat.id}" title="Edit category name and icon">${msi('edit')}<span>Edit</span></button>` : ''}
              <span class="xg-line"></span></div>
            ${shut ? '' : block(g.items)}</section>`;
        }).join('');
      } else body = block(st.items);
      const keepTop = $scroll.scrollTop;
      $scroll.innerHTML = `${head}<div class="xp-items">${body}</div>`;
      $scroll.scrollTop = keepTop;
      syncCheckAll();
    }

    function syncCheckAll() {
      const all = $scroll.querySelector('[data-check-all]');
      if (!all) return;
      const n = selHere().filter((i) => i.key !== st.plain).length;
      all.classList.toggle('on', n > 0 && n === st.items.length);
      all.classList.toggle('some', n > 0 && n < st.items.length);
    }

    function renderStatus() {
      if (st.loading && !st.data) { $status.innerHTML = '<span>Loading…</span>'; return; }
      const here = selHere(), all = sel();
      const bytes = (list) => list.reduce((n, i) => n + (i.size || 0), 0);
      const elsewhere = all.length - here.length;
      $status.innerHTML = `
        <span>${plural(st.items.length, 'item')}</span>
        ${here.length ? `<span class="xs-sel">${plural(here.length, 'item')} selected${bytes(here) ? ` · ${size(bytes(here))}` : ''}</span>` : ''}
        ${elsewhere > 0 ? `<span class="xs-else">+ ${plural(elsewhere, 'item')} selected in other folders <button type="button" data-act="clear-all">Clear</button></span>` : ''}
        <span class="xs-fill"></span>
        ${o.statusExtra ? o.statusExtra(api) : ''}
        <span class="xs-views">${ui('table_rows', 'Details (Ctrl+Shift+4)', prefs.view === 'details' ? 'on' : '', 'data-view="details"')}${ui('grid_view', 'Large icons (Ctrl+Shift+1)', prefs.view === 'large' ? 'on' : '', 'data-view="large"')}</span>`;
    }

    // ---- details pane ----
    function renderPane() {
      if (!prefs.pane) { $pane.innerHTML = ''; $pane._html = ''; return; }
      const here = selHere(), all = sel();
      const items = all.length ? all : [];
      const acts = (list) => commands().filter((c) => c.pane && cmdVisible(c, list))
        .map((c) => `<button type="button" class="btn ${c.primary ? 'primary' : ''}" data-cmd="${c.id}" ${cmdEnabled(c, list) ? '' : 'disabled'}>${msi(c.icon)}${esc(c.paneLabel || L(c, list))}</button>`).join('');
      const close = `<button type="button" class="xb icon-only xpn-close" data-act="pane" title="Close details pane" aria-label="Close details pane">${msi('close')}<span class="lbl">Close</span></button>`;
      let html = '';
      if (items.length === 1) {
        const it = items[0], d = it.d;
        const prop = (k, v) => v === '' || v === null || v === undefined ? '' : `<dt>${k}</dt><dd>${v}</dd>`;
        const preview = it.type === 'file' && d.kind === 'image' && it.size <= THUMB_MAX
          ? `<div class="xpn-preview img"><img src="${o.base}api.php?a=raw&id=${it.id}" alt=""></div>`
          : `<div class="xpn-preview">${iconFor(it, true)}</div>`;
        const cat = it.type === 'folder' ? catById(d.category_id) : null;
        html = `${preview}<h3 class="xpn-title">${esc(it.name)}</h3><div class="xpn-type">${esc(it.typeLabel)}</div>
          <div class="xpn-acts">${acts(items)}</div>
          <dl class="xpn-props">
            ${it.type === 'file' ? prop('Size', `${size(it.size)} <span class="xi-dim">(${it.size.toLocaleString()} bytes)</span>`)
              : prop('Contains', `${plural(d.files, 'file')}${d.folders ? `, ${plural(d.folders, 'folder')}` : ''}`) + prop('Size', d.files ? size(it.size) : '')}
            ${prop(it.type === 'file' ? 'Added' : 'Modified', it.mtime ? esc(BP.dateTime(it.mtime)) : '')}
            ${prop('Location', it.location ? esc(it.location) : (st.data?.trail ? esc(st.data.trail.slice(1).map((t) => t.name).join(' / ') || o.homeName) : ''))}
            ${cat ? prop('Category', `<span class="xi-cat">${msi(cat.icon)}${esc(cat.name)}</span>`) : ''}
            ${it.type === 'file' ? prop('Downloads', d.downloads.toLocaleString()) : ''}
            ${it.type === 'file' ? prop('SHA-256', d.sha256 ? `<span class="xpn-hash"><code>${esc(d.sha256)}</code><button type="button" class="xb icon-only" data-copy="${esc(d.sha256)}" title="Copy checksum" aria-label="Copy checksum">${msi('content_copy')}<span class="lbl">Copy</span></button></span>` : '<span class="xi-dim">Not computed yet</span>') : ''}
          </dl>
          ${d.description ? `<div class="xpn-notes"><h4>${msi('notes')}${it.type === 'folder' ? 'Notes' : 'Description'}</h4><div>${BP.linkify(d.description)}</div></div>` : ''}`;
      } else if (items.length > 1) {
        const bytes = items.reduce((n, i) => n + (i.size || 0), 0);
        const files = items.filter((i) => i.type === 'file').length;
        html = `<div class="xpn-preview stack">${items.slice(0, 3).map((i) => `<span>${iconFor(i, true)}</span>`).join('')}</div>
          <h3 class="xpn-title">${plural(items.length, 'item')} selected</h3>
          <div class="xpn-type">${[files ? plural(files, 'file') : '', items.length - files ? plural(items.length - files, 'folder') : ''].filter(Boolean).join(', ')} · ${size(bytes)}</div>
          ${items.length !== here.length ? `<p class="xpn-hint">${plural(items.length - here.length, 'item')} from other folders included.</p>` : ''}
          <div class="xpn-acts">${acts(items)}</div>
          <ul class="xpn-list">${items.slice(0, 50).map((i) => `<li>${iconFor(i)}<span>${esc(i.name)}</span><small>${i.size ? size(i.size) : ''}</small></li>`).join('')}${items.length > 50 ? `<li class="xi-dim">… and ${items.length - 50} more</li>` : ''}</ul>`;
      } else {
        html = o.paneEmpty ? o.paneEmpty(api) : '';
        html += `<div class="xpn-acts">${acts([])}</div>`;
      }
      const next = `${close}<div class="xpn">${html}</div>`;
      if ($pane._html !== next) { $pane.innerHTML = next; $pane._html = next; }
    }

    function renderInfobars() {
      const bars = [...st.infobars.values()];
      const d = st.data;
      // folder notes, when the details pane (which shows them) is closed
      if (!prefs.pane && d?.folder?.description && st.route.kind === 'folder' && !sel().length) {
        bars.unshift(`<div class="xp-bar note">${msi('notes')}<span><b>Notes:</b> ${esc(d.folder.description.replace(/\s+/g, ' ').slice(0, 180))}${d.folder.description.length > 180 ? '…' : ''}</span><button type="button" class="btn" data-act="pane">Show notes</button></div>`);
      }
      $info.innerHTML = bars.join('');
    }

    // ---------- selection ----------
    function paintSelection() {
      if (st.plain && !st.selected.has(st.plain)) st.plain = null;
      $scroll.querySelectorAll('.xi').forEach((el) => {
        const on = st.selected.has(el.dataset.key);
        el.classList.toggle('on', on);
        el.setAttribute('aria-selected', on);
        el.classList.toggle('ticked', on && el.dataset.key !== st.plain);
        const f = st.focus === el.dataset.key;
        el.classList.toggle('focus', f);
        el.tabIndex = f ? 0 : -1;
      });
      syncCheckAll();
      renderStatus();
      renderCmd();
      renderPane();
      renderInfobars();
      o.onSelect?.(api);
    }
    const byKey = (k) => st.items.find((i) => i.key === k);
    const elOf = (k) => $scroll.querySelector(`.xi[data-key="${CSS.escape(k)}"]`);
    function visibleKeys() { return [...$scroll.querySelectorAll('.xi')].map((e) => e.dataset.key); }

    // Two kinds of selected item, so a plain click never ticks anything:
    //  - plain (st.plain): a click or arrow key highlights one item; commands and the details pane act on it,
    //    but it shows no tick and stays behind when you change folder
    //  - ticked: check box, Ctrl/Shift-click, Ctrl+A, Space or a drag-box; on the public page ticks
    //    carry across folders
    function selectOnly(keys, ticked = keys.length > 1) {
      for (const it of st.items) st.selected.delete(it.key);       // other folders' picks survive (public page)
      keys.forEach((k) => { const it = byKey(k); if (it) st.selected.set(k, it); });
      st.plain = !ticked && keys.length === 1 && st.selected.has(keys[0]) ? keys[0] : null;
    }
    function toggle(k, fromBox = false) {
      const it = byKey(k); if (!it) return;
      const p = st.plain; st.plain = null;
      if (p) {
        if (p === k) { if (!fromBox) st.selected.delete(k); return; }   // its box: tick it · Ctrl-click: deselect
        if (fromBox) st.selected.delete(p);                             // ticking a box drops the highlight
      }
      if (st.selected.has(k)) st.selected.delete(k); else st.selected.set(k, it);
    }
    function rangeTo(k, additive) {
      st.plain = null;
      const keys = visibleKeys();
      const a = keys.indexOf(st.anchor ?? k), b = keys.indexOf(k);
      const [s, e] = a < b ? [a, b] : [b, a];
      if (!additive) selectOnly([]);
      keys.slice(Math.max(0, s), e + 1).forEach((x) => { const it = byKey(x); if (it) st.selected.set(x, it); });
    }
    function setFocus(k, scroll = true) {
      st.focus = k;
      const el = elOf(k);
      if (el) { el.focus({ preventScroll: true }); if (scroll) el.scrollIntoView({ block: 'nearest' }); }
    }
    function selectAll() { st.plain = null; st.items.forEach((it) => st.selected.set(it.key, it)); paintSelection(); }
    function clearHere() { selectOnly([]); paintSelection(); }
    function clearAll() { st.selected.clear(); st.plain = null; paintSelection(); }

    // ---------- actions ----------
    function open(it) {
      if (!it) return;
      if (it.type === 'folder') return go({ kind: 'folder', id: it.id });
      if (o.openFile) return o.openFile(it, api);
    }
    function up() {
      const r = st.route;
      if (r.kind === 'folder' && r.id !== 0) {
        const t = st.data?.trail;
        go({ kind: 'folder', id: t && t.length > 1 ? t[t.length - 2].id : 0 });
      } else if (r.kind === 'search') go({ kind: 'folder', id: r.id });
      else go({ kind: 'folder', id: 0 });
    }
    function setView(v) { prefs.view = v; savePrefs(); root.dataset.layout = v; renderCmd(); renderContent(); renderStatus(); if (st.focus) setFocus(st.focus); }
    function setSort(key, dir) { prefs.sort = { key, dir }; savePrefs(); sortItems(); renderContent(); renderCmd(); }
    function setGroup(g) { prefs.group = g; savePrefs(); renderContent(); }
    function togglePane() { prefs.pane = !prefs.pane; if (!narrow()) savePrefs(); root.classList.toggle('pane-open', prefs.pane); renderCmd(); renderPane(); renderInfobars(); }
    function toggleSide() {
      if (innerWidth <= 900) root.classList.toggle('side-open');
      else root.classList.toggle('side-hidden');
    }

    // ---------- context menu ----------
    function itemMenu(items) {
      const one = items.length === 1 ? items[0] : null;
      const list = commands().filter((c) => c.ctx !== false && !c.sep && cmdVisible(c, items));
      const groups = [];
      if (one) groups.push({ label: one.type === 'folder' ? 'Open' : (o.openLabel?.(one) || 'Open'), icon: one.type === 'folder' ? 'folder_open' : 'open_in_new', bold: true, run: () => open(one) });
      if (one && one.type === 'folder' && st.route.kind !== 'folder') groups.push({ label: 'Open folder location', icon: 'folder_open', run: () => go({ kind: 'folder', id: one.d.parent_id || 0 }) });
      if (one && one.type === 'file' && one.d.folder_id !== undefined && (st.route.kind === 'recent' || st.route.kind === 'search')) groups.push({ label: 'Open file location', icon: 'folder_open', run: () => go({ kind: 'folder', id: one.d.folder_id }) });
      groups.push({ sep: true });
      let lastGroup = null;
      for (const c of list) {
        if (lastGroup !== null && c.group !== lastGroup) groups.push({ sep: true });
        lastGroup = c.group ?? null;
        groups.push({ label: c.ctxLabel || L(c, items), icon: c.icon, kbd: c.kbd, danger: c.danger, disabled: !cmdEnabled(c, items), run: () => runCmd(c, items) });
      }
      groups.push({ sep: true }, { label: 'Select all', icon: 'select_all', kbd: 'Ctrl+A', run: selectAll });
      return groups;
    }
    function bgMenu() {
      const list = commands().filter((c) => c.bg && cmdVisible(c, []));
      return [
        { label: 'View', icon: VIEWS.find((v) => v.id === prefs.view).icon, sub: viewMenu() },
        { label: 'Sort by', icon: 'sort', sub: sortMenu(false) },
        { label: 'Group by', icon: 'workspaces', sub: groupMenu() },
        { sep: true },
        { label: 'Refresh', icon: 'refresh', kbd: 'F5', run: refresh },
        { sep: true },
        ...list.map((c) => ({ label: c.ctxLabel || L(c, []), icon: c.icon, kbd: c.kbd, disabled: !cmdEnabled(c, []), run: () => runCmd(c, []) })),
        { sep: true },
        { label: 'Select all', icon: 'select_all', kbd: 'Ctrl+A', run: selectAll },
        { label: 'Details pane', checked: !!prefs.pane, run: togglePane },
      ];
    }

    // ---------- events: toolbar / address / tree ----------
    root.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (a) {
        const act = a.dataset.act;
        if (act === 'back') history.back();
        else if (act === 'forward') history.forward();
        else if (act === 'up') up();
        else if (act === 'refresh') refresh();
        else if (act === 'home') go({ kind: 'folder', id: 0 });
        else if (act === 'side') toggleSide();
        else if (act === 'pane') togglePane();
        else if (act === 'clear-all') clearAll();
        else if (act === 'view-menu') BP.menu(viewMenu(), null, { anchor: a });
        else if (act === 'sort-menu') BP.menu(sortMenu(), null, { anchor: a });
        else if (act === 'cat-new') o.onCategoryEdit?.(null);
        return;
      }
      const c = e.target.closest('[data-cmd]');
      if (c) {
        const cmd = commands().find((x) => x.id === c.dataset.cmd);
        if (!cmd) return;
        if (cmd.menu) return BP.menu(cmd.menu(sel(), api), null, { anchor: c });
        return runCmd(cmd);
      }
      const v = e.target.closest('[data-view]');
      if (v) return setView(v.dataset.view);
      const ce = e.target.closest('[data-cat-edit]');
      if (ce) { e.preventDefault(); e.stopPropagation(); return o.onCategoryEdit?.(catById(+ce.dataset.catEdit)); }
      const cp = e.target.closest('[data-copy]');
      if (cp) return BP.copy(cp.dataset.copy, 'Copied');
      if (e.target.closest('.xp-scrim')) { root.classList.remove('side-open'); if (innerWidth <= 1100 && prefs.pane) togglePane(); }
    });

    $addr.addEventListener('click', (e) => {
      const ch = e.target.closest('[data-chev]');
      if (!ch) return;
      const id = +ch.dataset.chev;
      const kids = st.tree.filter((f) => f.parent_id === id);
      const cur = st.data?.trail?.map((t) => t.id) || [];
      BP.menu(kids.map((f) => ({ label: f.name, icon: 'folder', bold: cur.includes(f.id), run: () => go({ kind: 'folder', id: f.id }) })), null, { anchor: ch });
    });

    $tree.addEventListener('click', (e) => {
      const tw = e.target.closest('[data-tw]');
      if (tw) {
        e.preventDefault();
        const id = +tw.dataset.tw;
        if (id === 0) prefs.homeShut = !prefs.homeShut;
        else if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
        prefs.expanded = [...expanded]; savePrefs();
        return renderTree();
      }
      const row = e.target.closest('[data-folder]');
      if (row) go({ kind: 'folder', id: +row.dataset.folder });
      if (innerWidth <= 900 && e.target.closest('.xt-row')) root.classList.remove('side-open');
    });
    $tree.addEventListener('dblclick', (e) => {
      const row = e.target.closest('[data-folder]');
      if (!row) return;
      const id = +row.dataset.folder;
      if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
      prefs.expanded = [...expanded]; savePrefs(); renderTree();
    });
    $tree.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.xt-row');
      if (!row) return;
      e.preventDefault();
      if (row.dataset.cat && o.admin) {
        const c = catById(+row.dataset.cat);
        return BP.menu([
          { label: 'Open', icon: 'folder_open', bold: true, run: () => go({ kind: 'category', id: c.id }) },
          { sep: true },
          { label: 'Edit name and icon…', icon: 'edit', run: () => o.onCategoryEdit?.(c) },
          { label: 'New category…', icon: 'add', run: () => o.onCategoryEdit?.(null) },
          { sep: true },
          { label: 'Delete category', icon: 'delete', danger: true, run: () => o.onCategoryDelete?.(c) },
        ], { x: e.clientX, y: e.clientY });
      }
      const fid = row.dataset.folder;
      if (fid) {
        const f = st.tree.find((x) => x.id === +fid);
        return BP.menu([
          { label: 'Open', icon: 'folder_open', bold: true, run: () => go({ kind: 'folder', id: f.id }) },
          { label: expanded.has(f.id) ? 'Collapse' : 'Expand', icon: 'expand_more', disabled: !f.kids, run: () => { if (expanded.has(f.id)) expanded.delete(f.id); else expanded.add(f.id); prefs.expanded = [...expanded]; savePrefs(); renderTree(); } },
          ...(o.treeMenu ? o.treeMenu(f, api) : []),
        ], { x: e.clientX, y: e.clientY });
      }
    });

    // ---------- events: search ----------
    let sTimer;
    $search.addEventListener('input', () => {
      clearTimeout(sTimer);
      const q = $search.value.trim();
      sTimer = setTimeout(() => {
        const scope = st.route.kind === 'search' ? st.route.id : (realFolder() ?? 0);
        if (q.length < 2) { if (st.route.kind === 'search') go({ kind: 'folder', id: st.route.id }); return; }
        const r = { kind: 'search', id: scope, q };
        if (st.route.kind === 'search') { history.replaceState(null, '', routeHash(r)); st.hist[st.histAt] = routeHash(r); load(); }
        else go(r);
      }, 260);
    });
    $search.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { $search.value = ''; if (st.route.kind === 'search') go({ kind: 'folder', id: st.route.id }); $scroll.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); const k = st.items[0]?.key; if (k) { setFocus(k); } }
    });

    // ---------- events: items (mouse) ----------
    let touchLike = false, suppressClick = false;
    $scroll.addEventListener('pointerdown', (e) => { touchLike = e.pointerType === 'touch' || e.pointerType === 'pen'; }, true);

    $scroll.addEventListener('click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      const s = e.target.closest('[data-sort]');
      if (s && !e.target.closest('[data-resize]') && !e.target.closest('[data-check-all]')) {
        const k = s.dataset.sort;
        return setSort(k, prefs.sort.key === k ? (prefs.sort.dir === 'asc' ? 'desc' : 'asc') : (['name', 'type', 'location'].includes(k) ? 'asc' : 'desc'));
      }
      if (e.target.closest('[data-check-all]')) {
        if (selHere().length === st.items.length) clearHere(); else selectAll();
        return;
      }
      const gt = e.target.closest('[data-group-toggle]');
      if (gt) {
        const id = gt.dataset.groupToggle;
        if (collapsedGroups.has(id)) collapsedGroups.delete(id); else collapsedGroups.add(id);
        prefs.collapsed = [...collapsedGroups]; savePrefs();
        return renderContent();
      }
      if (e.target.closest('a, button')) return;
      const el = e.target.closest('.xi');
      if (!el) { if (!e.ctrlKey && !e.metaKey && !e.target.closest('.xd-head')) clearHere(); return; }
      const k = el.dataset.key;
      if (e.target.closest('[data-check]')) { toggle(k, true); st.anchor = k; }
      else if (touchLike && !selHere().length) return open(byKey(k));      // tap opens, like a phone file manager
      else if (touchLike) { toggle(k, true); st.anchor = k; }
      else if (e.shiftKey) rangeTo(k, e.ctrlKey || e.metaKey);
      else if (e.ctrlKey || e.metaKey) { toggle(k); st.anchor = k; }
      else { selectOnly([k]); st.anchor = k; }
      st.focus = k;
      paintSelection();
      elOf(k)?.focus({ preventScroll: true });
    });
    $scroll.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-check], .xd-head, input')) return;
      const el = e.target.closest('.xi');
      if (el) open(byKey(el.dataset.key));
    });
    $scroll.addEventListener('contextmenu', (e) => {
      if (e.target.closest('input')) return;
      e.preventDefault();
      const el = e.target.closest('.xi');
      if (el) {
        const k = el.dataset.key;
        if (!st.selected.has(k)) { selectOnly([k]); st.anchor = k; }
        st.focus = k;
        paintSelection();
        BP.menu(itemMenu(selHere().length ? selHere() : [byKey(k)]), { x: e.clientX, y: e.clientY }, { onClose: () => elOf(k)?.focus() });
      } else BP.menu(bgMenu(), { x: e.clientX, y: e.clientY });
    });

    // rubber-band selection (drag on empty space)
    let band = null;
    $scroll.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.pointerType !== 'mouse' || e.target.closest('.xi, .xd-head, .xg-head, button, a, input')) return;
      const box = $scroll.getBoundingClientRect();
      if (e.clientX > box.left + $scroll.clientWidth) return;   // the scrollbar
      const start = { x: e.clientX - box.left + $scroll.scrollLeft, y: e.clientY - box.top + $scroll.scrollTop };
      const base = (e.ctrlKey || e.metaKey) ? new Set(selHere().map((i) => i.key)) : new Set();
      band = { start, base, el: null, moved: false, id: e.pointerId };
      $scroll.setPointerCapture(e.pointerId);
    });
    $scroll.addEventListener('pointermove', (e) => {
      if (!band || e.pointerId !== band.id) return;
      const box = $scroll.getBoundingClientRect();
      const cur = { x: e.clientX - box.left + $scroll.scrollLeft, y: e.clientY - box.top + $scroll.scrollTop };
      if (!band.moved && Math.hypot(cur.x - band.start.x, cur.y - band.start.y) < 5) return;
      if (!band.moved) { band.moved = true; band.el = document.createElement('div'); band.el.className = 'xp-band'; $scroll.appendChild(band.el); }
      // auto-scroll near the edges
      if (e.clientY > box.bottom - 24) $scroll.scrollTop += 16; else if (e.clientY < box.top + 24) $scroll.scrollTop -= 16;
      const x1 = Math.min(cur.x, band.start.x), y1 = Math.min(cur.y, band.start.y);
      const x2 = Math.max(cur.x, band.start.x), y2 = Math.max(cur.y, band.start.y);
      Object.assign(band.el.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
      const hit = new Set(band.base);
      $scroll.querySelectorAll('.xi').forEach((el) => {
        const r = el.getBoundingClientRect();
        const ex1 = r.left - box.left + $scroll.scrollLeft, ey1 = r.top - box.top + $scroll.scrollTop;
        if (ex1 < x2 && ex1 + r.width > x1 && ey1 < y2 && ey1 + r.height > y1) {
          if (band.base.has(el.dataset.key)) hit.delete(el.dataset.key); else hit.add(el.dataset.key);
        }
      });
      selectOnly([...hit], true);
      paintSelectionLight();
    });
    const endBand = (e) => {
      if (!band || e.pointerId !== band.id) return;
      if (band.moved) { band.el?.remove(); suppressClick = true; setTimeout(() => (suppressClick = false), 0); paintSelection(); }
      band = null;
    };
    $scroll.addEventListener('pointerup', endBand);
    $scroll.addEventListener('pointercancel', endBand);
    function paintSelectionLight() {
      $scroll.querySelectorAll('.xi').forEach((el) => {
        const on = st.selected.has(el.dataset.key);
        el.classList.toggle('on', on);
        el.setAttribute('aria-selected', on);
        el.classList.toggle('ticked', on && el.dataset.key !== st.plain);
      });
      renderStatus();
    }

    // column resizing (details view)
    $scroll.addEventListener('pointerdown', (e) => {
      const h = e.target.closest('[data-resize]');
      if (!h) return;
      e.preventDefault(); e.stopPropagation();
      const id = h.dataset.resize;
      const col = columns().find((c) => c.id === id);
      const x0 = e.clientX, w0 = col.w;
      const move = (ev) => {
        prefs.cols[id] = Math.max(id === 'name' ? 160 : 70, Math.min(800, w0 + ev.clientX - x0));
        const cols = columns();
        root.style.setProperty('--xd-cols', cols.map((c, i) => i === 0 ? `minmax(${c.w}px, 1fr)` : `${c.w}px`).join(' '));
        root.style.setProperty('--xd-min', `${cols.reduce((n, c) => n + c.w, 0) + 24}px`);
      };
      const upH = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', upH); savePrefs(); suppressClick = true; setTimeout(() => (suppressClick = false), 0); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', upH);
    }, true);
    $scroll.addEventListener('dblclick', (e) => {     // double-click a column edge: reset width
      const h = e.target.closest('[data-resize]');
      if (h) { delete prefs.cols[h.dataset.resize]; savePrefs(); renderContent(); }
    }, true);

    // navigation-pane width
    $('.xp-split').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const x0 = e.clientX, w0 = prefs.side;
      const move = (ev) => { prefs.side = Math.max(170, Math.min(460, w0 + ev.clientX - x0)); root.style.setProperty('--side-w', `${prefs.side}px`); };
      const upH = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', upH); savePrefs(); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', upH);
    });

    // ---------- keyboard ----------
    let typeBuf = '', typeT;
    function neighbour(k, dir) {
      const keys = visibleKeys();
      if (!keys.length) return null;
      if (!k || !keys.includes(k)) return keys[0];
      const i = keys.indexOf(k);
      if (prefs.view === 'details') return keys[Math.max(0, Math.min(keys.length - 1, i + (dir === 'down' || dir === 'right' ? 1 : -1)))];
      if (prefs.view === 'list' && (dir === 'up' || dir === 'down')) return keys[Math.max(0, Math.min(keys.length - 1, i + (dir === 'down' ? 1 : -1)))];
      // spatial: nearest item in that direction
      const r0 = elOf(k).getBoundingClientRect();
      const c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
      let best = null, bestD = Infinity;
      for (const key of keys) {
        if (key === k) continue;
        const r = elOf(key).getBoundingClientRect();
        const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const dx = c.x - c0.x, dy = c.y - c0.y;
        const ok = dir === 'right' ? dx > 4 && Math.abs(dy) < r0.height / 2 : dir === 'left' ? dx < -4 && Math.abs(dy) < r0.height / 2
          : dir === 'down' ? dy > 4 : dy < -4;
        if (!ok) continue;
        const d = dir === 'up' || dir === 'down' ? Math.abs(dy) * 1 + Math.abs(dx) * 3 : Math.abs(dx);
        if (d < bestD) { bestD = d; best = key; }
      }
      if (!best && (dir === 'right' || dir === 'left')) return keys[Math.max(0, Math.min(keys.length - 1, i + (dir === 'right' ? 1 : -1)))];
      return best || k;
    }

    document.addEventListener('keydown', (e) => {
      // page-wide, like Explorer, but never while a dialog or menu is open or outside this window
      if (e.defaultPrevented || document.querySelector('.modal') || e.target.closest?.('.menu')) return;
      if (e.target !== document.body && !root.contains(e.target)) return;
      if (e.target.closest('input, textarea, select') && e.target !== $scroll) {
        if ((e.ctrlKey && e.key.toLowerCase() === 'f') || e.key === 'F3') { e.preventDefault(); $search.focus(); $search.select(); }
        return;
      }
      const k = e.key, ctrl = e.ctrlKey || e.metaKey;
      if ((ctrl && k.toLowerCase() === 'f') || k === 'F3') { e.preventDefault(); $search.focus(); $search.select(); return; }
      if (k === 'F5' || (ctrl && k.toLowerCase() === 'r')) { e.preventDefault(); refresh(); return; }
      if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); history.back(); return; }
      if (e.altKey && k === 'ArrowRight') { e.preventDefault(); history.forward(); return; }
      if ((e.altKey && k === 'ArrowUp') || (k === 'Backspace' && !e.target.closest('input'))) { e.preventDefault(); up(); return; }
      if (e.altKey && e.shiftKey && k.toLowerCase() === 'p') { e.preventDefault(); togglePane(); return; }
      if (ctrl && e.shiftKey && /^[1-4]$/.test(k)) { e.preventDefault(); setView(VIEWS[+k - 1].id); return; }
      const inItems = !!e.target.closest('.xp-scroll') || e.target === document.body;
      if (!inItems) return;
      if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); selectAll(); return; }
      if (k === 'Escape') { if (selHere().length) { e.preventDefault(); clearHere(); } return; }
      const dirs = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' };
      if (dirs[k] || k === 'Home' || k === 'End') {
        e.preventDefault();
        const keys = visibleKeys();
        const next = k === 'Home' ? keys[0] : k === 'End' ? keys[keys.length - 1] : neighbour(st.focus, dirs[k]);
        if (!next) return;
        if (e.shiftKey) rangeTo(next, ctrl);
        else if (!ctrl) { selectOnly([next]); st.anchor = next; }
        setFocus(next);
        paintSelection();
        return;
      }
      if (k === ' ' && st.focus) { e.preventDefault(); toggle(st.focus, true); st.anchor = st.focus; paintSelection(); return; }
      if (k === 'Enter') {
        e.preventDefault();
        const s = selHere();
        if (s.length === 1) open(s[0]);
        else if (!s.length && st.focus) open(byKey(st.focus));
        else if (s.length > 1) { const c = commands().find((x) => x.id === o.enterMulti); if (c) runCmd(c, s); }
        return;
      }
      if (k === 'ContextMenu' || (e.shiftKey && k === 'F10')) {
        e.preventDefault();
        const el = st.focus ? elOf(st.focus) : null;
        const r = (el || $scroll).getBoundingClientRect();
        if (el) { if (!st.selected.has(st.focus)) { selectOnly([st.focus]); paintSelection(); } BP.menu(itemMenu(selHere()), { x: r.left + 24, y: r.top + r.height / 2 }, { onClose: () => el.focus() }); }
        else BP.menu(bgMenu(), { x: r.left + 40, y: r.top + 40 });
        return;
      }
      // host shortcuts (Delete, F2, Ctrl+Shift+N, …)
      for (const c of commands()) {
        if (c.keys && c.keys(e) && cmdVisible(c, selHere()) && cmdEnabled(c, selHere())) { e.preventDefault(); runCmd(c, selHere()); return; }
      }
      // type-ahead: jump to the first item starting with the typed letters
      if (k.length === 1 && !ctrl && !e.altKey && /\S/.test(k)) {
        typeBuf += k.toLowerCase();
        clearTimeout(typeT); typeT = setTimeout(() => (typeBuf = ''), 700);
        const keys = visibleKeys();
        const hit = keys.find((x) => byKey(x)?.name.toLowerCase().startsWith(typeBuf));
        if (hit) { selectOnly([hit]); st.anchor = hit; setFocus(hit); paintSelection(); }
      }
    });
    $scroll.addEventListener('focus', () => {
      if (!st.focus && st.items.length) { st.focus = (selHere()[0] || st.items[0]).key; paintSelection(); setFocus(st.focus, false); }
    });

    // ---------- drag and drop (admin: move into folders) ----------
    if (o.admin && o.onMove) {
      const TYPE = 'application/x-bp-items';
      let dragKeys = null;
      $scroll.addEventListener('dragstart', (e) => {
        const el = e.target.closest('.xi');
        if (!el) return;
        const k = el.dataset.key;
        if (!st.selected.has(k)) { selectOnly([k]); paintSelection(); }
        dragKeys = selHere().map((i) => ({ type: i.type, id: i.id }));
        e.dataTransfer.setData(TYPE, JSON.stringify(dragKeys));
        e.dataTransfer.effectAllowed = 'move';
        const ghost = document.createElement('div');
        ghost.className = 'xp-ghost';
        ghost.textContent = dragKeys.length === 1 ? byKey(k).name : `${dragKeys.length} items`;
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost, -12, -8);
        setTimeout(() => ghost.remove(), 0);
      });
      root.addEventListener('dragend', () => { dragKeys = null; root.querySelectorAll('.drop-on').forEach((x) => x.classList.remove('drop-on')); });
      const target = (e) => {
        const t = e.target.closest('[data-drop-folder]');
        if (!t || !dragKeys || ![...e.dataTransfer.types].includes(TYPE)) return null;
        const id = +t.dataset.dropFolder;
        if (dragKeys.some((r) => r.type === 'folder' && r.id === id)) return null;
        return { el: t, id };
      };
      root.addEventListener('dragover', (e) => {
        const t = target(e);
        root.querySelectorAll('.drop-on').forEach((x) => x !== t?.el && x.classList.remove('drop-on'));
        if (!t) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        t.el.classList.add('drop-on');
      });
      root.addEventListener('drop', (e) => {
        const t = target(e);
        if (!t) return;
        e.preventDefault();
        e.stopPropagation();
        t.el.classList.remove('drop-on');
        o.onMove(dragKeys, t.id, api);
        dragKeys = null;
      });
    }

    // ---------- inline rename (F2) ----------
    function startRename(it) {
      const el = elOf(it.key);
      const nameEl = el?.querySelector('.xi-name');
      if (!nameEl) return;
      const input = document.createElement('input');
      input.className = 'xi-rename';
      input.value = it.name;
      input.setAttribute('aria-label', 'New name');
      nameEl.replaceWith(input);
      el.draggable = false;
      input.focus();
      const dot = it.type === 'file' ? it.name.lastIndexOf('.') : -1;
      input.setSelectionRange(0, dot > 0 ? dot : it.name.length);   // like Explorer: the extension stays unselected
      let done = false;
      const finish = async (commit) => {
        if (done) return;
        done = true;
        const v = input.value.trim();
        if (commit && v && v !== it.name) {
          try { await o.onRename(it, v, api); } catch (err) { BP.toast(err.message); }
          await refresh();
          const again = elOf(it.key); if (again) { st.focus = it.key; again.focus(); }
        } else { renderContent(); elOf(it.key)?.focus(); }
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      });
      input.addEventListener('blur', () => finish(true));
      input.addEventListener('click', (e) => e.stopPropagation());
      input.addEventListener('dblclick', (e) => e.stopPropagation());
    }

    async function refresh() { await Promise.all([loadTree(), load()]); }

    // ---------- public handle ----------
    const api = {
      get route() { return st.route; },
      get data() { return st.data; },
      get items() { return st.items; },
      get categories() { return st.categories; },
      get tree() { return st.tree; },
      get prefs() { return prefs; },
      folderId: realFolder,
      selection: sel,
      selectionHere: selHere,
      clearSelection: clearAll,
      selectKeys: (keys) => { selectOnly(keys); paintSelection(); },
      open, go, refresh, reload: load, reloadTree: loadTree, startRename, togglePane, up,
      setCategories(c) { st.categories = c; renderTree(); renderContent(); },
      setInfobar(id, html) { if (html) st.infobars.set(id, html); else st.infobars.delete(id); renderInfobars(); },
      setSideFoot(html) { $('.xp-side-foot').innerHTML = html; },
      sideFoot: () => $('.xp-side-foot'),
      repaint: () => { renderCmd(); renderPane(); renderStatus(); },
      catById,
    };

    window.addEventListener('hashchange', load);
    window.addEventListener('resize', () => { if (innerWidth > 900) root.classList.remove('side-open'); });
    loadTree();
    load();
    return api;
  };
})();
