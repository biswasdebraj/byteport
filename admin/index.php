<?php
declare(strict_types=1);
require __DIR__ . '/_auth.php';
require __DIR__ . '/../lib/layout.php';

$resetToken = isset($_GET['reset']) ? (string)$_GET['reset'] : null;
$resetFor   = $resetToken !== null ? admin_by_token($resetToken) : null;
$mode = $resetToken !== null ? 'reset' : (admin_count() === 0 ? 'setup' : (!admin_logged_in() ? 'login' : 'app'));
$me   = admin_current();
if ($resetToken !== null) {
    header('Referrer-Policy: no-referrer'); // the token never leaves in a Referer header
}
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
          <h1>Create the administrator account</h1>
          <p class="lead">You'll use it to publish and manage files. You can add more administrators later. The admin panel only opens on this computer.</p>
          <div class="field"><label for="f-name">Your name</label><input id="f-name" name="name" required maxlength="80" autofocus autocomplete="name"></div>
          <div class="field"><label for="f-user">User name</label><input id="f-user" name="username" required pattern="[A-Za-z0-9._\-]{3,32}" maxlength="32" autocomplete="username" value="admin"></div>
          <div class="field"><label for="f-email">Email <span class="opt">(for password reset)</span></label><input id="f-email" name="email" type="email" maxlength="160" autocomplete="email"></div>
          <div class="field"><label for="pw">Password</label><input id="pw" name="password" type="password" minlength="<?= BP_MIN_PASSWORD ?>" required autocomplete="new-password"></div>
          <div class="field"><label for="pw2">Repeat password</label><input id="pw2" type="password" minlength="<?= BP_MIN_PASSWORD ?>" required autocomplete="new-password"></div>
          <p class="error-text" data-err></p>
          <button class="btn primary block" type="submit">Create account</button>
        <?php elseif ($mode === 'reset' && $resetFor): ?>
          <h1><?= $resetFor['password'] === '' ? 'Choose your password' : 'Choose a new password' ?></h1>
          <p class="lead">For <strong><?= h($resetFor['name']) ?></strong> (user name <strong><?= h($resetFor['username']) ?></strong>). You'll be signed in afterwards.</p>
          <input type="hidden" name="token" value="<?= h($resetToken) ?>">
          <input type="text" name="username" value="<?= h($resetFor['username']) ?>" autocomplete="username" hidden>
          <div class="field"><label for="pw">New password</label><input id="pw" name="password" type="password" minlength="<?= BP_MIN_PASSWORD ?>" required autofocus autocomplete="new-password"></div>
          <div class="field"><label for="pw2">Repeat password</label><input id="pw2" type="password" minlength="<?= BP_MIN_PASSWORD ?>" required autocomplete="new-password"></div>
          <p class="error-text" data-err></p>
          <button class="btn primary block" type="submit">Save password</button>
        <?php elseif ($mode === 'reset'): ?>
          <h1>This link no longer works</h1>
          <p class="lead">Reset links work once, for one hour (invitations for 7 days). Ask for a new one from the sign-in page.</p>
          <a class="btn primary block" href="./">Go to sign-in</a>
        <?php else: ?>
          <div data-pane="login">
            <h1>Administrator sign-in</h1>
            <p class="lead">Sign in to manage the repository.</p>
            <div class="field"><label for="f-who">User name or email</label><input id="f-who" name="who" required autofocus autocomplete="username"></div>
            <div class="field"><label for="pw">Password</label><input id="pw" name="password" type="password" required autocomplete="current-password"></div>
            <p class="error-text" data-err></p>
            <button class="btn primary block" type="submit">Sign in</button>
            <p class="auth-alt"><button type="button" class="linkish" data-to="forgot">Forgot password?</button></p>
          </div>
          <div data-pane="forgot" hidden>
            <h1>Reset your password</h1>
            <p class="lead">Enter your user name or email. If the account has an email address, a reset link is sent to it.</p>
            <div class="field"><label for="f-who2">User name or email</label><input id="f-who2" name="who" required autocomplete="username"></div>
            <p class="error-text" data-err></p>
            <p class="ok-text" data-ok></p>
            <button class="btn primary block" type="submit">Send reset link</button>
            <p class="auth-alt"><button type="button" class="linkish" data-to="login">Back to sign-in</button></p>
          </div>
        <?php endif; ?>
      </div>
    </form>
  </div>
  <script src="../assets/auth.js?v=<?= $v ?>"></script>

<?php else: ?>
<?php layout_boot('../'); ?>
<?php layout_masthead('../', true, '
      <a class="btn ghost" href="../" target="_blank" rel="noopener" id="public-link"></a>
      <button class="btn ghost" id="btn-categories"></button>
      <button class="btn ghost" id="btn-settings"></button>
      <button class="btn ghost" id="btn-admins"></button>
      <button class="btn ghost" id="btn-mail"></button>
      <button class="btn ghost" id="btn-account" aria-haspopup="menu"></button>'); ?>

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
    title: <?= json_encode($site['title']) ?>, me: <?= json_encode(admin_public($me), JSON_HEX_TAG | JSON_HEX_AMP) ?>, mailReady: <?= json_encode(mail_ready()) ?>, minPassword: <?= BP_MIN_PASSWORD ?>, org: <?= json_encode($site['org']) ?>, logo: <?= json_encode(logo_url('../')) ?> };</script>
  <script src="../assets/vendor/qrcode.js"></script>
  <script src="../assets/common.js?v=<?= $v ?>"></script>
  <script src="../assets/explorer.js?v=<?= $v ?>"></script>
  <script src="../assets/admin.js?v=<?= $v ?>"></script>
<?php endif; ?>
</body>
</html>
