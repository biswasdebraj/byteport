<?php
declare(strict_types=1);

// Shared page chrome for the public page and the admin panel.
// $base: relative path to the project root ('' or '../')

function layout_head(string $title, string $base, string $v, array $extraCss = []): void
{
    ?><!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#13315c">
  <title><?= h($title) ?></title>
  <script>
    // Theme before first paint. Mode: auto (light 6:00–18:00, dark otherwise) | light | dark
    (function () {
      var mode = 'auto';
      try { mode = localStorage.getItem('swrepo-theme') || 'auto'; } catch (e) {}
      var hr = new Date().getHours();
      var dark = mode === 'dark' || (mode === 'auto' && (hr < 6 || hr >= 18));
      var el = document.documentElement;
      el.setAttribute('data-theme', dark ? 'dark' : 'light');
      el.setAttribute('data-theme-mode', mode);
      el.style.colorScheme = dark ? 'dark' : 'light';
    })();
  </script>
<?php if ($icon = logo_url($base)): ?>
  <link rel="icon" href="<?= h($icon) ?>">
<?php endif; ?>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="<?= h(cat_icon_font_url()) ?>">
  <link rel="stylesheet" href="<?= $base ?>assets/app.css?v=<?= $v ?>">
<?php foreach ($extraCss as $css): ?>
  <link rel="stylesheet" href="<?= $base . $css ?>?v=<?= $v ?>">
<?php endforeach; ?>
</head>
<?php
}

function layout_masthead(string $base, bool $admin = false, string $right = ''): void
{
    $site = site();
    ?>
  <header class="masthead">
    <div class="wrap">
      <a class="brand" href="<?= $admin ? '#/' : $base . '#/' ?>">
        <?= logo_img_dark($base) ?>
        <span class="brand-text">
          <strong><?= h($site['title']) ?><?= $admin ? '<span class="tag">Admin</span>' : '' ?></strong>
          <span><?= h($site['org']) ?></span>
        </span>
      </a>
      <div class="spacer"></div>
      <?= $right ?>
      <div class="theme-switch" role="group" aria-label="Colour theme" id="theme-switch">
        <button type="button" data-theme-set="auto" title="Automatic: light by day (6:00–18:00), dark at night">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span>Auto</span></button>
        <button type="button" data-theme-set="light" title="Light theme">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><span>Light</span></button>
        <button type="button" data-theme-set="dark" title="Dark theme">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg><span>Dark</span></button>
      </div>
    </div>
  </header>
<?php
}

/** First-load screen (logo, name, spinner); BP.bootDone() fades it out once the Explorer has its first data. */
function layout_boot(string $base): void
{
    $site = site();
    $logo = logo_url($base);
    ?>
  <div class="boot" id="boot" role="status" aria-live="polite">
    <div class="boot-card">
      <?php if ($logo): ?><img src="<?= h($logo) ?>" alt="" class="boot-logo" onerror="this.remove()"><?php endif; ?>
      <strong><?= h($site['title']) ?></strong>
      <span class="boot-spin" aria-hidden="true"></span>
      <span class="boot-text">Loading…</span>
    </div>
  </div>
  <noscript><style>#boot { display: none; }</style></noscript>
<?php
}

function layout_notice(): void
{
    $notice = site()['notice'];
    if ($notice === '') {
        return;
    }
    ?>
  <div class="notice" role="note">
    <div class="wrap">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6z"/><path d="M12 8v4M12 15.5h.01"/></svg>
      <span><?= h($notice) ?></span>
    </div>
  </div>
<?php
}

function ext_icon(): string
{
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="(opens in a new tab)"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>';
}

function github_icon(): string
{
    return '<svg class="gh" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';
}

function layout_footer(bool $withPhone = true, string $base = ''): void
{
    $site = site();
    $logo = logo_url($base);
    ?>
  <footer class="footer">
    <div class="wrap">
      <span class="foot-brand"><?php if ($logo): ?><img src="<?= h($logo) ?>" alt="" class="foot-logo" onerror="this.remove()"><?php endif; ?><strong><?= h($site['title']) ?></strong><span class="dot" aria-hidden="true">·</span>&copy; <?= date('Y') ?> <?= h($site['copyright']) ?></span>
      <?php if ($site['contact'] !== ''): ?><span><?= h($site['contact']) ?></span><?php endif; ?>
      <span class="spacer"></span>
      <nav class="links" aria-label="Related websites">
        <a href="https://www.iitkgp.ac.in/" target="_blank" rel="noopener noreferrer">IIT Kharagpur<?= ext_icon() ?></a>
        <a href="https://cic.iitkgp.ac.in/" target="_blank" rel="noopener noreferrer">Computer &amp; Informatics Centre<?= ext_icon() ?></a>
        <a href="<?= h(BP_REPO_URL) ?>" target="_blank" rel="noopener noreferrer" title="Source code of <?= h(BP_NAME) ?> on GitHub"><?= github_icon() ?><?= h(BP_NAME) ?> on GitHub<?= ext_icon() ?></a>
        <?php if ($withPhone): ?><button type="button" id="site-qr">Open on your phone</button><?php endif; ?>
      </nav>
    </div>
  </footer>
<?php
}
