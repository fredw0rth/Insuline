// A static file server for local development. No dependencies — Node's own http
// module is entirely adequate for serving a directory of files.
//
// Serve over http://localhost, which browsers treat as a secure context, so service
// workers and persistent storage behave the same as they will over HTTPS on Pages.

import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8080);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

createServer((request, response) => {
  const url = new URL(request.url, `http://localhost:${port}`);
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';

  // normalize + prefix check: without it, a request for /../../etc/passwd would be
  // served happily.
  const filePath = join(root, normalize(pathname));
  if (!filePath.startsWith(root)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  const stat = statSync(filePath, { throwIfNoEntry: false });
  if (!stat || !stat.isFile()) {
    response.writeHead(404).end('Not found');
    return;
  }

  response.writeHead(200, {
    'Content-Type': TYPES[extname(filePath)] || 'application/octet-stream',
    // No caching in development: a stale service worker is confusing enough without
    // the HTTP cache joining in.
    'Cache-Control': 'no-store',
    // GitHub Pages will not send these, but developing under them means a CSP or
    // isolation mistake surfaces here rather than on the phone.
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(filePath).pipe(response);
}).listen(port, () => {
  console.log(`Insuline dev server: http://localhost:${port}`);
});
