// electron-builder never copies node_modules into extraResources, and the Next server needs its own.
// So the staged server is copied into the app's resources folder here, on every OS.
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  const { appOutDir, electronPlatformName, packager } = context;
  const resources =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
      : path.join(appOutDir, 'resources');
  const from = path.join(packager.projectDir, 'server');
  // verbatimSymlinks keeps the server's relative module links relative (see scripts/stage-desktop.mjs).
  fs.cpSync(from, path.join(resources, 'server'), { recursive: true, verbatimSymlinks: true });
};
