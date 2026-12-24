#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Zero-Dependency Dev Server
//
// Serves `web/` and `src/` directly as native browser ES Modules, using
// Node 26's built-in `stripTypeScriptTypes` so the browser runs the EXACT
// Dafny-verified `src/core/tissueKernel.ts` with zero build divergence.
// ═══════════════════════════════════════════════════════════════════════════

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
let port = Number(process.env.PORT || 4173);
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--port' && args[i + 1]) {
    port = Number(args[i + 1]);
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.ts': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.dfy': 'text/plain; charset=utf-8',
};

function resolveRequestPath(urlPathname) {
  const clean = decodeURIComponent(urlPathname.split('?')[0]);
  if (clean === '/' || clean === '/index.html') {
    return path.join(ROOT, 'web', 'index.html');
  }
  // Allow serving /web/*, /src/*, or /favicon.svg safely inside ROOT
  const rel = clean.startsWith('/src/') || clean.startsWith('/web/')
    ? clean.slice(1)
    : path.join('web', clean.slice(1));
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep) && full !== ROOT) {
    return null;
  }
  return full;
}

const server = http.createServer((req, res) => {
  const fullPath = resolveRequestPath(req.url || '/');
  if (!fullPath) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end(`Not found: ${req.url}`);
      return;
    }

    const ext = path.extname(fullPath);
    const mime = MIME[ext] || 'application/octet-stream';

    if (ext === '.ts') {
      try {
        const stripped = stripTypeScriptTypes(data.toString('utf8'), { mode: 'strip' });
        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': 'no-cache',
        });
        res.end(stripped);
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(`TypeScript strip error in ${fullPath}: ${e.message}`);
      }
      return;
    }

    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Turing-Tissue Observatory running at http://127.0.0.1:${port}`);
});
