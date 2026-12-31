/**
 * Prepara una nueva versión SemVer del proyecto.
 *
 * - Actualiza `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`,
 *   `src-tauri/Cargo.toml` y `src-tauri/Cargo.lock`.
 * - Verifica la sincronización resultante.
 * - Si el árbol de trabajo está limpio y se está en `main`, crea el commit
 *   `chore(release): vX.Y.Z` y el tag anotado `vX.Y.Z`.
 * - Con `--push` publica `main` y el tag (dispara el workflow de escritorio).
 *
 * Uso:
 *   node scripts/release.mjs 0.2.0 [--push] [--no-git]
 *
 * Recomendado: `npm run release -- 0.2.0` (y `--push` cuando el CI esté verde).
 */

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const requestedVersion = args.find((arg) => !arg.startsWith('--'));

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function run(command, commandArgs, options = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: root,
    encoding: 'utf8',
    stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    windowsHide: true,
  });
  if (result.error) fail(`No se pudo ejecutar ${command}: ${result.error.message}`);
  if (result.status !== 0) {
    if (options.allowFailure) return result;
    fail(`${command} ${commandArgs.join(' ')} falló (código ${result.status}).`);
  }
  return result;
}

function readJson(relativePath) {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8'));
}

function writeJson(relativePath, value) {
  writeFileSync(join(root, relativePath), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function parseSemver(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(value);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || '',
  };
}

function compareSemver(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }
  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;
  return a.prerelease.localeCompare(b.prerelease);
}

if (!requestedVersion) {
  fail('Indica la versión nueva. Ejemplo: node scripts/release.mjs 0.2.0 [--push]');
}
const next = parseSemver(requestedVersion);
if (!next) fail(`"${requestedVersion}" no es una versión SemVer válida (ejemplo: 0.2.0 o 0.2.0-beta.1).`);

const packageJson = readJson('package.json');
const current = parseSemver(packageJson.version);
if (!current) fail(`La versión actual de package.json no es SemVer: ${packageJson.version}`);
if (compareSemver(next, current) <= 0) {
  fail(`La versión nueva (${requestedVersion}) debe ser mayor que la actual (${packageJson.version}).`);
}

const version = requestedVersion;

if (!flags.has('--no-git')) {
  const status = run('git', ['status', '--porcelain'], { capture: true, allowFailure: true });
  if (status.status !== 0) fail('No se pudo consultar el estado de git.');
  if (status.stdout.trim()) {
    fail('El árbol de trabajo tiene cambios sin confirmar. Confírmalos o usa --no-git para solo actualizar archivos.');
  }
  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { capture: true, allowFailure: true });
  if (branch.status === 0 && branch.stdout.trim() !== 'main') {
    console.warn(`• Aviso: estás en la rama "${branch.stdout.trim()}", no en main.`);
  }
  const tagCheck = run('git', ['rev-parse', '-q', '--verify', `refs/tags/v${version}`], {
    capture: true,
    allowFailure: true,
  });
  if (tagCheck.status === 0) fail(`El tag v${version} ya existe; un tag publicado no se reutiliza.`);
}

// 1. package.json
packageJson.version = version;
writeJson('package.json', packageJson);

// 2. package-lock.json
if (readFileSync(join(root, 'package-lock.json'), 'utf8')) {
  const packageLock = readJson('package-lock.json');
  packageLock.version = version;
  if (packageLock.packages?.['']) packageLock.packages[''].version = version;
  writeJson('package-lock.json', packageLock);
}

// 3. src-tauri/tauri.conf.json
const tauriConfig = readJson('src-tauri/tauri.conf.json');
tauriConfig.version = version;
writeJson('src-tauri/tauri.conf.json', tauriConfig);

// 4. src-tauri/Cargo.toml (solo la sección [package])
const cargoTomlPath = join(root, 'src-tauri', 'Cargo.toml');
let cargoToml = readFileSync(cargoTomlPath, 'utf8');
const packageBlockRegex = /(\[package\][\s\S]*?^version\s*=\s*")[^"]+(")/m;
if (!packageBlockRegex.test(cargoToml)) fail('No se encontró la versión en [package] de src-tauri/Cargo.toml.');
cargoToml = cargoToml.replace(packageBlockRegex, `$1${version}$2`);
writeFileSync(cargoTomlPath, cargoToml, 'utf8');

// 5. src-tauri/Cargo.lock (entrada del paquete propio)
const cargoLockPath = join(root, 'src-tauri', 'Cargo.lock');
let cargoLock = readFileSync(cargoLockPath, 'utf8');
const lockBlockRegex = /(name = "padron-vehicular"\r?\nversion = ")[^"]+(")/;
if (!lockBlockRegex.test(cargoLock)) fail('No se encontró la entrada padron-vehicular en src-tauri/Cargo.lock.');
cargoLock = cargoLock.replace(lockBlockRegex, `$1${version}$2`);
writeFileSync(cargoLockPath, cargoLock, 'utf8');

// 6. Verificación de sincronización
run(process.execPath, [join(root, 'scripts', 'verify-version.mjs')]);

const changedFiles = [
  'package.json',
  'package-lock.json',
  'src-tauri/tauri.conf.json',
  'src-tauri/Cargo.toml',
  'src-tauri/Cargo.lock',
];

if (flags.has('--no-git')) {
  console.log(`✔ Versión ${version} escrita en ${changedFiles.length} archivos (sin commit ni tag por --no-git).`);
  process.exit(0);
}

run('git', ['add', ...changedFiles]);
run('git', ['commit', '-m', `chore(release): v${version}`]);
run('git', ['tag', '-a', `v${version}`, '-m', `Padrón Vehicular v${version}`]);
console.log(`✔ Commit y tag v${version} creados.`);

if (flags.has('--push')) {
  run('git', ['push', 'origin', 'main']);
  run('git', ['push', 'origin', `v${version}`]);
  console.log(`✔ main y v${version} publicados en origin. El workflow de escritorio publicará el release.`);
} else {
  console.log('Siguiente paso (cuando lint/tests/build estén verdes):');
  console.log(`   git push origin main && git push origin v${version}`);
  console.log('   (o repite con --push para hacerlo ahora)');
}
