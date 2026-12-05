/* Проверки без браузера: node --test tests/test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const Factory = require('../js/factory.js');
const release = require('../scripts/release.js');

test('ссылки приводятся к полному виду', () => {
  assert.strictEqual(Factory.normalizeUrl('chernov.men'), 'https://chernov.men/');
  assert.strictEqual(Factory.normalizeUrl(' https://shop.example.com/catalog '), 'https://shop.example.com/catalog');
  assert.strictEqual(Factory.normalizeUrl('http://example.com'), 'http://example.com/');
  assert.strictEqual(Factory.normalizeUrl('просто текст'), null);
  assert.strictEqual(Factory.normalizeUrl('ftp://example.com'), null);
  assert.strictEqual(Factory.normalizeUrl('localhost'), null);
});

test('идентификатор и название по адресу', () => {
  const id = (u) => Factory.idFromUrl(Factory.normalizeUrl(u));
  assert.strictEqual(id('example.com'), 'com.example.webapp');
  assert.strictEqual(id('shop.example.com.ua'), 'ua.com.example.shop');
  assert.strictEqual(id('dev-geniy.github.io/mono-pen/'), 'io.github.dev_geniy.mono_pen');
  assert.strictEqual(id('class.example.com'), 'com.example.class_');
  assert.match(id('123.example.com'), /^com\.example\.x123$/);
  const name = (u) => Factory.nameFromUrl(Factory.normalizeUrl(u));
  assert.strictEqual(name('www.samostroy.shop'), 'Samostroy');
  assert.strictEqual(name('dev-geniy.github.io/mono-pen/'), 'Mono pen');
  for (const u of ['example.com', 'a.b.c.example.org', 'xn--80ak6aa92e.com', 'dev-geniy.github.io/mono-pen/']) {
    assert.deepStrictEqual(Factory.validate(Factory.defaults(u)), {}, u);
  }
});

test('проверка настроек находит ошибки', () => {
  const cfg = Factory.defaults('example.com');
  assert.deepStrictEqual(Factory.validate(cfg), {});
  const bad = Object.assign({}, cfg, { id: 'Com.Example', version: '1.0', build: 0, themeColor: 'red', name: '', platforms: {} });
  const e = Factory.validate(bad);
  for (const k of ['id', 'version', 'build', 'themeColor', 'name', 'platforms']) assert.ok(e[k], k);
});

test('config.json чистый и в постоянном порядке', () => {
  const c = Factory.clean(Object.assign(Factory.defaults('example.com'), {
    allowedHosts: 'https://pay.example.org/path,  accounts.google.com  , мусор', lolz: 1, orientation: 'diagonal', language: 'de',
  }));
  assert.deepStrictEqual(c.allowedHosts, ['pay.example.org', 'accounts.google.com']);
  assert.strictEqual(c.orientation, 'auto');
  assert.strictEqual(c.language, 'ru');
  assert.ok(!('lolz' in c));
  assert.deepStrictEqual(Object.keys(c.platforms), ['android', 'windows', 'linux', 'macos', 'ios']);
  assert.strictEqual(Factory.bump('1.2.9'), '1.2.10');
});

test('шаблон приложения: список совпадает с файлами', () => {
  const text = fs.readFileSync(path.join(root, 'js/factory-files.js'), 'utf8');
  assert.strictEqual(text, release.templateText(), 'запустите node scripts/release.js');
  const list = release.template();
  for (const f of list) assert.ok(fs.existsSync(path.join(root, 'factory', f.src || f.path)), f.path);
  const paths = list.map((f) => f.path);
  for (const must of ['.github/workflows/build.yml', '.gitignore', 'android/gradlew', 'android/gradle/wrapper/gradle-wrapper.jar', 'scripts/prepare.mjs', 'desktop/src-tauri/src/main.rs']) {
    assert.ok(paths.includes(must), must);
  }
  assert.ok(list.find((f) => f.path === 'android/gradlew').exec);
  assert.ok(list.find((f) => f.path.endsWith('.jar')).binary);
});

test('проект собирается из шаблона и иконок', async () => {
  const cfg = Factory.defaults('https://chernov.men');
  const files = await Factory.build(cfg, release.template(),
    (p, binary) => (binary ? new Uint8Array(fs.readFileSync(path.join(root, 'factory', p))) : fs.readFileSync(path.join(root, 'factory', p), 'utf8')),
    { icon: new Uint8Array([137, 80, 78, 71]), foreground: new Uint8Array([137, 80, 78, 71]) }, 'me/chernov-app');
  const by = Object.fromEntries(files.map((f) => [f.path, f]));
  assert.ok(by['.github/workflows/build.yml'].data.includes('name: Сборка приложения'));
  assert.strictEqual(JSON.parse(by['config.json'].data).id, 'men.chernov.webapp');
  assert.strictEqual(by['android/gradlew'].mode, '100755');
  assert.ok(by['README.md'].data.includes('https://github.com/me/chernov-app/releases/latest'));
  assert.ok(by['icon.png'].binary && by['icon-foreground.png'].binary);
});

test('prepare.mjs готовит ПК-версию и отклоняет плохой config.json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apponik-'));
  fs.cpSync(path.join(root, 'factory'), dir, { recursive: true });
  const cfg = Factory.clean(Object.assign(Factory.defaults('https://example.com'), { name: 'Чернов Агенция', allowedHosts: ['pay.example.org'] }));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  fs.writeFileSync(path.join(dir, 'icon.png'), 'png');
  execFileSync(process.execPath, ['scripts/prepare.mjs', 'desktop'], { cwd: dir });
  const conf = JSON.parse(fs.readFileSync(path.join(dir, 'desktop/src-tauri/tauri.conf.json'), 'utf8'));
  assert.strictEqual(conf.productName, 'Чернов Агенция');
  assert.strictEqual(conf.identifier, 'com.example.webapp');
  assert.strictEqual(conf.mainBinaryName, 'webapp');
  const app = JSON.parse(fs.readFileSync(path.join(dir, 'desktop/src-tauri/app.json'), 'utf8'));
  assert.deepStrictEqual(app.hosts, ['example.com', 'pay.example.org']);
  assert.match(fs.readFileSync(path.join(dir, 'desktop/src-tauri/Cargo.toml'), 'utf8'), /^version = "1\.0\.0"$/m);

  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(Object.assign({}, cfg, { id: 'плохой id' })));
  assert.throws(() => execFileSync(process.execPath, ['scripts/prepare.mjs', 'check'], { cwd: dir, stdio: 'pipe' }));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ключ подписи: PKCS12 открывается паролем, кириллица в имени не ломает контейнер', async () => {
  // Сборка forge для браузера: запускаем её в отдельном контексте, похожем на страницу.
  const page = vm.createContext({ crypto: require('crypto').webcrypto, navigator: { userAgent: 'node' }, setTimeout, clearTimeout, setInterval, clearInterval, console });
  page.window = page.self = page;
  vm.runInContext(fs.readFileSync(path.join(root, 'vendor/forge.min.js'), 'utf8'), page);
  const forge = page.forge;
  const Keystore = require('../js/keystore.js');
  const key = await Keystore.create({ forge, subtle: require('crypto').webcrypto.subtle, name: 'Чернов Агенция' });
  assert.strictEqual(key.password.length, 24);
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(key.base64)), true, key.password);
  const bags = p12.getBags({ friendlyName: 'app' }).friendlyName;
  assert.ok(bags.length >= 1);
  assert.throws(() => forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(key.base64)), true, 'не тот пароль'));
});

test('секреты GitHub: запечатанный конверт открывается ключом получателя', () => {
  const nacl = require('../vendor/nacl.min.js');
  const SealedBox = require('../vendor/sealedbox.js');
  const me = nacl.box.keyPair();
  const msg = new TextEncoder().encode('пароль 123');
  const sealed = SealedBox.seal(msg, me.publicKey, nacl);
  const epk = sealed.slice(0, 32);
  const both = new Uint8Array(64);
  both.set(epk, 0);
  both.set(me.publicKey, 32);
  const nonce = SealedBox.blake2b(both, null, 24);
  const open = nacl.box.open(sealed.slice(32), nonce, epk, me.secretKey);
  assert.strictEqual(new TextDecoder().decode(open), 'пароль 123');
});

test('бэкенд: разбор адресов и цветов', () => {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'backend/Code.gs'), 'utf8'), ctx);
  assert.strictEqual(ctx.normalize('chernov.men'), 'https://chernov.men/');
  assert.strictEqual(ctx.resolve('https://chernov.men/', 'img/face.png'), 'https://chernov.men/img/face.png');
  assert.strictEqual(ctx.resolve('https://a.com/blog/post', '../x.png'), 'https://a.com/blog/../x.png');
  assert.strictEqual(ctx.resolve('https://a.com', '/i.png'), 'https://a.com/i.png');
  assert.strictEqual(ctx.color('#ABC'), '#aabbcc');
  assert.strictEqual(ctx.color('rgb(75, 61, 245)'), '#4b3df5');
  assert.strictEqual(ctx.cleanTitle('Главная — Самострой Шоп'), 'Главная');
  assert.ok(ctx.isPrivate('http://192.168.1.5/'));
  assert.ok(ctx.isPrivate('http://localhost:3000'));
  assert.ok(!ctx.isPrivate('https://example.com'));
  assert.ok(ctx.blocksFraming({ 'x-frame-options': 'DENY' }));
  assert.ok(!ctx.blocksFraming({}));
});

test('офлайн-список и версия на месте', () => {
  const self = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/assets.js'), 'utf8'), { self });
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/version.js'), 'utf8'), { self });
  assert.match(self.APPONIK_VERSION, /^\d+\.\d+\.\d+$/);
  for (const f of self.APPONIK_ASSETS) assert.ok(fs.existsSync(path.join(root, f)), f);
  assert.ok(self.APPONIK_ASSETS.includes('factory/_github/workflows/build.yml'));
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/<script src="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(root, m[1])), m[1]);
});
