/**
 * BlockoApp: необязательный бэкенд на Google Apps Script.
 * Открывает сайт по ссылке и отдаёт название, цвета, иконку и пару проверок, чтобы форма заполнилась сама.
 * Ничего не хранит, кроме кэша ответов на 6 часов.
 *
 * Развёртывание: «Новое развёртывание» → «Веб-приложение», запуск от имени «я», доступ «все».
 * Адрес, заканчивающийся на /exec, впишите в js/config.js → backendUrl.
 */

var CACHE_HOURS = 6;
var MAX_ICON_BYTES = 400 * 1024;
var UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 BlockoApp';

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.action === 'inspect') return json(inspect(p.url));
    if (p.action === 'ping') return json({ ok: true, time: new Date().toISOString() });
    return json({ ok: false, error: 'Неизвестное действие' });
  } catch (err) {
    return json({ ok: false, error: String(err.message || err).slice(0, 200) });
  }
}

function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function inspect(raw) {
  var url = normalize(raw);
  if (!url) throw new Error('Нужна ссылка вида https://example.com');
  if (isPrivate(url)) throw new Error('Внутренние адреса проверять нельзя');

  var cache = CacheService.getScriptCache();
  var key = 'i:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, url));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': UA }, validateHttpsCertificates: true });
  var status = res.getResponseCode();
  var headers = lower(res.getAllHeaders());
  var html = String(res.getContentText()).slice(0, 400000);
  var head = (html.match(/<head[\s\S]*?<\/head>/i) || [html.slice(0, 60000)])[0];

  var out = {
    ok: true,
    url: url,
    status: status,
    https: url.indexOf('https:') === 0,
    viewport: /<meta[^>]+name=["']?viewport/i.test(head),
    embeddable: !blocksFraming(headers),
    name: '',
    shortName: '',
    themeColor: meta(head, 'theme-color'),
    backgroundColor: '',
    manifest: false,
    icon: null,
  };

  var title = text(meta(head, 'og:site_name', 'property') || meta(head, 'application-name') || tag(head, 'title'));
  out.name = cleanTitle(title);
  out.shortName = text(meta(head, 'apple-mobile-web-app-title')) || out.name;

  var candidates = [];
  var manifestHref = link(head, 'manifest');
  if (manifestHref) {
    try {
      var m = JSON.parse(UrlFetchApp.fetch(resolve(url, manifestHref), { muteHttpExceptions: true, headers: { 'User-Agent': UA } }).getContentText());
      out.manifest = true;
      if (m.name) out.name = String(m.name).slice(0, 50);
      if (m.short_name) out.shortName = String(m.short_name).slice(0, 30);
      if (m.theme_color) out.themeColor = m.theme_color;
      if (m.background_color) out.backgroundColor = m.background_color;
      (m.icons || []).forEach(function (i) {
        var size = parseInt(String(i.sizes || '0').split('x')[0], 10) || 0;
        if (/svg/.test(i.type || i.src)) size = 512;
        candidates.push({ href: resolve(resolve(url, manifestHref), i.src), size: size, maskable: /maskable/.test(i.purpose || '') });
      });
    } catch (err) { /* манифест кривой: обойдёмся тегами */ }
  }
  allLinks(head).forEach(function (l) {
    if (!/icon/i.test(l.rel)) return;
    var size = parseInt(String(l.sizes || '0').split('x')[0], 10) || (/apple-touch/i.test(l.rel) ? 180 : /\.svg/i.test(l.href) ? 512 : 32);
    candidates.push({ href: resolve(url, l.href), size: size });
  });
  candidates.push({ href: resolve(url, '/apple-touch-icon.png'), size: 180, guess: true });
  candidates.push({ href: resolve(url, '/favicon.ico'), size: 16, guess: true });

  // Самая крупная не-маскируемая (у маскируемых большие поля), иначе любая.
  candidates.sort(function (a, b) { return (b.maskable ? 0 : 1) - (a.maskable ? 0 : 1) || b.size - a.size; });
  for (var i = 0; i < candidates.length && i < 6; i++) {
    var icon = fetchIcon(candidates[i].href);
    if (icon) { out.icon = icon; break; }
  }

  out.themeColor = color(out.themeColor);
  out.backgroundColor = color(out.backgroundColor);
  cache.put(key, JSON.stringify(out), CACHE_HOURS * 3600);
  return out;
}

