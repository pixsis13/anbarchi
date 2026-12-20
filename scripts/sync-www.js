// Copies the web app into www/, which is what Capacitor bundles into the APK.
// The source files stay at the repo root so the browser workflow is unchanged.
// fonts/ and vendor/ are copied too: the packaged app must render with no network.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const FILES = ['index.html', 'styles.css', 'app.js'];
const DIRS = ['fonts', 'vendor'];

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  console.log(path.relative(ROOT, to).replace(/\\/g, '/') + '  (' + fs.statSync(to).size + ' bytes)');
}

fs.mkdirSync(OUT, { recursive: true });

for (const file of FILES) {
  const from = path.join(ROOT, file);
  if (!fs.existsSync(from)) {
    console.error('missing source file: ' + file);
    process.exit(1);
  }
  copyFile(from, path.join(OUT, file));
}

for (const dir of DIRS) {
  const from = path.join(ROOT, dir);
  if (!fs.existsSync(from)) {
    console.error('missing source directory: ' + dir);
    process.exit(1);
  }
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.toLowerCase().endsWith('.txt')) continue;
    copyFile(path.join(from, entry.name), path.join(OUT, dir, entry.name));
  }
}
