/* Набор для веб-приложения: манифест, сервис-воркер с офлайн-страницей и иконки. Кладётся в корень сайта. */
(function () {
  'use strict';

  function base(url) {
    const p = new URL(url).pathname;
    return p.endsWith('/') ? p : p.replace(/[^/]*$/, '');
  }

  function snippet(cfg) {
    const b = base(cfg.url);
    return `<link rel="manifest" href="${b}manifest.webmanifest">
<meta name="theme-color" content="${cfg.themeColor}">
<link rel="apple-touch-icon" href="${b}icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${escape(cfg.shortName || cfg.name)}">
<script>if ('serviceWorker' in navigator) navigator.serviceWorker.register('${b}sw.js');</script>`;
  }

  const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function manifest(cfg) {
    const b = base(cfg.url);
    return JSON.stringify({
      name: cfg.name,
      short_name: cfg.shortName || cfg.name,
      lang: cfg.language,
      start_url: b,
      scope: b,
      display: 'standalone',
      orientation: cfg.orientation === 'auto' ? 'any' : cfg.orientation,
      theme_color: cfg.themeColor,
      background_color: cfg.backgroundColor,
      icons: [
        { src: b + 'icons/app-192.png', sizes: '192x192', type: 'image/png' },
        { src: b + 'icons/app-512.png', sizes: '512x512', type: 'image/png' },
        { src: b + 'icons/app-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    }, null, 2) + '\n';
  }

  function serviceWorker(cfg) {
    const b = base(cfg.url);
    return `/* Создано BlockoApp: офлайн-страница вместо ошибки браузера. Остальные запросы идут в сеть как обычно. */
const CACHE = 'blockoapp-offline-v1';
const OFFLINE = '${b}offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '${b}icons/app-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('blockoapp-offline-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});
`;
  }

  function offline(cfg) {
    const t = {
      ru: ['Нет соединения', 'Проверьте интернет и попробуйте ещё раз.', 'Повторить'],
      uk: ['Немає з’єднання', 'Перевірте інтернет і спробуйте ще раз.', 'Повторити'],
      en: ['No connection', 'Check your internet and try again.', 'Try again'],
    }[cfg.language] || [];
    return `<!doctype html>
<html lang="${cfg.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(cfg.name)}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; text-align: center; padding: 32px; box-sizing: border-box;
    font: 16px/1.5 system-ui, sans-serif; background: ${cfg.backgroundColor}; color: ${window.Icon.contrast(cfg.backgroundColor)}; }
  img { width: 88px; height: 88px; border-radius: 22px; }
  h1 { font-size: 22px; margin: 18px 0 6px; }
  p { margin: 0 0 24px; opacity: .7; }
  button { border: 0; border-radius: 12px; padding: 13px 26px; background: ${cfg.themeColor}; color: ${window.Icon.contrast(cfg.themeColor)}; font: 600 16px system-ui, sans-serif; }
</style>
</head>
<body>
<main>
  <img src="icons/app-192.png" alt="">
  <h1>${t[0]}</h1>
  <p>${t[1]}</p>
  <button onclick="location.reload()">${t[2]}</button>
</main>
<script>addEventListener('online', () => location.reload());</script>
</body>
</html>
`;
  }

  async function files(cfg, icon) {
    const png = (mode, size) => window.Icon.png(window.Icon.render(icon, size, mode));
    return [
      { name: 'manifest.webmanifest', data: manifest(cfg) },
      { name: 'sw.js', data: serviceWorker(cfg) },
      { name: 'offline.html', data: offline(cfg) },
      { name: 'icons/app-192.png', data: await png('full', 192) },
      { name: 'icons/app-512.png', data: await png('full', 512) },
      { name: 'icons/app-maskable-512.png', data: await png('maskable', 512) },
      { name: 'icons/apple-touch-icon.png', data: await png('full', 180) },
      { name: 'ВСТАВИТЬ-В-HEAD.txt', data: snippet(cfg) + '\n' },
    ];
  }

  window.Pwa = { files, snippet, manifest };
})();
