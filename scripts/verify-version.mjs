/**
 * Verifica que la versión esté sincronizada en todos los lugares que la
 * declaran y, opcionalmente, que un tag de release coincida con ella.
 *
 * Uso:
 *   node scripts/verify-version.mjs
 *   node scripts/verify-version.mjs --tag v0.2.0
 *
 * Archivos comprobados:
 *   package.json · package-lock.json · src-tauri/tauri.conf.json ·
 *   src-tauri/Cargo.toml · src-tauri/Cargo.lock
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8'));
}

function readText(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

const packageJson = readJson('package.json');
const tauriConfig = readJson('src-tauri/tauri.conf.json');
const cargoToml = readText('src-tauri/Cargo.toml');
const cargoLock = readText('src-tauri/Cargo.lock');

const packageSection = cargoToml.split(/^\[/m).find((block) => block.startsWith('package]')) || '';
const cargoVersion = /^version\s*=\s*"([^"]+)"/m.exec(packageSection)?.[1] || '';
const cargoLockVersion =
  /name = "padron-vehicular"\r?\nversion = "([^"]+)"/.exec(cargoLock)?.[1] || '';

const versions = {
  'package.json': packageJson.version,
  'src-tauri/tauri.conf.json': tauriConfig.version,
  'src-tauri/Cargo.toml': cargoVersion,
  'src-tauri/Cargo.lock': cargoLockVersion,
};

if (existsSync(join(root, 'package-lock.json'))) {
  const packageLock = readJson('package-lock.json');
  versions['package-lock.json'] = packageLock.version;
  versions['package-lock.json (packages[""])'] = packageLock.packages?.['']?.version;
}

const expected = packageJson.version;
if (!expected || typeof expected !== 'string') {
  fail('package.json no tiene una versión válida.');
}

const mismatches = Object.entries(versions).filter(([, value]) => value !== expected);
if (mismatches.length > 0) {
  console.error('✖ La versión no está sincronizada. Debe ser la misma en todos los archivos:');
  for (const [file, value] of Object.entries(versions)) {
    console.error(`   - ${file}: ${value || '(ausente)'}`);
  }
  fail(`Valor esperado (package.json): ${expected}. Usa \`node scripts/release.mjs ${expected}\` o corrige los archivos.`);
}

const args = process.argv.slice(2);
const tagIndex = args.indexOf('--tag');
if (tagIndex !== -1) {
  const tag = (args[tagIndex + 1] || '').replace(/^refs\/tags\//, '');
  if (tag !== `v${expected}`) {
    fail(`El tag "${tag || '(vacío)'}" no coincide con la versión de la app (v${expected}).`);
  }
  console.log(`✔ Versión ${expected} sincronizada y tag ${tag} correcto.`);
} else {
  console.log(`✔ Versión ${expected} sincronizada en ${Object.keys(versions).length} archivos.`);
}
