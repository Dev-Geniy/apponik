// Готовит проекты под каждую платформу из config.json и icon.png.
// Запуск: node scripts/prepare.mjs android|desktop|ios|check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = process.argv[2] || 'check';
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, text) => {
  fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
  fs.writeFileSync(path.join(root, f), text);
};

function validate(cfg) {
  const errors = [];
  let url = null;
  try { url = new URL(cfg.url); } catch (e) { /* ниже */ }
  if (!url || !/^https?:$/.test(url.protocol)) errors.push('url: нужна полная ссылка, например https://example.com');
  if (!cfg.name || String(cfg.name).length > 50) errors.push('name: от 1 до 50 символов');
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(cfg.id || '')) errors.push('id: вида com.example.app (латиница, цифры, точки)');
  if (!/^\d+\.\d+\.\d+$/.test(cfg.version || '')) errors.push('version: вида 1.0.0');
  if (!Number.isInteger(cfg.build) || cfg.build < 1 || cfg.build > 2100000000) errors.push('build: целое число от 1');
  for (const key of ['themeColor', 'backgroundColor']) {
    if (cfg[key] && !/^#[0-9a-f]{6}$/i.test(cfg[key])) errors.push(key + ': цвет вида #4b3df5');
  }
  return errors;
}

const cfg = JSON.parse(read('config.json'));
const errors = validate(cfg);
if (errors.length) {
  console.error('Ошибки в config.json:\n- ' + errors.join('\n- '));
  process.exit(1);
}
const host = new URL(cfg.url).hostname;
const permissions = cfg.permissions || {};

async function sharp() {
  try { return (await import('sharp')).default; } catch (e) {
    console.error('Нужен пакет sharp: npm i --no-save sharp');
    process.exit(1);
  }
}