function fetchIcon(href) {
  if (!href || isPrivate(href)) return null;
  try {
    var r = UrlFetchApp.fetch(href, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': UA } });
    if (r.getResponseCode() >= 400) return null;
    var blob = r.getBlob();
    var bytes = blob.getBytes();
    var type = String(lower(r.getAllHeaders())['content-type'] || blob.getContentType() || '').split(';')[0];
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)$/.test(type)) return null;
    if (bytes.length < 100 || bytes.length > MAX_ICON_BYTES) return null;
    return { mime: type, data: Utilities.base64Encode(bytes) };
  } catch (err) {
    return null;
  }
}

/* ---------- разбор HTML без зависимостей ---------- */
function attr(tagText, name) {
  var m = tagText.match(new RegExp('\\s' + name + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return m ? (m[2] || m[3] || m[4] || '') : '';
}
function meta(head, name, by) {
  var tags = head.match(/<meta\b[^>]*>/gi) || [];
  for (var i = 0; i < tags.length; i++) {
    if (attr(tags[i], by || 'name').toLowerCase() === name) return attr(tags[i], 'content');
  }
  return '';
}
function tag(head, name) {
  var m = head.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i'));
  return m ? m[1] : '';
}
function allLinks(head) {
  return (head.match(/<link\b[^>]*>/gi) || []).map(function (t) { return { rel: attr(t, 'rel'), href: attr(t, 'href'), sizes: attr(t, 'sizes') }; });
}
function link(head, rel) {
  var l = allLinks(head).filter(function (x) { return x.rel.toLowerCase() === rel; })[0];
  return l ? l.href : '';
}
function text(s) {
  return String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(+n); })
    .replace(/\s+/g, ' ').trim();
}
function cleanTitle(t) {
  // «Главная — Магазин» → «Магазин»: берём короткую часть заголовка.
  var parts = t.split(/\s[|—–·-]\s/).map(function (s) { return s.trim(); }).filter(String);
  if (parts.length > 1) parts.sort(function (a, b) { return a.length - b.length; });
  return (parts[0] || t).slice(0, 50);
}
function color(c) {
  c = String(c || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  if (/^#[0-9a-f]{3}$/.test(c)) return '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
  var m = c.match(/^rgba?\((\d+)\D+(\d+)\D+(\d+)/);
  if (m) return '#' + [m[1], m[2], m[3]].map(function (v) { return ('0' + (+v).toString(16)).slice(-2); }).join('');
  return '';
}
function blocksFraming(h) {
  var xfo = String(h['x-frame-options'] || '').toLowerCase();
  var csp = String(h['content-security-policy'] || '').toLowerCase();
  return /deny|sameorigin/.test(xfo) || /frame-ancestors\s+('none'|'self')/.test(csp);
}
function lower(h) {
  var o = {};
  Object.keys(h || {}).forEach(function (k) { o[k.toLowerCase()] = Array.isArray(h[k]) ? h[k].join(', ') : h[k]; });
  return o;
}
function normalize(s) {
  s = String(s || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (!/^https?:\/\/[^\s/?#]+\.[^\s/?#]+/i.test(s)) return '';
  return /^https?:\/\/[^/]+$/i.test(s) ? s + '/' : s; // без «/» в конце относительные ссылки собираются неверно
}
function resolve(base, href) {
  href = String(href || '').trim();
  if (!href) return '';
  if (/^https?:\/\//i.test(href)) return href;
  if (href.indexOf('//') === 0) return base.split(':')[0] + ':' + href;
  var origin = base.match(/^https?:\/\/[^/]+/i)[0];
  if (href.charAt(0) === '/') return origin + href;
  var path = base.replace(/[?#].*$/, '');
  var dir = /^https?:\/\/[^/]+$/i.test(path) ? path + '/' : path.replace(/[^/]*$/, '');
  return dir + href;
}
function isPrivate(u) {
  var host = (String(u).match(/^https?:\/\/([^/:?#]+)/i) || [])[1] || '';
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$)/i.test(host) || /\.local$|\.internal$/i.test(host);
}

/** Проверка из редактора: выберите test и нажмите «Выполнить». */
function test() {
  Logger.log(JSON.stringify(inspect('https://github.com'), null, 2).slice(0, 2000));
}
