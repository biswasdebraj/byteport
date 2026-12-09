/* IIT Kharagpur Software Repository: public page (Explorer host) */
(function () {
  'use strict';
  const { esc, size, msi } = BP;
  const CFG = window.BP_CONFIG;
  const SITE = CFG.url;
  const plural = (n, w) => `${Number(n).toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

  const files = (items) => items.filter((i) => i.type === 'file');
  const single = (items) => items.length === 1 ? items[0] : null;
  const singleFile = (items) => single(items)?.type === 'file' ? items[0] : null;

  function download(items, xp) {
    if (!items.length) {
      // nothing selected: the whole folder (or the whole repository at Home)
      const id = xp.folderId();
      if (id === null) return;
      location.href = `api.php?a=zip&folder=${id}`;
      return BP.toast('Your ZIP download is starting…');
    }
    const f = singleFile(items);
    if (f) { location.href = BP.dlPath(f.d); return; }
    BP.zipDownload(items);
  }

  const commands = [
    { id: 'download', icon: 'download', primary: true, pane: true, group: 'dl',
      label: (items) => !items.length ? 'Download folder' : items.length === 1 && items[0].type === 'file' ? 'Download' : 'Download as ZIP',
      title: 'Download the selection. Several items, or a folder, download as one ZIP; with nothing selected, the whole folder.',
      when: (items, xp) => items.length > 0 || (xp.folderId() > 0 && (xp.data?.here?.files || 0) > 0),
      run: download,
      enabled: () => true },
    { id: 'preview', label: 'Preview', icon: 'visibility', pane: true, group: 'open',
      when: (items) => !!singleFile(items) && singleFile(items).d.kind !== 'none',
      run: (items) => BP.preview(items[0].d, '') },
    { sep: true },
    { id: 'copylink', label: 'Copy link', icon: 'link', pane: true, group: 'share',
      when: (items) => !!singleFile(items),
      run: (items) => BP.copy(SITE + BP.dlPath(items[0].d), 'Download link copied') },
    { id: 'props', label: 'Properties', icon: 'info', pane: false, group: 'share', kbd: 'Alt+Enter',
      title: 'Checksum, direct link, wget command and QR code',
      when: (items) => !!singleFile(items),
      keys: (e) => e.altKey && e.key === 'Enter',
      run: (items) => BP.showInfo(items[0].d, '', SITE) },
    { id: 'qr', label: 'QR code', icon: 'qr_code_2', bar: false, pane: true, group: 'share',
      when: (items) => !!singleFile(items),
      run: (items) => BP.showQR(items[0].name, SITE + BP.dlPath(items[0].d), 'Scan with a phone on the campus network to download this file.') },
    { sep: true },
    { id: 'clear', label: 'Clear selection', icon: 'deselect', ctx: false, pane: true, group: 'sel',
      when: (items) => items.length > 1,
      run: (items, xp) => xp.clearSelection() },
  ];

  const xp = BP.Explorer(document.getElementById('explorer'), {
    scope: 'public',
    base: '',
    homeName: CFG.home,
    persistSelection: true,
    themeButton: true,
    commands,
    enterMulti: 'download',
    api: {
      list: (id) => BP.getJSON(`api.php?a=list&folder=${id}`),
      tree: () => BP.getJSON('api.php?a=tree'),
      recent: () => BP.getJSON('api.php?a=recent'),
      search: (q, folder) => BP.getJSON(`api.php?a=search&folder=${folder}&q=${encodeURIComponent(q)}`),
    },
    openLabel: (it) => it.d.kind !== 'none' ? 'Open preview' : 'Download',
    openFile: (it) => {
      if (it.d.kind !== 'none') BP.preview(it.d, '');
      else location.href = BP.dlPath(it.d);
    },
    paneEmpty: (x) => {
      const d = x.data, r = x.route;
      if (!d) return '';
      if (r.kind === 'folder' && r.id === 0) {
        const t = d.totals || {};
        return `${CFG.logo ? `<div class="xpn-preview home"><img src="${esc(CFG.logo)}" alt="" onerror="this.parentNode.remove()"></div>` : ''}
          <h3 class="xpn-title">${esc(CFG.title)}</h3><div class="xpn-type">${esc(CFG.org)}</div>
          <dl class="xpn-props"><dt>Files</dt><dd>${(t.files || 0).toLocaleString()}</dd><dt>Total size</dt><dd>${size(t.size || 0)}</dd>
            ${t.updated_at ? `<dt>Last update</dt><dd>${esc(BP.dateTime(t.updated_at))}</dd>` : ''}</dl>
          <div class="xpn-tips"><h4>${msi('info')}How to use</h4><ul>
            <li>Double-click a folder to open it; double-click a file to preview or download it.</li>
            <li>Ctrl- or Shift-click (or tick the boxes) to pick several items, even from different folders, then <b>Download</b> them as one ZIP.</li>
            <li>Right-click anything for more options. Change the layout under <b>View</b>.</li></ul></div>`;
      }
      if (r.kind === 'folder') {
        const f = d.folder, t = d.here || {};
        return `<div class="xpn-preview">${BP.folderSvg(true)}</div><h3 class="xpn-title">${esc(f.name)}</h3><div class="xpn-type">${BP.FOLDER_TYPE}</div>
          <dl class="xpn-props"><dt>Contains</dt><dd>${plural(t.files || 0, 'file')}</dd><dt>Size</dt><dd>${size(t.size || 0)}</dd>
            ${f.category ? `<dt>Category</dt><dd><a class="xi-cat" href="#/category/${f.category.id}">${msi(f.category.icon)}${esc(f.category.name)}</a></dd>` : ''}</dl>
          ${f.description ? `<div class="xpn-notes"><h4>${msi('notes')}Notes</h4><div>${BP.linkify(f.description)}</div></div>` : ''}`;
      }
      if (r.kind === 'category') {
        const c = r.id === 0 ? { name: 'Uncategorised', icon: 'apps' } : x.catById(r.id);
        return `<div class="xpn-preview"><span class="xpn-cat">${msi(c?.icon || 'category')}</span></div>
          <h3 class="xpn-title">${esc(c?.name || 'Category')}</h3><div class="xpn-type">Category · ${plural(x.items.length, 'folder')}</div>`;
      }
      if (r.kind === 'recent') return `<div class="xpn-preview"><span class="xpn-cat">${msi('schedule')}</span></div><h3 class="xpn-title">Recent</h3><div class="xpn-type">The newest files in the repository</div>`;
      return `<div class="xpn-preview"><span class="xpn-cat">${msi('search')}</span></div><h3 class="xpn-title">Search</h3><div class="xpn-type">${plural(x.items.length, 'result')} for “${esc(r.q)}”</div>`;
    },
  });

  document.getElementById('site-qr')?.addEventListener('click', () =>
    BP.showQR('Open on your phone', SITE, 'Scan with your phone camera while connected to the campus network.'));
  window.BP_XP = xp;
})();
