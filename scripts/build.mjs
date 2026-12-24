#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// Turing-Tissue — Zero-Dependency Static Site Builder
//
// Emits a completely self-contained, subpath-safe static bundle in `dist/`
// using Node's built-in `stripTypeScriptTypes`, so the deployed page executes
// the exact Dafny-verified `src/core/tissueKernel.ts` logic with zero
// external build tools.
// ═══════════════════════════════════════════════════════════════════════════

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const TS_MODULES = [
  { src: 'src/core/tissueKernel.ts', out: 'src/core/tissueKernel.js' },
  { src: 'src/compiler/dsl.ts', out: 'src/compiler/dsl.js' },
  { src: 'src/sim/tissueEngine.ts', out: 'src/sim/tissueEngine.js' },
  { src: 'web/app.ts', out: 'app.js' },
];

/**
 * Rewrites TypeScript module specifiers (`.ts` -> `.js`) and root-absolute
 * `/src/...` imports into subpath-safe relative `./src/...` imports.
 */
function rewriteImportsForStatic(jsCode, outRelPath) {
  const fromDir = path.posix.dirname(outRelPath);
  return jsCode.replace(
    /(\bfrom\s+['"])([^'"]+)(['"])/g,
    (_match, prefix, spec, suffix) => {
      let next = spec;
      if (next.startsWith('/src/')) {
        const rel = path.posix.relative(fromDir, next.slice(1));
        next = rel.startsWith('.') ? rel : `./${rel}`;
      }
      if (next.endsWith('.ts')) {
        next = `${next.slice(0, -3)}.js`;
      }
      return `${prefix}${next}${suffix}`;
    },
  );
}

// Clean & recreate dist/
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

// 1. Transpile (type-strip) all TypeScript ES modules
for (const entry of TS_MODULES) {
  const srcPath = path.join(ROOT, entry.src);
  const outPath = path.join(DIST, entry.out);
  const raw = fs.readFileSync(srcPath, 'utf8');
  const stripped = stripTypeScriptTypes(raw, { mode: 'strip' });
  const rewritten = rewriteImportsForStatic(stripped, entry.out);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, rewritten, 'utf8');
}

// 2. Copy CSS verbatim
fs.copyFileSync(path.join(ROOT, 'web', 'style.css'), path.join(DIST, 'style.css'));

// 3. Copy index.html with subpath-safe relative asset URLs
const htmlRaw = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
const htmlStatic = htmlRaw
  .replace('href="/style.css"', 'href="./style.css"')
  .replace('src="/app.ts"', 'src="./app.js"');
fs.writeFileSync(path.join(DIST, 'index.html'), htmlStatic, 'utf8');

// 4. Add .nojekyll and CNAME for GitHub Pages custom domain
fs.writeFileSync(path.join(DIST, '.nojekyll'), '', 'utf8');
const cnamePath = path.join(ROOT, 'web', 'CNAME');
if (fs.existsSync(cnamePath)) {
  fs.copyFileSync(cnamePath, path.join(DIST, 'CNAME'));
}

console.log(`Built static site in ${DIST}:`);
for (const f of ['index.html', 'style.css', 'CNAME', ...TS_MODULES.map((m) => m.out)]) {
  const bytes = fs.statSync(path.join(DIST, f)).size;
  console.log(`  - ${f} (${(bytes / 1024).toFixed(1)} KB)`);
}