async function android() {
  const img = await sharp();
  const icon = path.join(root, 'icon.png');
  const fgFile = fs.existsSync(path.join(root, 'icon-foreground.png')) ? path.join(root, 'icon-foreground.png') : null;
  const res = 'android/app/src/main/res';
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [name, k] of Object.entries(densities)) {
    const dir = path.join(root, res, 'mipmap-' + name);
    fs.mkdirSync(dir, { recursive: true });
    await img(icon).resize(Math.round(48 * k), Math.round(48 * k)).png().toFile(path.join(dir, 'ic_launcher.png'));
    const fg = Math.round(108 * k);
    if (fgFile) {
      await img(fgFile).resize(fg, fg).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
    } else {
      // Без отдельного логотипа кладём иконку целиком в безопасную зону 72 из 108.
      const inner = Math.round(72 * k);
      const pad = Math.round((fg - inner) / 2);
      await img(icon).resize(inner, inner)
        .extend({ top: pad, bottom: fg - inner - pad, left: pad, right: fg - inner - pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
    }
  }
  write(res + '/mipmap-anydpi-v26/ic_launcher.xml', `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/icon_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`);
  write(res + '/values/icon.xml', `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="icon_background">${cfg.iconBackground || cfg.backgroundColor || '#ffffff'}</color>
</resources>
`);
  const extra = [];
  if (permissions.camera) extra.push('android.permission.CAMERA');
  if (permissions.microphone) extra.push('android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS');
  if (permissions.location) extra.push('android.permission.ACCESS_FINE_LOCATION', 'android.permission.ACCESS_COARSE_LOCATION');
  const manifest = 'android/app/src/main/AndroidManifest.xml';
  const lines = extra.map((p) => `    <uses-permission android:name="${p}" />`).join('\n');
  write(manifest, read(manifest).replace(/(<!-- extra-permissions:[^>]*-->)(\n {4}<uses-permission[^\n]*)*/, (m, marker) => marker + (lines ? '\n' + lines : '')));
  console.log('Android: ' + cfg.id + ' ' + cfg.version + ' (' + cfg.build + ')');
}

function desktop() {
  const d = cfg.desktop || {};
  const slug = cfg.id.split('.').pop().replace(/_/g, '-');
  const conf = {
    $schema: 'https://schema.tauri.app/config/2',
    productName: cfg.name,
    mainBinaryName: slug,
    version: cfg.version,
    identifier: cfg.id,
    build: { frontendDist: '../dist' },
    app: { withGlobalTauri: false, windows: [], security: { csp: null } },
    bundle: {
      active: true,
      targets: 'all',
      icon: ['icons/32x32.png', 'icons/128x128.png', 'icons/128x128@2x.png', 'icons/icon.icns', 'icons/icon.ico'],
      publisher: cfg.publisher || cfg.name,
      shortDescription: cfg.description || cfg.name,
      category: 'Utility',
      windows: {
        nsis: { installMode: 'currentUser', displayLanguageSelector: false, languages: ['Russian', 'English', 'Ukrainian'] },
        webviewInstallMode: { type: 'downloadBootstrapper', silent: true },
      },
    },
  };
  write('desktop/src-tauri/tauri.conf.json', JSON.stringify(conf, null, 2) + '\n');
  const cargo = 'desktop/src-tauri/Cargo.toml';
  write(cargo, read(cargo).replace(/^version = ".*"$/m, `version = "${cfg.version}"`));
  write('desktop/src-tauri/app.json', JSON.stringify({
    url: cfg.url,
    title: cfg.name,
    width: d.width || 1280,
    height: d.height || 820,
    resizable: d.resizable !== false,
    maximized: d.maximized === true,
    hosts: [host, ...(cfg.allowedHosts || [])],
    externalInBrowser: cfg.externalLinks !== 'app',
    userAgent: d.userAgent || null,
    lang: cfg.language || 'ru',
    color: cfg.themeColor || '#4b3df5',
  }, null, 2) + '\n');
  console.log('ПК: ' + cfg.name + ' ' + cfg.version);
}

async function ios() {
  const img = await sharp();
  const set = 'ios/BlockoApp/Assets.xcassets/AppIcon.appiconset';
  fs.mkdirSync(path.join(root, set), { recursive: true });
  // App Store не принимает иконку с прозрачностью: кладём на фон.
  await img(path.join(root, 'icon.png')).resize(1024, 1024).flatten({ background: cfg.iconBackground || cfg.backgroundColor || '#ffffff' })
    .png().toFile(path.join(root, set, 'icon-1024.png'));
  write(set + '/Contents.json', JSON.stringify({
    images: [{ filename: 'icon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
    info: { author: 'xcode', version: 1 },
  }, null, 2) + '\n');
  write('ios/BlockoApp/Config.swift', `// Создаётся из config.json скриптом scripts/prepare.mjs
import UIKit

enum Config {
    static let startURL = URL(string: ${JSON.stringify(cfg.url)})!
    static let hosts: [String] = ${JSON.stringify([host, ...(cfg.allowedHosts || [])])}
    static let externalInBrowser = ${cfg.externalLinks !== 'app'}
    static let pullToRefresh = ${cfg.pullToRefresh !== false}
    static let userAgentSuffix = ${JSON.stringify(cfg.userAgentSuffix || 'BlockoApp')}
    static let theme = UIColor(hex: ${JSON.stringify(cfg.themeColor || '#4b3df5')})
    static let background = UIColor(hex: ${JSON.stringify(cfg.backgroundColor || '#ffffff')})
}
`);
  const orient = { portrait: ['UIInterfaceOrientationPortrait'], landscape: ['UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight'] }[cfg.orientation]
    || ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight'];
  write('ios/project.yml', `name: App
options:
  bundleIdPrefix: ${cfg.id.split('.').slice(0, -1).join('.')}
  deploymentTarget:
    iOS: "15.0"
targets:
  App:
    type: application
    platform: iOS
    sources: [BlockoApp]
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: ${cfg.id}
        PRODUCT_NAME: App
        MARKETING_VERSION: "${cfg.version}"
        CURRENT_PROJECT_VERSION: "${cfg.build}"
        ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon
        GENERATE_INFOPLIST_FILE: YES
        INFOPLIST_KEY_CFBundleDisplayName: ${JSON.stringify(cfg.shortName || cfg.name)}
        INFOPLIST_KEY_UILaunchScreen_Generation: YES
        INFOPLIST_KEY_UISupportedInterfaceOrientations: "${orient.join(' ')}"
        INFOPLIST_KEY_NSCameraUsageDescription: ${JSON.stringify(permissions.camera ? 'Сайт просит доступ к камере' : '')}
        INFOPLIST_KEY_NSMicrophoneUsageDescription: ${JSON.stringify(permissions.microphone ? 'Сайт просит доступ к микрофону' : '')}
        INFOPLIST_KEY_NSLocationWhenInUseUsageDescription: ${JSON.stringify(permissions.location ? 'Сайт просит доступ к геолокации' : '')}
        TARGETED_DEVICE_FAMILY: "1,2"
        SWIFT_VERSION: "5.0"
`);
  console.log('iOS: ' + cfg.id);
}

if (target === 'android') await android();
else if (target === 'desktop') desktop();
else if (target === 'ios') await ios();
else if (target === 'check') console.log('config.json в порядке: ' + cfg.name + ' → ' + cfg.url);
else { console.error('Неизвестная цель: ' + target); process.exit(1); }
