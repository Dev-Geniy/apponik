'use strict';
const { version, notes, repo } = require('./version.js');
const [owner, name] = repo.split('/');

module.exports = {
  appId: 'io.github.devgeniy.monoapp',
  productName: 'MonoApp',
  extraMetadata: { version },
  directories: { output: 'dist' },
  files: ['main.js', 'preload.js', 'app-info.json', 'app/**/*'],
  publish: [{ provider: 'github', owner, repo: name, releaseType: 'release' }],
  releaseInfo: { releaseNotes: notes.join('\n') },
  win: { target: 'nsis' },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: true,
    artifactName: 'MonoApp-setup-${version}.${ext}',
    shortcutName: 'MonoApp',
  },
  linux: { target: 'AppImage', category: 'Utility', artifactName: 'MonoApp-${version}.${ext}' },
};
