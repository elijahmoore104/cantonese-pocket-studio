#!/usr/bin/env node
// Verifies sw.js ASSETS stays in sync with styles/*.css, src/**/*.js, and root shell files.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_ROOT_ASSETS = [
  './index.html',
  './manifest.json',
  './icon.svg',
  './data/vocab-starter.json',
  './data/freq-hk-spoken.json',
];

function walkFiles(dirRel, ext) {
  const absDir = path.join(ROOT, dirRel);
  if (!fs.existsSync(absDir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const rel = path.posix.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel, ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(`./${rel}`);
    }
  }
  return results;
}

function parseSwAssets(swText) {
  const match = swText.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\];/);
  if (!match) {
    throw new Error('Could not find ASSETS array in sw.js.');
  }
  return Array.from(match[1].matchAll(/['"]([^'"]+)['"]/g), (m) => m[1]);
}

const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const listed = parseSwAssets(swText);
const listedSet = new Set(listed);

const expected = [
  ...REQUIRED_ROOT_ASSETS,
  ...walkFiles('styles', '.css'),
  ...walkFiles('src', '.js'),
];

const missing = expected.filter((asset) => !listedSet.has(asset));
const stale = listed.filter(
  (asset) => asset !== './' && !fs.existsSync(path.join(ROOT, asset.replace(/^\.\//, ''))),
);
const dupes = listed.filter((asset, i) => listed.indexOf(asset) !== i);

const cacheMatch = swText.match(/const\s+APP_CACHE\s*=\s*['"]([^'"]+)['"]/);
const versionText = fs.readFileSync(path.join(ROOT, 'src/version.js'), 'utf8');
const versionMatch = versionText.match(/export\s+const\s+APP_VERSION\s*=\s*['"]([^'"]+)['"]/);
const expectedCache = versionMatch ? `canto-studio-shell-v${versionMatch[1]}` : null;
const versionMismatch = !cacheMatch || !expectedCache || cacheMatch[1] !== expectedCache;

if (missing.length || stale.length || dupes.length || versionMismatch) {
  if (missing.length) console.error('Missing from sw.js ASSETS:\n  ' + missing.join('\n  '));
  if (stale.length) console.error('Stale paths in sw.js ASSETS:\n  ' + stale.join('\n  '));
  if (dupes.length) console.error('Duplicate entries in sw.js ASSETS:\n  ' + dupes.join('\n  '));
  if (versionMismatch) {
    console.error(
      `APP_CACHE mismatch: sw.js has "${cacheMatch?.[1] ?? 'missing'}", expected "${expectedCache ?? 'missing'}" from src/version.js.`,
    );
  }
  process.exit(1);
}

console.log(`PASS: sw.js precache manifest verified (${listed.length} assets, ${cacheMatch[1]}).`);
