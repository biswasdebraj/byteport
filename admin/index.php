<?php
declare(strict_types=1);
require __DIR__ . '/_auth.php';
require __DIR__ . '/../lib/layout.php';

$mode = !admin_has_password() ? 'setup' : (!admin_logged_in() ? 'login' : 'app');
$site = site();
$v    = (string)max(array_map('filemtime', glob(__DIR__ . '/../assets/*.{js,css}', GLOB_BRACE)));

layout_head($site['title'] . ' · Admin', '../', $v, ['assets/explorer.css', 'assets/admin.css']);
?>
<body class="<?= $mode ?><?= $mode === 'app' ? ' app' : '' ?>">

<?php if ($mode !== 'app'): ?>
  <div class="auth">
    <form class="auth-card" id="auth-form" data-mode="<?= $mode ?>">
      <div class="auth-head">
        <?= logo_img_dark('../') ?>
        <div><strong><?= h($site['title']) ?></strong><span><?= h($site['org']) ?></span></div>
      </div>
      <div class="auth-body">
        <?php if ($mode === 'setup'): ?>
          <h1>Set the administrator password</h1>
          <p class="lead">You'll need it to publish and manage software. The admin panel only opens on this computer.</p>
          <div class="field"><label for="pw">New password</label><input id="pw" name="password" type="password" minlength="6" required autofocus autocomplete="new-password"></div>
          <div class="field"><label for="pw2">Repeat password</label><input id="pw2" type="password" minlength="6" required autocomplete="new-password"></div>
        <?php else: ?>
          <h1>Administrator sign-in</h1>
          <p class="lead">Enter the admin password to manage the repository.</p>
          <div class="field"><label for="pw">Password</label><input id="pw" name="password" type="password" required autofocus autocomplete="current-password"></div>
        <?php endif; ?>
        <p class="error-text" id="auth-error"></p>
        <button class="btn primary block" type="submit"><?= $mode === 'setup' ? 'Save password' : 'Sign in' ?></button>
      </div>
    </form>
  </div>
  <script>
    document.getElementById('auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget, err = document.getElementById('auth-error');
      const pw = form.querySelector('#pw').value;
      if (form.dataset.mode === 'setup' && pw !== form.querySelector('#pw2').value) {
        err.textContent = 'The passwords do not match.';
        return;
      }
      const r = await fetch('api.php?a=' + form.dataset.mode, { method: 'POST', body: new URLSearchParams({ password: pw }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) location.reload();
      else err.textContent = d.error || 'Something went wrong.';
    });
  </script>

<?php else: ?>
<?php layout_boot('../'); ?>
<?php layout_masthead('../', true, '
      <a class="btn ghost" href="../" target="_blank" rel="noopener" id="public-link"></a>
      <button class="btn ghost" id="btn-categories"></button>
      <button class="btn ghost" id="btn-settings"></button>
      <button class="btn ghost" id="btn-password"></button>
      <button class="btn ghost" id="btn-logout"></button>'); ?>

  <main class="xp-host">
    <div id="explorer"></div>
    <input type="file" id="pick-files" multiple hidden>
    <input type="file" id="pick-folder" webkitdirectory multiple hidden>
  </main>

<?php layout_footer(false, '../'); ?>

  <div class="dropzone" id="dropzone" hidden><div>Drop to upload into <strong id="drop-target"></strong></div></div>

  <aside class="uploads" id="uploads" hidden>
    <div class="uploads-head">
      <strong id="up-title">Uploads</strong>
      <span class="summary" id="up-sub"></span>
      <div class="spacer"></div>
      <button class="btn icon-btn" id="up-toggle" title="Pause all"></button>
      <button class="btn icon-btn" id="up-close" title="Clear finished"></button>
    </div>
    <div class="uploads-bar"><span id="up-bar"></span></div>
    <ul class="uploads-list" id="up-list"></ul>
  </aside>

  <script>window.BP_CONFIG = { csrf: <?= json_encode($_SESSION['csrf']) ?>, chunk: <?= BP_CHUNK_SIZE ?>, url: <?= json_encode(lan_base_url()) ?>,
    icons: <?= json_encode(cat_icons()) ?>, defaultIcon: <?= json_encode(BP_DEFAULT_CAT_ICON) ?>,
    title: <?= json_encode($site['title']) ?>, org: <?= json_encode($site['org']) ?>, logo: <?= json_encode(logo_url('../')) ?> };</script>
  <script src="../assets/vendor/qrcode.js"></script>
  <script src="../assets/common.js?v=<?= $v ?>"></script>
  <script src="../assets/explorer.js?v=<?= $v ?>"></script>
  <script src="../assets/admin.js?v=<?= $v ?>"></script>
<?php endif; ?>
</body>
</html>
