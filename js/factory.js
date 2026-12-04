/* Ядро BlockoApp без интерфейса: настройки приложения → файлы проекта для GitHub или архива.
   Работает и в браузере, и в Node (тесты). */
(function (root) {
  'use strict';

  const PLATFORMS = ['android', 'windows', 'linux', 'macos', 'ios'];
  const LANGS = ['ru', 'uk', 'en'];

  // Транслитерация для id пакета и имени репозитория.
  const TRANSLIT = {
    а: 'a', б: 'b', в: 'v', г: 'g', ґ: 'g', д: 'd', е: 'e', ё: 'e', є: 'ye', ж: 'zh', з: 'z', и: 'i', і: 'i', ї: 'yi', й: 'y',
    к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh',
    щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  const latin = (s) => String(s || '').toLowerCase().split('').map((c) => (c in TRANSLIT ? TRANSLIT[c] : c)).join('');

  function slug(text, fallback) {
    const s = latin(text).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || fallback || 'app';
  }

  function normalizeUrl(text) {
    let s = String(text || '').trim();
    if (!s) return null;
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s;
    try {
      const u = new URL(s);
      if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.') || /\s/.test(u.hostname)) return null;
      if (!u.pathname) u.pathname = '/';
      return u.href;
    } catch (e) {
      return null;
    }
  }

  const bareHost = (url) => new URL(url).hostname.replace(/^www\./, '').toLowerCase();

  // Бесплатные хостинги: сайт там определяет поддомен или первая папка, а не сам хостинг.
  const HOSTING = /\.(github\.io|gitlab\.io|netlify\.app|vercel\.app|pages\.dev|web\.app|firebaseapp\.com|onrender\.com|herokuapp\.com|glitch\.me|surge\.sh|tilda\.ws|wixsite\.com|blogspot\.com|wordpress\.com|free\.nf|ucoz\.(ru|net|ua)|narod\.ru)$/;
  const firstFolder = (url) => (new URL(url).pathname.split('/').filter(Boolean)[0] || '').replace(/\.[a-z]+$/i, '');

  // example.com → com.example.webapp; shop.example.com.ua → ua.com.example.shop; user.github.io/site → io.github.user.site
  function idFromUrl(url) {
    const host = bareHost(url);
    let parts = host.split('.').reverse();
    if (HOSTING.test(host) && firstFolder(url)) parts.push(firstFolder(url));
    parts = parts.map((p) => latin(p).replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '')).filter(Boolean)
      .map((p) => (/^[a-z]/.test(p) ? p : 'x' + p));
    if (parts.length < 2) parts.push('site');
    if (parts.length === 2) parts.push('webapp'); // не .app: на macOS это расширение пакета
    // Ключевые слова Java нельзя использовать как часть id.
    const reserved = ['abstract', 'boolean', 'byte', 'case', 'catch', 'char', 'class', 'const', 'default', 'do', 'double', 'else', 'enum',
      'final', 'float', 'for', 'goto', 'if', 'int', 'long', 'native', 'new', 'package', 'private', 'public', 'return', 'short',
      'static', 'super', 'switch', 'this', 'throw', 'true', 'false', 'null', 'try', 'void', 'while'];
    return parts.map((p) => (reserved.includes(p) ? p + '_' : p)).join('.');
  }

  function nameFromUrl(url) {
    const host = bareHost(url);
    const h = host.split('.');
    let main;
    if (HOSTING.test(host)) main = firstFolder(url) || h[0];
    else main = h.length > 2 && ['com', 'org', 'net', 'co', 'gov', 'edu', 'in', 'kiev', 'kyiv'].includes(h[h.length - 2]) ? h[h.length - 3] : h[h.length - 2] || h[0];
    if (/^xn--/.test(main)) return 'Мой сайт'; // кириллический домен в punycode: название лучше вписать вручную
    main = main.replace(/[-_]+/g, ' ').trim();
    return main.charAt(0).toUpperCase() + main.slice(1);
  }

  function defaults(url) {
    const href = normalizeUrl(url) || 'https://example.com/';
    const name = nameFromUrl(href);
    return {
      name,
      shortName: name.slice(0, 12),
      url: href,
      id: idFromUrl(href),
      version: '1.0.0',
      build: 1,
      themeColor: '#4b3df5',
      backgroundColor: '#ffffff',
      iconBackground: '#4b3df5',
      orientation: 'auto',
      language: 'ru',
      pullToRefresh: true,
      progressBar: true,
      zoom: false,
      externalLinks: 'browser',
      allowedHosts: [],
      permissions: { camera: false, microphone: false, location: false },
      desktop: { width: 1280, height: 820, resizable: true, maximized: false },
      platforms: { android: true, windows: true, linux: false, macos: false, ios: false },
    };
  }

  /** Список ошибок; пустой — можно собирать. Совпадает с проверкой в scripts/prepare.mjs. */
  function validate(cfg) {
    const errors = {};
    if (!normalizeUrl(cfg.url)) errors.url = 'Нужна ссылка на сайт, например https://example.com';
    if (!String(cfg.name || '').trim()) errors.name = 'Введите название';
    else if (String(cfg.name).length > 50) errors.name = 'Не длиннее 50 символов';
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.id || '')) errors.id = 'Вида com.example.app: латиница, цифры, точки';
    if (!/^\d+\.\d+\.\d+$/.test(cfg.version || '')) errors.version = 'Вида 1.0.0';
    if (!Number.isInteger(cfg.build) || cfg.build < 1) errors.build = 'Целое число от 1';
    for (const key of ['themeColor', 'backgroundColor', 'iconBackground']) {
      if (cfg[key] && !/^#[0-9a-f]{6}$/i.test(cfg[key])) errors[key] = 'Цвет вида #4b3df5';
    }
    if (!PLATFORMS.some((p) => cfg.platforms && cfg.platforms[p])) errors.platforms = 'Выберите хотя бы одну систему';
    return errors;
  }

  /** Чистый config.json: только известные поля, в постоянном порядке. */
  function clean(cfg) {
    const d = defaults(cfg.url);
    const hosts = (Array.isArray(cfg.allowedHosts) ? cfg.allowedHosts : String(cfg.allowedHosts || '').split(/[\s,]+/))
      .map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter((h) => h.includes('.'));
    return {
      name: String(cfg.name || d.name).trim(),
      shortName: String(cfg.shortName || cfg.name || d.shortName).trim().slice(0, 30),
      url: normalizeUrl(cfg.url) || d.url,
      id: cfg.id || d.id,
      version: cfg.version || d.version,
      build: Number(cfg.build) || 1,
      themeColor: cfg.themeColor || d.themeColor,
      backgroundColor: cfg.backgroundColor || d.backgroundColor,
      iconBackground: cfg.iconBackground || cfg.themeColor || d.iconBackground,
      orientation: ['portrait', 'landscape'].includes(cfg.orientation) ? cfg.orientation : 'auto',
      language: LANGS.includes(cfg.language) ? cfg.language : 'ru',
      pullToRefresh: cfg.pullToRefresh !== false,
      progressBar: cfg.progressBar !== false,
      zoom: cfg.zoom === true,
      externalLinks: cfg.externalLinks === 'app' ? 'app' : 'browser',
      allowedHosts: [...new Set(hosts)],
      permissions: {
        camera: !!(cfg.permissions && cfg.permissions.camera),
        microphone: !!(cfg.permissions && cfg.permissions.microphone),
        location: !!(cfg.permissions && cfg.permissions.location),
      },
      desktop: Object.assign({}, d.desktop, cfg.desktop || {}),
      platforms: Object.fromEntries(PLATFORMS.map((p) => [p, !!(cfg.platforms && cfg.platforms[p])])),
    };
  }

  function bump(version) {
    const p = String(version || '1.0.0').split('.').map(Number);
    p[2] = (p[2] || 0) + 1;
    return p.join('.');
  }

  function repoName(cfg) {
    return slug(cfg.shortName || cfg.name, slug(bareHost(cfg.url))) + '-app';
  }

  const fileSlug = (cfg) => cfg.id.split('.').pop();

  function readme(cfg, repo) {
    const p = cfg.platforms;
    const list = [
      p.android && '| Android | `' + fileSlug(cfg) + '-X.Y.Z.apk` — на телефон, `.aab` — для Google Play |',
      p.windows && '| Windows | `…-setup.exe` |',
      p.linux && '| Linux | `.AppImage` или `.deb` |',
      p.macos && '| macOS | `.dmg` |',
      p.ios && '| iOS (бета) | `…-unsigned.ipa`, ставится через AltStore или Sideloadly |',
    ].filter(Boolean).join('\n');
    const releases = repo ? 'https://github.com/' + repo + '/releases/latest' : 'Releases';
    return `# ${cfg.name}

Приложение для сайта ${cfg.url}, сделано в [BlockoApp](https://dev-geniy.github.io/blocko-app/).

## Скачать

Последняя версия: ${releases}

| Система | Файл |
|---|---|
${list}

## Как выпустить обновление

Сайт обновляется сам: приложение открывает его по ссылке. Новая сборка нужна, только если меняются
название, иконка, цвета или поведение.

1. Откройте BlockoApp → «Мои приложения» → это приложение → «Выпустить обновление».
2. Или поправьте \`config.json\` прямо на GitHub: увеличьте \`version\` и \`build\`, сохраните.

GitHub Actions соберёт файлы за 5–15 минут и выложит новый релиз.

## Ключ подписи Android

Хранится в секретах репозитория: \`ANDROID_KEYSTORE\` и \`ANDROID_KEYSTORE_PASSWORD\` (Settings → Secrets and variables → Actions).
Не удаляйте их: без того же ключа телефон не установит обновление поверх старой версии.
Резервную копию ключа BlockoApp предлагает скачать при первой сборке.

## Своими руками

| Что | Команды |
|---|---|
| Android | \`npm i --no-save sharp && node scripts/prepare.mjs android && cd android && ./gradlew assembleRelease\` |
| ПК | \`node scripts/prepare.mjs desktop && cd desktop && npm i && npx tauri icon ../icon.png && npx tauri build\` |
| iOS (на Mac) | \`npm i --no-save sharp && node scripts/prepare.mjs ios && cd ios && xcodegen generate && open App.xcodeproj\` |

Нужны: Node.js 22, для Android JDK 21 и Android SDK, для ПК Rust, для iOS Xcode и XcodeGen.

## Магазины приложений

- **Google Play**: загрузите \`.aab\`. Разовый взнос разработчика 25 $. Приложение должно давать пользу сверх сайта.
- **App Store**: нужен Apple Developer (99 $ в год) и подпись. Простые обёртки сайтов Apple часто отклоняет (правило 4.2).
`;
  }

  /**
   * Все файлы проекта. template — [{ path, binary }] из js/factory-files.js,
   * load(path, binary) отдаёт содержимое шаблона, assets — { icon, foreground } в Uint8Array (PNG 1024×1024).
   */
  async function build(cfg, template, load, assets, repo) {
    const config = clean(cfg);
    const out = [];
    for (const f of template) {
      const data = await load(f.src || f.path, f.binary);
      out.push({ path: f.path, data, binary: !!f.binary, mode: f.exec ? '100755' : '100644' });
    }
    out.push({ path: 'config.json', data: JSON.stringify(config, null, 2) + '\n', binary: false, mode: '100644' });
    out.push({ path: 'icon.png', data: assets.icon, binary: true, mode: '100644' });
    if (assets.foreground) out.push({ path: 'icon-foreground.png', data: assets.foreground, binary: true, mode: '100644' });
    out.push({ path: 'README.md', data: readme(config, repo), binary: false, mode: '100644' });
    return out;
  }

  const api = { PLATFORMS, defaults, validate, clean, normalizeUrl, idFromUrl, nameFromUrl, slug, bump, repoName, readme, build, fileSlug, bareHost };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Factory = api;
})(typeof self !== 'undefined' ? self : globalThis);
