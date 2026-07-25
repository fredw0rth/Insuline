// Copies the runtime dependencies out of node_modules and into vendor/, which is
// committed. The app loads these as plain <script> tags — never from a CDN. A CDN
// would be a third-party script (brief §1.5) and would break offline-complete (§2).
//
// vendor/ is committed deliberately: the phone must be able to install and run the
// app with no network and no npm. Re-run `npm run vendor` after changing a pinned
// version in package.json, then `npm run build`, then commit the result.

import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// React 18 is pinned deliberately: 18.3.1 is the last release to ship UMD builds,
// which is what lets us load React from a script tag without a bundler. Moving to
// React 19 would mean introducing a bundling step.
const FILES = [
  ['react/umd/react.production.min.js', 'react.production.min.js'],
  ['react-dom/umd/react-dom.production.min.js', 'react-dom.production.min.js'],
  ['dexie/dist/dexie.min.js', 'dexie.min.js'],
];

mkdirSync(join(root, 'vendor'), { recursive: true });

const versions = {};
for (const [from, to] of FILES) {
  copyFileSync(join(root, 'node_modules', from), join(root, 'vendor', to));
  const name = from.split('/')[0];
  versions[name] = pkg.devDependencies[name];
  console.log(`vendored ${to}  (${name}@${versions[name]})`);
}

console.log('\nRemember to bump CACHE_VERSION in sw.js so phones pick up the change.');
