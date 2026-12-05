/* Выпуск версии:  node scripts/release.js 1.1.0 "что нового" "ещё пункт"
 * Без аргументов только обновляет списки файлов (офлайн-режим и шаблон приложения). */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const WEB = ['index.html', 'manifest.webmanifest', 'css', 'js', 'vendor', 'icons', 'landing', 'factory'];

function files(entry) {
  const full = path.join(root, entry);
  if (fs.statSync(full).isFile()) return [entry];
  return fs.readdirSync(full).sort().flatMap((name) => files(entry + '/' + name));
}

const assets = () => WEB.flatMap(files).filter((f) => !/LICENSE|\.md$|js\/assets\.js$/.test(f));
const assetsText = () => '// Создаётся скриптом scripts/release.js\nself.APPONIK_ASSETS = ' + JSON.stringify(assets(), null, 1) + ';\n';

// Шаблон, который уходит в репозиторий приложения. config.json и иконки создаются для каждого приложения отдельно.
// Папки с точкой лежат как _github и _gitignore: GitHub Pages может не отдавать файлы, имя которых начинается с точки.
function template() {
  return files('factory').map((f) => f.slice('factory/'.length))
    .filter((f) => !/^(config\.json|icon(-foreground)?\.png|README\.md)$/.test(f))
    .map((src) => {
      const f = src.replace(/^_github\//, '.github/').replace(/^_gitignore$/, '.gitignore');
      const item = { path: f };
      if (src !== f) item.src = src;
      if (/\.(jar|png|ico)$/.test(f)) item.binary = true;
      if (f === 'android/gradlew') item.exec = true;
      return item;
    });
}
const templateText = () => '// Создаётся скриптом scripts/release.js\nself.FACTORY_FILES = ' + JSON.stringify(template(), null, 1) + ';\n';
const quote = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

function release(argv) {
  const [version, ...notes] = argv;
  const file = path.join(root, 'js/version.js');
  if (version) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Версия вида 1.1.0');
    if (!notes.length) throw new Error('Добавьте хотя бы одну строку «что нового»');
    let text = fs.readFileSync(file, 'utf8');
    text = text.replace(/APPONIK_VERSION\s*=\s*'[^']*'/, "APPONIK_VERSION = '" + version + "'")
      .replace(/APPONIK_NOTES\s*=\s*\[[\s\S]*?\];/, () => 'APPONIK_NOTES = [\n' + notes.map((n) => '  ' + quote(n) + ',\n').join('') + '];');
    fs.writeFileSync(file, text);
  }
  fs.writeFileSync(path.join(root, 'js/factory-files.js'), templateText());
  fs.writeFileSync(path.join(root, 'js/assets.js'), assetsText());
  console.log('Готово. Файлов для офлайна: ' + assets().length + ', в шаблоне приложения: ' + template().length);
}

module.exports = { assets, assetsText, files, template, templateText, WEB };
if (require.main === module) release(process.argv.slice(2));
