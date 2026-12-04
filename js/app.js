/* MonoApp: форма приложения, предпросмотр, сборка в GitHub пользователя, архив проекта, мои приложения. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const CONFIG = window.MONO_CONFIG || {};
  const { local } = window.Store;
  const OS = { android: 'Android', windows: 'Windows', linux: 'Linux', macos: 'macOS', ios: 'iOS' };
  const OS_ICON = { android: 'i-android', windows: 'i-windows', linux: 'i-linux', macos: 'i-mac', ios: 'i-ios' };

  const blank = () => Object.assign(Factory.defaults(''), { name: '', shortName: '' });
  let cfg = blank();
  let started = false;                 // ссылка введена
  const touched = new Set();           // поля, которые человек менял сам: автозаполнение их не трогает
  let icon = { kind: 'letter', source: null, image: null, padding: 0.16 };
  let siteIcon = null;                 // картинка, найденная на сайте
  let editingId = null;                // приложение из «Моих», которое сейчас открыто
  let privateRepo = false;

  /* ---------- мелочи ---------- */
  function toast(text, ms) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), ms || 3200);
  }
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (id) => '<svg><use href="#' + id + '"/></svg>';
  const scripts = new Map();
  function loadScript(src) {
    if (!scripts.has(src)) {
      scripts.set(src, new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = () => { scripts.delete(src); reject(new Error('Не загрузился ' + src + '. Проверьте интернет.')); };
        document.head.appendChild(s);
      }));
    }
    return scripts.get(src);
  }
  function download(name, data, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function confirmBox(title, text, yes) {
    const d = $('dlgConfirm');
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmYes').textContent = yes || 'Да';
    d.showModal();
    return new Promise((resolve) => {
      const done = (v) => { d.close(); $('confirmYes').onclick = $('confirmNo').onclick = null; resolve(v); };
      $('confirmYes').onclick = () => done(true);
      $('confirmNo').onclick = () => done(false);
      d.oncancel = () => done(false);
    });
  }
  function repoOfSite() {
    if (CONFIG.repo) return CONFIG.repo;
    const m = location.hostname.match(/^([^.]+)\.github\.io$/);
    return m ? m[1] + '/' + (location.pathname.split('/')[1] || m[1] + '.github.io') : 'Dev-Geniy/mono-app';
  }
  document.addEventListener('click', (e) => {
    const close = e.target.closest('[data-close]');
    if (close) close.closest('dialog').close();
  });

  /* ---------- темы ---------- */
  const THEMES = [
    ['system', 'Как в системе', '#ffffff'], ['light', 'Светлая', '#4b3df5'], ['dark', 'Тёмная', '#8c82ff'], ['midnight', 'Полночь', '#6ea8ff'],
    ['sepia', 'Сепия', '#b5541c'], ['forest', 'Лес', '#7fdc9a'], ['contrast', 'Контраст', '#ffe600'], ['cyberpunk', 'Киберпанк', '#ff2bd6'],
    ['synthwave', 'Синтвейв', '#ff8a3d'], ['matrix', 'Матрица', '#22ff6a'], ['amber', 'Терминал', '#ffb000'], ['ocean', 'Океан', '#2fd3ff'], ['candy', 'Конфетка', '#ff3d9a'],
  ];
  function applyTheme(name) {
    local.set('theme', name);
    document.documentElement.dataset.theme = name === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : name;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    document.querySelector('meta[name=theme-color]').content = accent || '#4b3df5';
  }
  function buildThemeMenu() {
    const current = local.get('theme', 'system');
    $('themeMenu').innerHTML = '<div class="label">Тема</div>' + THEMES.map(([id, name, color]) =>
      `<button role="menuitemradio" aria-checked="${id === current}" data-theme="${id}"><span class="swatch" style="background:${color}"></span>${name}</button>`).join('');
  }
  function togglePopup(menu, button) {
    const open = menu.hidden;
    document.querySelectorAll('.popup').forEach((p) => { p.hidden = true; });
    if (open) {
      const r = button.getBoundingClientRect();
      menu.style.right = Math.max(8, innerWidth - r.right) + 'px';
      menu.hidden = false;
    }
  }
  $('btnTheme').onclick = (e) => { e.stopPropagation(); buildThemeMenu(); togglePopup($('themeMenu'), $('btnTheme')); };
  $('btnMenu').onclick = (e) => { e.stopPropagation(); togglePopup($('mainMenu'), $('btnMenu')); };
  $('themeMenu').onclick = (e) => {
    const b = e.target.closest('[data-theme]');
    if (b) { applyTheme(b.dataset.theme); buildThemeMenu(); }
  };
  document.addEventListener('click', (e) => { if (!e.target.closest('.popup')) document.querySelectorAll('.popup').forEach((p) => { p.hidden = true; }); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (local.get('theme', 'system') === 'system') applyTheme('system'); });

  /* ---------- форма ⇄ настройки ---------- */
  const COLOR_FIELDS = ['iconBackground', 'themeColor', 'backgroundColor'];

  function fill() {
    $('url').value = started ? cfg.url : '';
    $('name').value = cfg.name;
    $('shortName').value = cfg.shortName;
    for (const k of COLOR_FIELDS) { $(k).value = cfg[k]; $(k + 'Pick').value = cfg[k]; }
    $('padding').value = Math.round(icon.padding * 100);
    $('paddingValue').textContent = Math.round(icon.padding * 100) + '%';
    for (const box of $('platforms').querySelectorAll('input')) box.checked = !!cfg.platforms[box.value];
    $('pullToRefresh').checked = cfg.pullToRefresh;
    $('progressBar').checked = cfg.progressBar;
    $('externalInBrowser').checked = cfg.externalLinks !== 'app';
    $('zoom').checked = cfg.zoom;
    for (const r of document.querySelectorAll('[name=orientation]')) r.checked = r.value === cfg.orientation;
    $('pCamera').checked = cfg.permissions.camera;
    $('pMicrophone').checked = cfg.permissions.microphone;
    $('pLocation').checked = cfg.permissions.location;
    $('allowedHosts').value = cfg.allowedHosts.join(', ');
    $('language').value = cfg.language;
    $('deskSize').value = cfg.desktop.maximized ? 'max' : cfg.desktop.width + 'x' + cfg.desktop.height;
    if (!$('deskSize').value) $('deskSize').value = '1280x820';
    $('appId').value = cfg.id;
    $('version').value = cfg.version;
    $('build').value = cfg.build;
    $('privateRepo').checked = privateRepo;
  }

  function read() {
    cfg.name = $('name').value;
    cfg.shortName = $('shortName').value;
    for (const k of COLOR_FIELDS) {
      const v = $(k).value.trim();
      cfg[k] = /^#?[0-9a-f]{6}$/i.test(v) ? '#' + v.replace('#', '').toLowerCase() : v;
    }
    icon.padding = Number($('padding').value) / 100;
    $('paddingValue').textContent = $('padding').value + '%';
    for (const box of $('platforms').querySelectorAll('input')) cfg.platforms[box.value] = box.checked;
    cfg.pullToRefresh = $('pullToRefresh').checked;
    cfg.progressBar = $('progressBar').checked;
    cfg.externalLinks = $('externalInBrowser').checked ? 'browser' : 'app';
    cfg.zoom = $('zoom').checked;
    cfg.orientation = (document.querySelector('[name=orientation]:checked') || {}).value || 'auto';
    cfg.permissions = { camera: $('pCamera').checked, microphone: $('pMicrophone').checked, location: $('pLocation').checked };
    cfg.allowedHosts = $('allowedHosts').value.split(/[\s,]+/).filter(Boolean);
    cfg.language = $('language').value;
    const size = $('deskSize').value;
    cfg.desktop = size === 'max'
      ? Object.assign({}, cfg.desktop, { maximized: true })
      : Object.assign({}, cfg.desktop, { maximized: false, width: +size.split('x')[0], height: +size.split('x')[1] });
    cfg.id = $('appId').value.trim();
    cfg.version = $('version').value.trim();
    cfg.build = Number($('build').value);
    privateRepo = $('privateRepo').checked;
  }

  function showErrors(errors, reveal) {
    for (const el of document.querySelectorAll('[data-field]')) {
      const msg = errors[el.dataset.field];
      el.classList.toggle('invalid', !!msg);
      const box = el.querySelector('.error');
      if (box) { box.hidden = !msg; box.textContent = msg || ''; }
    }
    $('platformsError').hidden = !errors.platforms;
    $('platformsError').textContent = errors.platforms || '';
    if (reveal) {
      const first = document.querySelector('[data-field].invalid') || (errors.platforms && $('platforms'));
      if (first) { first.closest('details').open = true; first.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
  }

  function summaries() {
    $('sumLook').textContent = started ? cfg.name : '';
    const list = Object.keys(OS).filter((k) => cfg.platforms[k]).map((k) => OS[k]);
    $('sumPlatforms').textContent = list.join(', ');
    $('sumBehavior').textContent = [cfg.pullToRefresh && 'обновление', cfg.externalLinks === 'browser' && 'ссылки в браузере',
      cfg.orientation !== 'auto' && (cfg.orientation === 'portrait' ? 'книжный' : 'альбомный')].filter(Boolean).join(', ');
    $('sumTech').textContent = cfg.version + ' (' + cfg.build + ')';
    let status;
    const errors = Factory.validate(cfg);
    if (!started) status = 'Вставьте ссылку на сайт';
    else if (Object.keys(errors).length) status = Object.values(errors)[0];
    else status = (editingId ? 'Обновление: ' : 'Готово к сборке: ') + list.join(', ');
    $('barStatus').textContent = status;
    $('barStatus').classList.toggle('err', started && Object.keys(errors).length > 0);
    $('btnBuild').lastChild.textContent = editingId ? 'Выпустить' : 'Собрать';
  }

  const saveDraft = debounce(() => {
    Store.save({ id: 'draft', config: cfg, icon: iconState(), started, touched: [...touched], editingId, privateRepo });
  }, 400);

  function changed() {
    summaries();
    renderIcon();
    renderPreview();
    saveDraft();
  }

  document.addEventListener('input', (e) => {
    if (!e.target.closest('#viewNew') || e.target.id === 'url') return;
    const id = e.target.id;
    if (id.endsWith('Pick')) { const k = id.slice(0, -4); $(k).value = e.target.value; touched.add(k); }
    else if (COLOR_FIELDS.includes(id)) { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) $(id + 'Pick').value = e.target.value; touched.add(id); }
    else if (id) touched.add(id);
    if (id === 'name' && !touched.has('shortName')) $('shortName').value = $('name').value.slice(0, 12);
    if (id === 'name' && icon.kind === 'letter') icon.image = null;
    if (id === 'iconBackground' || id === 'iconBackgroundPick') { if (icon.kind === 'letter') icon.image = null; }
    read();
    showErrors(Factory.validate(cfg), false);
    changed();
  });
  document.addEventListener('change', (e) => {
    if (e.target.closest('#viewNew') && e.target.matches('input[type=checkbox],input[type=radio],select')) { read(); changed(); }
  });

  /* ---------- ссылка и автозаполнение ---------- */
  $('urlForm').onsubmit = async (e) => {
    e.preventDefault();
    const url = Factory.normalizeUrl($('url').value);
    $('urlError').hidden = !!url;
    if (!url) { $('urlError').textContent = 'Похоже, это не ссылка. Пример: https://example.com'; return; }
    $('url').value = url;
    const fresh = Factory.defaults(url);
    const hostChanged = !started || Factory.bareHost(url) !== Factory.bareHost(cfg.url);
    cfg.url = url;
    if (hostChanged) {
      if (!touched.has('name')) { cfg.name = fresh.name; if (!touched.has('shortName')) cfg.shortName = fresh.shortName; }
      if (!touched.has('appId') && !editingId) cfg.id = fresh.id;
      siteIcon = null;
    }
    started = true;
    fill();
    changed();
    await inspect(url);
  };

  async function inspect(url) {
    const btn = $('btnInspect');
    btn.disabled = true;
    btn.textContent = 'Смотрю сайт…';
    const checks = [{ ok: url.startsWith('https:'), text: url.startsWith('https:') ? 'HTTPS' : 'Без HTTPS: не все функции заработают' }];
    let info = null;
    try {
      if (CONFIG.backendUrl) {
        const res = await fetch(CONFIG.backendUrl + '?action=inspect&url=' + encodeURIComponent(url), { signal: AbortSignal.timeout(20000) });
        info = await res.json();
        if (!info.ok) throw new Error(info.error || 'сайт не ответил');
      }
    } catch (err) {
      checks.push({ ok: false, text: 'Сайт не проверен: ' + err.message });
      info = null;
    }
    if (info) {
      checks.push({ ok: info.status < 400, text: info.status < 400 ? 'Сайт открывается' : 'Сайт ответил ошибкой ' + info.status });
      checks.push({ ok: info.viewport, text: info.viewport ? 'Адаптирован под телефон' : 'Нет мобильной вёрстки: в приложении будет мелко' });
      if (info.manifest) checks.push({ ok: true, text: 'Есть веб-манифест' });
      if (!touched.has('name') && (info.shortName || info.name)) {
        cfg.name = (info.name || info.shortName).slice(0, 50);
        if (!touched.has('shortName')) cfg.shortName = (info.shortName || info.name).slice(0, 12);
      }
      if (!touched.has('themeColor') && info.themeColor && /^#[0-9a-f]{6}$/i.test(info.themeColor)) cfg.themeColor = info.themeColor.toLowerCase();
      if (!touched.has('backgroundColor') && info.backgroundColor && /^#[0-9a-f]{6}$/i.test(info.backgroundColor)) cfg.backgroundColor = info.backgroundColor.toLowerCase();
      $('stageNote').textContent = info.embeddable === false
        ? 'Сайт запрещает показывать себя внутри других страниц, поэтому здесь пусто. В приложении он откроется как обычно.'
        : 'Сайт показан так, как будет выглядеть в приложении.';
    }
    // Иконка: с бэкенда, иначе через icon.horse (он разрешает рисовать картинку на холсте).
    let src = info && info.icon ? 'data:' + info.icon.mime + ';base64,' + info.icon.data : 'https://icon.horse/icon/' + Factory.bareHost(url);
    try {
      const img = await Promise.race([Icon.load(src), new Promise((_, no) => setTimeout(() => no(new Error('долго')), 8000))]);
      if ((img.naturalWidth || 0) >= 48) {
        siteIcon = await normalizeImage(img);
        $('btnIconSite').hidden = false;
        // Серая заглушка с буквой (так icon.horse отвечает, когда иконки нет) хуже нашей цветной буквы.
        const p = info && info.icon ? null : Icon.palette(img);
        const placeholder = p && !p.brand && p.background && /^#([c-f][0-9a-f]){3}$/i.test(p.background);
        if (icon.kind !== 'upload' && !placeholder) await useImage(siteIcon, 'site');
      }
    } catch (e) { /* иконки нет — остаётся буква */ }
    $('checks').innerHTML = checks.map((c) => `<span class="check ${c.ok ? 'good' : 'bad'}">${svg(c.ok ? 'i-check' : 'i-alert')}${esc(c.text)}</span>`).join('');
    $('checks').hidden = false;
    btn.disabled = false;
    btn.textContent = 'Проверить';
    fill();
    changed();
  }

  /* ---------- иконка ---------- */
  // Картинку храним как data URL до 1024 px: так она переживает перезагрузку и годится для холста.
  async function normalizeImage(img) {
    const max = 1024;
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }

  async function useImage(dataUrl, kind) {
    icon.kind = kind;
    icon.source = dataUrl;
    icon.image = await Icon.load(dataUrl);
    const p = Icon.palette(icon.image);
    suggestColors(p);
    if (p) {
      // Логотип с прозрачным фоном: подставляем фирменный цвет, если человек не выбирал сам.
      if (!touched.has('iconBackground')) {
        cfg.iconBackground = p.transparent ? (p.brand && Icon.ratio(p.brand, '#ffffff') < 1.6 ? '#16151f' : '#ffffff') : (p.background || cfg.iconBackground);
      }
      if (!touched.has('themeColor') && p.brand) cfg.themeColor = p.brand;
      if (!p.transparent && !touched.has('padding')) icon.padding = 0;
      else if (!touched.has('padding')) icon.padding = 0.16;
    }
    fill();
    changed();
  }

  function suggestColors(p) {
    const list = [...new Set([p && p.brand, p && p.background, '#ffffff', '#16151f', cfg.themeColor].filter(Boolean))].slice(0, 6);
    $('iconSuggest').innerHTML = list.map((c) => `<button type="button" title="${c}" data-color="${c}" style="background:${c}"></button>`).join('');
  }
  $('iconSuggest').onclick = (e) => {
    const b = e.target.closest('[data-color]');
    if (!b) return;
    cfg.iconBackground = b.dataset.color;
    touched.add('iconBackground');
    if (icon.kind === 'letter') icon.image = null;
    fill();
    changed();
  };

  function iconState() { return { kind: icon.kind, source: icon.source, padding: icon.padding }; }

  function iconOpts() {
    if (icon.kind === 'letter') {
      const key = (cfg.shortName || cfg.name || 'A') + cfg.iconBackground;
      if (!icon.image || icon.letterKey !== key) { icon.image = Icon.letter(cfg.shortName || cfg.name || 'A', cfg.iconBackground); icon.letterKey = key; }
    }
    return { image: icon.image, background: cfg.iconBackground, padding: icon.kind === 'letter' ? 0 : icon.padding };
  }

  function drawMasked(canvas, shape) {
    const g = canvas.getContext('2d');
    const s = canvas.width;
    g.clearRect(0, 0, s, s);
    g.save();
    g.beginPath();
    if (shape === 'circle') g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
    else if (shape === 'square') g.rect(s * 0.04, s * 0.04, s * 0.92, s * 0.92);
    else g.roundRect(0, 0, s, s, s * (shape === 'rounded' ? 0.12 : 0.225));
    g.clip();
    if (shape === 'circle') {
      // Адаптивная иконка Android: фон плюс логотип в безопасной зоне.
      g.fillStyle = cfg.iconBackground;
      g.fillRect(0, 0, s, s);
      const o = iconOpts();
      const fg = icon.kind === 'letter' ? Icon.render(o, s, 'full') : Icon.render(o, s, 'foreground');
      g.drawImage(fg, 0, 0, s, s);
    } else {
      g.drawImage(Icon.render(iconOpts(), s, 'full'), 0, 0, s, s);
    }
    g.restore();
  }

  function renderIcon() {
    drawMasked($('iconCanvas'), 'squircle');
    drawMasked(document.querySelector('#splash canvas'), 'squircle');
    drawMasked(document.querySelector('#window .titlebar canvas'), 'rounded');
  }

  function pickFile() { $('iconFile').click(); }
  $('btnIconUpload').onclick = pickFile;
  $('drop').onclick = pickFile;
  $('drop').onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFile(); } };
  $('iconFile').onchange = () => { if ($('iconFile').files[0]) takeFile($('iconFile').files[0]); $('iconFile').value = ''; };
  $('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
  $('drop').ondragleave = () => $('drop').classList.remove('over');
  $('drop').ondrop = (e) => {
    e.preventDefault();
    $('drop').classList.remove('over');
    const f = e.dataTransfer.files[0];
    if (f) takeFile(f);
  };
  async function takeFile(file) {
    if (!/^image\//.test(file.type)) return toast('Нужна картинка: PNG, JPG, WEBP или SVG');
    try {
      const img = await Icon.load(file);
      if (Math.max(img.naturalWidth, img.naturalHeight) < 192) toast('Картинка маленькая, иконка может быть размытой. Лучше от 512 px.', 4500);
      await useImage(await normalizeImage(img), 'upload');
    } catch (e) {
      toast(e.message);
    }
  }
  $('btnIconSite').onclick = () => siteIcon && useImage(siteIcon, 'site');
  $('btnIconLetter').onclick = () => {
    icon = { kind: 'letter', source: null, image: null, padding: icon.padding };
    if (!touched.has('iconBackground')) cfg.iconBackground = cfg.themeColor;
    fill();
    changed();
  };

  /* ---------- предпросмотр ---------- */
  let view = 'phone';
  let shownUrl = null;
  for (const b of document.querySelectorAll('.stage .switch button')) {
    b.onclick = () => {
      view = b.dataset.view;
      document.querySelectorAll('.stage .switch button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      $('phone').hidden = view !== 'phone';
      $('window').hidden = view !== 'desktop';
      $('iconsView').hidden = view !== 'icons';
      $('stageNote').hidden = view === 'icons';
      shownUrl = null;
      renderPreview();
    };
  }

  function frame(page, url, width) {
    let f = page.querySelector('iframe');
    if (!f) {
      f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
      f.setAttribute('referrerpolicy', 'no-referrer');
      f.setAttribute('loading', 'lazy');
      f.title = 'Предпросмотр сайта';
      page.appendChild(f);
    }
    const fit = () => {
      const k = page.clientWidth / width;
      f.style.width = width + 'px';
      f.style.height = (page.clientHeight / k) + 'px';
      f.style.transform = 'scale(' + k + ')';
    };
    fit();
    if (!page._observer) { page._observer = new ResizeObserver(fit); page._observer.observe(page); }
    if (f.dataset.src !== url) { f.dataset.src = url; f.src = url; return true; }
    return false;
  }

  function renderPreview() {
    const root = document.documentElement.style;
    root.setProperty('--app-theme', cfg.themeColor);
    root.setProperty('--app-on-theme', Icon.contrast(cfg.themeColor));
    root.setProperty('--app-bg', cfg.backgroundColor);
    root.setProperty('--app-on-bg', Icon.contrast(cfg.backgroundColor));
    root.setProperty('--app-progress', Icon.luminance(cfg.themeColor) > 0.45 ? '#16151f' : '#ffffff');
    $('phoneProgress').hidden = !cfg.progressBar;
    $('winTitle').textContent = cfg.name || 'Приложение';
    $('phoneEmpty').hidden = started;
    if (!started) $('splash').classList.add('gone');
    if (view === 'icons') return renderIcons();
    if (!started) return;
    if (view === 'phone') {
      if (frame($('phonePage'), cfg.url, 390) || shownUrl !== cfg.url) {
        shownUrl = cfg.url;
        $('splash').classList.remove('gone');
        const f = $('phonePage').querySelector('iframe');
        const hide = () => $('splash').classList.add('gone');
        f.onload = () => setTimeout(hide, 500);
        setTimeout(hide, 2600);
      }
    } else {
      $('winPage').querySelector('.blocked')?.remove();
      frame($('winPage'), cfg.url, Math.max(1024, cfg.desktop.width || 1280));
    }
  }

  function renderIcons() {
    const name = cfg.shortName || cfg.name || 'Приложение';
    const ghosts = ['Камера', 'Карты', 'Почта', 'Фото', 'Музыка', 'Заметки', 'Погода'];
    const cells = [];
    for (let i = 0; i < 12; i++) {
      if (i === 5) cells.push('<figure><canvas width="124" height="124" data-shape="squircle"></canvas><figcaption>' + esc(name) + '</figcaption></figure>');
      else cells.push('<figure><span class="ghost-icon"></span><figcaption>' + (ghosts[i % ghosts.length]) + '</figcaption></figure>');
    }
    $('homescreen').innerHTML = cells.join('');
    $('masks').innerHTML = [['circle', 'Android'], ['squircle', 'iPhone'], ['rounded', 'Windows'], ['square', 'Linux']]
      .map(([s, t]) => `<figure><canvas width="144" height="144" data-shape="${s}"></canvas>${t}</figure>`).join('');
    for (const c of document.querySelectorAll('#iconsView canvas')) drawMasked(c, c.dataset.shape);
  }

  setInterval(() => {
    const d = new Date();
    $('clock').textContent = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  }, 15000);

  /* ---------- файлы проекта ---------- */
  async function loadTemplate(path, binary) {
    const res = await fetch('factory/' + path, { cache: 'no-cache' });
    if (!res.ok) throw new Error('Не загрузился файл шаблона ' + path);
    return binary ? new Uint8Array(await res.arrayBuffer()) : res.text();
  }

  async function assets() {
    const o = iconOpts();
    const full = await Icon.png(Icon.render(o, 1024, 'full'));
    // Для адаптивной иконки Android буква рисуется крупнее, картинка — в безопасной зоне.
    const fg = icon.kind === 'letter'
      ? await Icon.png(Icon.render({ image: o.image, padding: 0.2 }, 1024, 'foreground'))
      : await Icon.png(Icon.render(o, 1024, 'foreground'));
    return { icon: full, foreground: fg };
  }

  async function smallIcon() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    drawMasked(c, 'squircle');
    return c.toDataURL('image/png');
  }

  function check() {
    read();
    const errors = Factory.validate(cfg);
    if (!started) { $('url').focus(); $('urlError').hidden = false; $('urlError').textContent = 'Сначала вставьте ссылку на сайт'; return false; }
    showErrors(errors, true);
    return Object.keys(errors).length === 0;
  }

  /* ---------- архив ---------- */
  $('btnZip').onclick = () => { if (check()) $('dlgZip').showModal(); };
  $('zipDownload').onclick = async () => {
    const btn = $('zipDownload');
    btn.disabled = true;
    try {
      const clean = Factory.clean(cfg);
      const files = await Factory.build(clean, window.FACTORY_FILES, loadTemplate, await assets(), null);
      const name = Factory.repoName(clean);
      download(name + '.zip', Zip.zip(files.map((f) => ({ name: f.path, data: f.data }))));
      if ($('zipKey').checked && clean.platforms.android) {
        await loadScript('vendor/forge.min.js');
        const key = await Keystore.create({ name: clean.name });
        download(name + '-SIGNING.txt', signingText(clean, key), 'text/plain');
      }
      $('dlgZip').close();
      toast('Архив скачан. Загрузите его содержимое в новый репозиторий GitHub.', 5000);
    } catch (e) {
      toast(e.message, 5000);
    } finally {
      btn.disabled = false;
    }
  };

  function signingText(clean, key) {
    return `Ключ подписи Android для «${clean.name}» (${clean.id})
НЕ загружайте этот файл в репозиторий и никому не пересылайте.

Секреты репозитория (Settings → Secrets and variables → Actions → New repository secret):

ANDROID_KEYSTORE_PASSWORD
${key.password}

ANDROID_KEYSTORE
${key.base64}

Псевдоним ключа: ${key.alias}
Отпечаток SHA-256: ${key.sha256}
Создан: ${new Date().toLocaleString('ru')}
`;
  }

  /* ---------- PWA ---------- */
  $('btnPwaCard').onclick = () => {
    if (!started) { $('url').focus(); return toast('Сначала вставьте ссылку на сайт'); }
    read();
    $('pwaSnippet').textContent = Pwa.snippet(Factory.clean(cfg));
    $('dlgPwa').showModal();
  };
  $('pwaCopy').onclick = () => navigator.clipboard.writeText($('pwaSnippet').textContent).then(() => toast('Скопировано'));
  $('pwaDownload').onclick = async () => {
    const clean = Factory.clean(cfg);
    const files = await Pwa.files(clean, iconOpts());
    download(Factory.slug(clean.shortName || clean.name) + '-pwa.zip', Zip.zip(files));
  };

  /* ---------- токен ---------- */
  let sessionToken = null;
  const token = () => sessionToken || local.get('token', null);

  function askToken() {
    const d = $('dlgToken');
    $('token').value = '';
    $('tokenError').hidden = true;
    $('tokenForget').hidden = !token();
    d.showModal();
    return new Promise((resolve) => {
      $('tokenSave').onclick = async () => {
        const t = $('token').value.trim();
        if (!t) return;
        $('tokenSave').disabled = true;
        try {
          const me = await GitHub.create(t).user();
          if (me.classic && !(me.scopes.includes('repo') && me.scopes.includes('workflow'))) {
            throw new Error('У токена нет прав repo и workflow. Создайте новый по ссылке выше: галочки уже будут стоять.');
          }
          sessionToken = t;
          if ($('tokenRemember').checked) local.set('token', t); else local.remove('token');
          d.close();
          toast('GitHub подключён: ' + me.login);
          resolve(t);
        } catch (e) {
          $('tokenError').hidden = false;
          $('tokenError').textContent = e.message;
        } finally {
          $('tokenSave').disabled = false;
        }
      };
      d.onclose = () => resolve(token());
    });
  }
  $('tokenForget').onclick = () => { sessionToken = null; local.remove('token'); $('dlgToken').close(); toast('Токен удалён из этого браузера'); };
  $('mToken').onclick = askToken;

  /* ---------- сборка ---------- */
  const STEPS = [['login', 'Вход в GitHub'], ['repo', 'Репозиторий приложения'], ['key', 'Ключ подписи Android'], ['files', 'Файлы проекта'], ['build', 'Сборка на серверах GitHub'], ['done', 'Файлы готовы']];
  let watching = null; // id приложения, чья сборка показана в окне
  const pollers = new Map();

  function steps(state) {
    $('buildSteps').innerHTML = STEPS.map(([id, text]) => {
      const s = state[id] || '';
      const extra = s.note ? `<span class="time">${esc(s.note)}</span>` : '';
      return `<li class="${s.cls || s}" data-step="${id}"><span class="dot"></span>${esc(s.text || text)}${extra}</li>`;
    }).join('');
  }

  function buildDialog(title) {
    $('buildTitle').textContent = title;
    $('buildError').hidden = true;
    $('buildFiles').hidden = true;
    $('buildQr').hidden = true;
    $('buildJobs').hidden = true;
    $('keyBackup').hidden = true;
    $('buildRepo').hidden = true;
    $('buildLog').hidden = true;
    $('buildRetry').hidden = true;
    if (!$('dlgBuild').open) $('dlgBuild').showModal();
  }

  function fail(state, step, message) {
    state[step] = 'fail';
    steps(state);
    $('buildError').hidden = false;
    $('buildError').innerHTML = '<b>Не получилось.</b> ' + esc(message);
  }

  let pendingKey = null;
  $('btnKeyDownload').onclick = () => { if (pendingKey) download(pendingKey.name, pendingKey.text, 'text/plain'); };

  $('btnBuild').onclick = async () => {
    if (!check()) return;
    let t = token();
    if (!t) t = await askToken();
    if (!t) return;
    await build(t);
  };

  async function build(t) {
    const clean = Factory.clean(cfg);
    const state = {};
    buildDialog((editingId ? 'Обновление ' : 'Сборка ') + clean.name + ' ' + clean.version);
    const gh = GitHub.create(t);
    let step = 'login';
    try {
      state.login = 'active'; steps(state);
      const me = await gh.user();
      state.login = { cls: 'done', text: 'GitHub: ' + me.login };

      step = 'repo';
      state.repo = 'active'; steps(state);
      const existing = editingId && Store.get(editingId);
      let full = existing && existing.repo;
      let name = full ? full.split('/')[1] : Factory.repoName(clean);
      let owner = full ? full.split('/')[0] : me.login;
      if (!full) {
        // Имя занято другим проектом: добавляем номер. Свой прошлый проект (тот же id) переиспользуем.
        for (let i = 2; i < 30; i++) {
          const r = await gh.repo(owner + '/' + name);
          if (!r) break;
          const text = await gh.fileText(owner + '/' + name, 'config.json');
          let same = false;
          try { same = text && JSON.parse(text).id === clean.id; } catch (e) { /* не наш файл */ }
          if (same) break;
          name = Factory.repoName(clean).replace(/-app$/, '') + '-app-' + i;
        }
      }
      const repo = await gh.ensureRepo(owner, name, { private: privateRepo, description: 'Приложение для ' + clean.url + ' — сделано в MonoApp', homepage: clean.url });
      full = repo.full_name;
      state.repo = { cls: 'done', text: (repo.created ? 'Создан ' : 'Репозиторий ') + full };
      $('buildRepo').href = repo.html_url;
      $('buildRepo').hidden = false;

      step = 'key';
      if (clean.platforms.android) {
        state.key = 'active'; steps(state);
        const names = await gh.secretNames(full);
        if (names.includes('ANDROID_KEYSTORE') && names.includes('ANDROID_KEYSTORE_PASSWORD')) {
          state.key = { cls: 'done', text: 'Ключ подписи уже в секретах' };
        } else {
          await Promise.all([loadScript('vendor/forge.min.js'), loadScript('vendor/nacl.min.js'), loadScript('vendor/sealedbox.js')]);
          const key = await Keystore.create({ name: clean.name });
          await gh.setSecret(full, 'ANDROID_KEYSTORE', key.base64);
          await gh.setSecret(full, 'ANDROID_KEYSTORE_PASSWORD', key.password);
          pendingKey = { name: Factory.fileSlug(clean) + '-android-key.txt', text: signingText(clean, key) };
          $('keyBackup').hidden = false;
          state.key = { cls: 'done', text: 'Ключ создан и сохранён в секретах' };
        }
      } else {
        state.key = { cls: 'skip', text: 'Ключ Android не нужен' };
      }

      step = 'files';
      state.files = 'active'; steps(state);
      const files = await Factory.build(clean, window.FACTORY_FILES, loadTemplate, await assets(), full);
      const branch = repo.default_branch || 'main';
      const result = await gh.commit(full, branch, files, clean.name + ' ' + clean.version + ' (' + clean.build + ')', (n, total) => {
        state.files = { cls: 'active', text: 'Файлы проекта', note: n + ' / ' + total };
        steps(state);
      });
      if (result.unchanged) await gh.dispatch(full, branch); // ничего не поменялось: просто пересобираем
      state.files = { cls: 'done', text: result.unchanged ? 'Файлы не изменились, запускаю сборку заново' : 'Файлы загружены' };

      const id = editingId || Store.uid();
      const item = Object.assign(existing || {}, {
        id, config: clean, icon: iconState(), thumb: await smallIcon(), repo: full, branch,
        sha: result.unchanged ? null : result.sha, tag: 'v' + clean.version + '-' + clean.build,
        status: 'building', started: Date.now(), files: [], runUrl: null, private: privateRepo,
      });
      Store.save(item);
      editingId = id;
      saveDraft();
      renderAppsCount();
      watching = id;
      state.build = { cls: 'active', text: 'Сборка на серверах GitHub', note: 'обычно 5–15 мин' };
      steps(state);
      $('buildError').hidden = false;
      $('buildError').className = 'note';
      $('buildError').innerHTML = 'Окно можно закрыть: сборка продолжится, а файлы появятся в «Моих приложениях».';
      watch(id, t, state);
    } catch (e) {
      $('buildError').className = 'note warn';
      fail(state, step, e.message);
    }
  }

  function watch(id, t, state) {
    if (pollers.has(id)) clearTimeout(pollers.get(id));
    const gh = GitHub.create(t);
    let misses = 0;
    async function tick() {
      const item = Store.get(id);
      if (!item || item.status !== 'building') return;
      try {
        if (!item.runId) {
          // Сборку ищем по коммиту, а пересборку без изменений — по времени запуска.
          const run = item.sha ? await gh.runFor(item.repo, item.sha) : await gh.lastRun(item.repo, item.started);
          if (run) { item.runId = run.id; item.runUrl = run.html_url; Store.save(item); }
        }
        if (!item.runId) {
          if (++misses > 24) throw new Error('GitHub так и не начал сборку. Проверьте вкладку Actions в репозитории: возможно, действия выключены.');
        } else {
          const jobs = await gh.jobs(item.repo, item.runId);
          const finished = jobs.length > 0 && jobs.every((j) => j.status === 'completed');
          if (watching === id) showJobs(jobs, item, state);
          if (finished) return finish(item, jobs, gh, state);
        }
      } catch (e) {
        if (e.status === 401) { item.status = 'error'; item.error = e.message; Store.save(item); renderApps(); return; }
        if (watching === id && state) { $('buildError').className = 'note warn'; $('buildError').hidden = false; $('buildError').textContent = e.message; }
        if (/так и не начал/.test(e.message)) { item.status = 'error'; item.error = e.message; Store.save(item); renderApps(); return; }
      }
      pollers.set(id, setTimeout(tick, 6000));
    }
    tick();
  }

  const JOB_NAMES = { prepare: 'Подготовка', android: 'Android', ios: 'iOS', publish: 'Публикация' };
  function jobName(j) {
    const m = j.name.match(/desktop \((.+)\)/);
    return m ? m[1] : JOB_NAMES[j.name] || j.name;
  }

  function showJobs(jobs, item, state) {
    $('buildLog').href = item.runUrl || ('https://github.com/' + item.repo + '/actions');
    $('buildLog').hidden = false;
    $('buildJobs').hidden = false;
    const mins = Math.floor((Date.now() - item.started) / 60000);
    if (state) { state.build = { cls: 'active', text: 'Сборка на серверах GitHub', note: mins + ' мин' }; steps(state); }
    $('buildJobs').innerHTML = jobs.filter((j) => j.conclusion !== 'skipped').map((j) => {
      const total = (j.steps || []).length || 1;
      const done = (j.steps || []).filter((s) => s.status === 'completed').length;
      const pct = j.status === 'completed' ? 100 : j.status === 'queued' ? 3 : Math.max(8, Math.round(done / total * 100));
      const cls = j.status !== 'completed' ? '' : j.conclusion === 'success' ? 'ok' : 'fail';
      const label = j.status === 'queued' ? 'в очереди' : j.status === 'completed' ? (j.conclusion === 'success' ? 'готово' : 'ошибка') : done + '/' + total;
      return `<div class="job ${cls}"><span style="width:80px">${esc(jobName(j))}</span><span class="bar-mini"><i style="width:${pct}%"></i></span><span class="muted" style="width:64px;text-align:right">${label}</span></div>`;
    }).join('');
  }

  async function finish(item, jobs, gh, state) {
    const failed = jobs.filter((j) => j.conclusion === 'failure').map(jobName);
    let release = null;
    for (let i = 0; i < 4 && !release; i++) {
      release = await gh.release(item.repo, item.tag).catch(() => null);
      if (!release) await new Promise((r) => setTimeout(r, 2500));
    }
    item.files = release ? release.assets.map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size })) : [];
    item.releaseUrl = release ? release.html_url : null;
    item.status = item.files.length ? (failed.length ? 'partial' : 'ready') : 'error';
    item.failed = failed;
    item.error = item.files.length ? null : 'Сборка не удалась. Откройте журнал, там видно, на каком шаге.';
    item.finished = Date.now();
    Store.save(item);
    renderApps();
    if (watching === item.id && $('dlgBuild').open) {
      if (state) {
        state.build = item.status === 'error' ? 'fail' : { cls: 'done', text: 'Сборка заняла ' + Math.max(1, Math.round((item.finished - item.started) / 60000)) + ' мин' };
        state.done = item.files.length ? 'done' : '';
        steps(state);
      }
      showFiles(item);
    } else {
      toast(item.status === 'error' ? '«' + item.config.name + '»: сборка не удалась' : '«' + item.config.name + '» готово, файлы в «Моих приложениях»', 6000);
    }
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification('MonoApp', { body: item.config.name + (item.status === 'error' ? ': ошибка сборки' : ': приложение готово'), icon: item.thumb });
    }
  }

  const DESCR = [
    [/\.apk$/, 'android', 'Android', 'Установить на телефон'],
    [/\.aab$/, 'android', 'Google Play', 'Файл для загрузки в Play Console'],
    [/setup\.exe$/, 'windows', 'Windows', 'Установщик'],
    [/\.AppImage$/, 'linux', 'Linux', 'AppImage: разрешите запуск и откройте'],
    [/\.deb$/, 'linux', 'Ubuntu, Debian, Mint', 'Пакет .deb'],
    [/\.dmg$/, 'macos', 'macOS', 'Без подписи: первый запуск через правый клик → Открыть'],
    [/\.ipa$/, 'ios', 'iPhone и iPad (бета)', 'Без подписи: через AltStore или Sideloadly'],
  ];
  const size = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(b / 1024)) + ' КБ');

  function showFiles(item) {
    $('buildError').hidden = item.status === 'ready';
    if (item.status !== 'ready') {
      $('buildError').className = 'note warn';
      $('buildError').innerHTML = item.status === 'partial'
        ? '<b>Собралось не всё.</b> Не получилось: ' + esc(item.failed.join(', ')) + '. Подробности в журнале.'
        : '<b>Сборка не удалась.</b> ' + esc(item.error || '') + ' Чаще всего помогает «Повторить».';
      $('buildRetry').hidden = false;
      $('buildRetry').onclick = async () => {
        $('buildRetry').hidden = true;
        try {
          await GitHub.create(token()).rerun(item.repo, item.runId);
          item.status = 'building';
          item.started = Date.now();
          Store.save(item);
          const state = { login: 'done', repo: 'done', key: 'done', files: 'done', build: 'active' };
          steps(state);
          watch(item.id, token(), state);
        } catch (e) { toast(e.message); }
      };
    }
    $('buildFiles').innerHTML = item.files.map((f) => {
      const d = DESCR.find(([re]) => re.test(f.name)) || [null, 'android', f.name, ''];
      return `<a class="dl" href="${esc(f.url)}" target="_blank" rel="noopener"><span class="os">${svg(OS_ICON[d[1]])}</span><span class="grow"><b>${esc(d[2])}</b><span>${esc(d[3])} · ${size(f.size)}</span></span>${svg('i-download')}</a>`;
    }).join('');
    $('buildFiles').hidden = !item.files.length;
    const apk = item.files.find((f) => /\.apk$/.test(f.name));
    $('buildQr').hidden = !apk || item.private;
    if (apk && !item.private) drawQr($('buildQr').querySelector('canvas'), apk.url);
    $('buildLog').href = item.runUrl || 'https://github.com/' + item.repo + '/actions';
    $('buildLog').hidden = false;
    $('buildRepo').href = 'https://github.com/' + item.repo;
    $('buildRepo').hidden = false;
  }

  function drawQr(canvas, text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount(), cell = 4;
    canvas.width = canvas.height = n * cell;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(c * cell, r * cell, cell, cell);
  }

  /* ---------- мои приложения ---------- */
  function renderAppsCount() {
    const n = Store.apps().length;
    $('appsCount').hidden = !n;
    $('appsCount').textContent = n;
  }

  const STATUS = { building: ['Собирается…', ''], ready: ['Готово', 'ok'], partial: ['Собралось не всё', 'warn'], error: ['Ошибка сборки', 'err'] };

  function renderApps() {
    renderAppsCount();
    const apps = Store.apps();
    $('appsEmpty').hidden = apps.length > 0;
    $('appsGrid').innerHTML = apps.map((a) => {
      const st = STATUS[a.status] || ['', ''];
      const apk = (a.files || []).find((f) => /\.apk$/.test(f.name));
      const platforms = Object.keys(OS).filter((k) => a.config.platforms[k]).map((k) => svg(OS_ICON[k])).join('');
      return `<article class="app-card" data-id="${a.id}">
        <div class="top"><img src="${a.thumb || ''}" alt=""><div class="grow" style="min-width:0"><h3>${esc(a.config.name)}</h3>
          <div class="meta">${esc(a.config.url)}</div><div class="meta"><span class="${st[1]}">${st[0]}</span> · версия ${esc(a.config.version)} (${a.config.build})</div></div></div>
        <div class="row muted">${platforms}</div>
        <div class="actions">
          ${a.releaseUrl ? `<a class="chip" href="${esc(a.releaseUrl)}" target="_blank" rel="noopener">${svg('i-download')}Файлы</a>` : ''}
          ${a.status === 'building' ? `<button class="chip" data-act="progress">${svg('i-refresh')}Ход сборки</button>` : ''}
          ${apk ? `<button class="chip" data-act="qr">QR для телефона</button>` : ''}
          <button class="chip" data-act="update">${svg('i-rocket')}Обновить</button>
          <button class="chip" data-act="edit">Изменить</button>
          <a class="chip" href="https://github.com/${esc(a.repo)}" target="_blank" rel="noopener">${svg('i-github')}</a>
          <button class="chip" data-act="remove" title="Убрать из списка">${svg('i-trash')}</button>
        </div></article>`;
    }).join('');
  }

  $('appsGrid').onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const item = Store.get(b.closest('[data-id]').dataset.id);
    const act = b.dataset.act;
    if (act === 'remove') {
      if (await confirmBox('Убрать из списка?', '«' + item.config.name + '» исчезнет только отсюда. Репозиторий и файлы на GitHub останутся.', 'Убрать')) {
        Store.remove(item.id);
        if (editingId === item.id) editingId = null;
        renderApps();
      }
    } else if (act === 'edit' || act === 'update') {
      await openApp(item, act === 'update');
    } else if (act === 'progress' || act === 'qr') {
      buildDialog(item.config.name + ' ' + item.config.version);
      watching = item.id;
      const state = item.status === 'building'
        ? { login: 'done', repo: 'done', key: 'done', files: 'done', build: 'active' }
        : { login: 'done', repo: 'done', key: 'done', files: 'done', build: 'done', done: 'done' };
      steps(state);
      if (item.status === 'building') { if (token()) watch(item.id, token(), state); }
      else showFiles(item);
    }
  };

  async function openApp(item, bump) {
    cfg = Object.assign(Factory.defaults(item.config.url), JSON.parse(JSON.stringify(item.config)));
    if (bump) { cfg.version = Factory.bump(cfg.version); cfg.build += 1; }
    started = true;
    editingId = item.id;
    privateRepo = !!item.private;
    touched.clear();
    ['name', 'shortName', 'appId', 'themeColor', 'backgroundColor', 'iconBackground', 'padding'].forEach((k) => touched.add(k));
    icon = { kind: item.icon.kind, source: item.icon.source, image: null, padding: item.icon.padding };
    if (icon.source) icon.image = await Icon.load(icon.source).catch(() => null);
    if (!icon.image) icon.kind = 'letter';
    shownUrl = null;
    showView('new');
    fill();
    changed();
    toast(bump ? 'Версия ' + cfg.version + '. Поменяйте что нужно и нажмите «Выпустить».' : 'Открыто «' + cfg.name + '»', 4500);
  }

  function showView(name) {
    $('viewNew').hidden = name !== 'new';
    $('viewApps').hidden = name !== 'apps';
    $('tabNew').setAttribute('aria-pressed', String(name === 'new'));
    $('tabApps').setAttribute('aria-pressed', String(name === 'apps'));
    if (name === 'apps') renderApps();
  }
  $('tabNew').onclick = () => showView('new');
  $('tabApps').onclick = () => showView('apps');
  $('btnNewApp').onclick = () => { reset(); showView('new'); };

  function reset() {
    cfg = blank();
    started = false;
    editingId = null;
    privateRepo = false;
    touched.clear();
    icon = { kind: 'letter', source: null, image: null, padding: 0.16 };
    siteIcon = null;
    shownUrl = null;
    $('checks').hidden = true;
    $('btnIconSite').hidden = true;
    $('btnInspect').textContent = 'Начать';
    for (const p of ['phonePage', 'winPage']) $(p).querySelector('iframe')?.remove();
    fill();
    changed();
    $('url').focus();
  }
  $('mReset').onclick = async () => {
    if (await confirmBox('Начать заново?', 'Форма очистится. Собранные приложения останутся в «Моих приложениях».', 'Очистить')) reset();
  };

  /* ---------- донаты, меню, установка, обновления ---------- */
  $('mDonate').onclick = () => {
    const w = CONFIG.wallets || [];
    $('donateBody').innerHTML = '<p>MonoApp бесплатный и без рекламы. Если он сэкономил вам деньги, поддержите проект.</p>' + (w.length ? w.map((x, i) =>
      `<div class="qr"><canvas data-i="${i}"></canvas><div><b>${esc(x.label)}</b> <span class="muted">${esc(x.network)}</span><pre class="snippet" style="margin-top:6px">${esc(x.address)}</pre>
      <button class="chip" data-copy="${esc(x.address)}" style="margin-top:6px">Скопировать адрес</button></div></div>`).join('')
      + '<p class="note">Проверьте сеть перед переводом: перевод в криптовалюте не отменить.</p>' : '<p class="muted">Кошельки пока не указаны.</p>');
    for (const c of $('donateBody').querySelectorAll('canvas')) drawQr(c, w[c.dataset.i].address);
    $('dlgDonate').showModal();
  };
  $('donateBody').onclick = (e) => {
    const b = e.target.closest('[data-copy]');
    if (b) navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Адрес скопирован'));
  };
  $('mRepo').href = 'https://github.com/' + repoOfSite();
  $('mDesktop').href = 'https://github.com/' + repoOfSite() + '/releases/latest';
  $('mVersion').textContent = 'MonoApp ' + self.MONO_VERSION;

  let installPrompt = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; $('mInstall').hidden = false; });
  $('mInstall').onclick = () => { if (installPrompt) { installPrompt.prompt(); installPrompt = null; $('mInstall').hidden = true; } };

  function showUpdate(version, apply) {
    if (document.querySelector('.update')) return;
    const box = document.createElement('div');
    box.className = 'update';
    box.innerHTML = '<span>Вышла версия ' + esc(version) + '</span><button class="primary">Обновить</button>';
    box.querySelector('button').onclick = apply;
    document.body.appendChild(box);
  }

  if (window.monoDesktop) {
    // Программа для ПК: обновления из релизов GitHub.
    window.monoDesktop.onUpdate((u) => {
      if (u.type === 'available') showUpdate(u.version, () => window.monoDesktop.install());
      if (u.type === 'progress') toast('Загрузка обновления: ' + u.percent + '%', 1500);
      if (u.type === 'error') toast('Обновление: ' + u.message, 5000);
    });
    window.monoDesktop.check();
    $('mDesktop').hidden = true;
  } else if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const offer = (w) => showUpdate('новая', () => { w.postMessage('skip-waiting'); });
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      setInterval(() => reg.update().catch(() => {}), 30 * 60000);
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }

  /* ---------- запуск ---------- */
  (async function init() {
    applyTheme(local.get('theme', 'system'));
    await Store.open();
    const draft = Store.get('draft');
    if (draft && draft.config) {
      cfg = Object.assign(Factory.defaults(draft.config.url), draft.config);
      started = !!draft.started;
      editingId = draft.editingId && Store.get(draft.editingId) ? draft.editingId : null;
      privateRepo = !!draft.privateRepo;
      (draft.touched || []).forEach((k) => touched.add(k));
      if (draft.icon) {
        icon = { kind: draft.icon.kind, source: draft.icon.source, image: null, padding: draft.icon.padding == null ? 0.16 : draft.icon.padding };
        if (icon.source) icon.image = await Icon.load(icon.source).catch(() => null);
        if (!icon.image) icon.kind = 'letter';
      }
    }
    const shared = new URLSearchParams(location.search).get('url');
    fill();
    suggestColors(icon.image && icon.kind !== 'letter' ? Icon.palette(icon.image) : null);
    changed();
    renderAppsCount();
    if (shared) { $('url').value = shared; $('urlForm').requestSubmit(); }
    else if (!started) $('url').focus();
    // Незаконченные сборки продолжаем отслеживать.
    if (token()) for (const a of Store.apps()) if (a.status === 'building') watch(a.id, token(), null);
    if ('Notification' in window && Notification.permission === 'default' && Store.apps().length) {
      $('btnBuild').addEventListener('click', () => Notification.requestPermission().catch(() => {}), { once: true });
    }
  })();
})();
