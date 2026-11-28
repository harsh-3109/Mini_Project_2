/**
 * vendor.js - copies the two Firebase compat scripts out of node_modules into
 * js/vendor/ so the pages work without an internet connection (demo mode)
 * and without a bundler.
 *
 * Run it once after "npm install":   npm run vendor
 */
const fs = require('fs');
const path = require('path');

const source = path.join(__dirname, '..', 'node_modules', 'firebase');
const target = path.join(__dirname, '..', 'js', 'vendor');
const files = ['firebase-app-compat.js', 'firebase-auth-compat.js'];

fs.mkdirSync(target, { recursive: true });

for (const file of files) {
  const from = path.join(source, file);
  const to = path.join(target, file);
  if (!fs.existsSync(from)) {
    console.error(`Missing ${file} in node_modules/firebase - run "npm install" first.`);
    process.exit(1);
  }
  fs.copyFileSync(from, to);
  console.log(`copied ${file} -> js/vendor/${file}`);
}
