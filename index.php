<?php
declare(strict_types=1);
require __DIR__ . '/lib/bootstrap.php';
require __DIR__ . '/lib/layout.php';

$site = site();
$v    = (string)max(array_map('filemtime', glob(__DIR__ . '/assets/*.{js,css}', GLOB_BRACE)));

layout_head('IIT Kharagpur ' . $site['title'], '', $v, ['assets/explorer.css']);
?>
<body class="app">
<?php layout_boot(''); ?>
<?php layout_notice(); ?>

  <main class="xp-host">
    <div id="explorer"></div>
  </main>

<?php layout_footer(); ?>

  <script>window.BP_CONFIG = <?= json_encode([
      'url' => lan_base_url(), 'home' => 'Home', 'title' => $site['title'], 'org' => $site['org'], 'logo' => logo_url(''),
  ], JSON_UNESCAPED_SLASHES) ?>;</script>
  <script src="assets/vendor/qrcode.js"></script>
  <script src="assets/common.js?v=<?= $v ?>"></script>
  <script src="assets/explorer.js?v=<?= $v ?>"></script>
  <script src="assets/public.js?v=<?= $v ?>"></script>
</body>
</html>
