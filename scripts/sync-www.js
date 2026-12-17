// Copies the flat web app into www/, which is what Capacitor bundles into the APK.
// The three source files stay at the repo root so the browser workflow is unchanged.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const FILES = ['index.html', 'styles.css', 'app.js'];

fs.mkdirSync(OUT, { recursive: true });
for (const file of FILES) {
  const from = path.join(ROOT, file);
  if (!fs.existsSync(from)) {
    console.error('missing source file: ' + file);
    process.exit(1);
  }
  fs.copyFileSync(from, path.join(OUT, file));
  console.log('www/' + file + '  (' + fs.statSync(path.join(OUT, file)).size + ' bytes)');
}
