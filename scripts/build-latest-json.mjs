/**
 * Prepara los archivos que se publican en un GitHub Release y genera
 * `latest.json`, el manifiesto que consulta el actualizador de Tauri.
 *
 * - Renombra los instaladores a nombres ASCII estables (sin espacios ni acentos)
 *   para que las URL de descarga sean predecibles.
 * - Exige la firma `.sig` de cada paquete del updater (Windows NSIS, Linux
 *   AppImage y macOS `.app.tar.gz`); si falta una firma, falla: nunca se publica
 *   un manifiesto sin firmar.
 * - Copia también los instaladores alternativos (MSI, DEB, DMG) y sus firmas
 *   para ofrecer descarga manual.
 *
 * Uso:
 *   node scripts/build-latest-json.mjs \
 *     --input release-assets \
 *     --output release-upload \
 *     --version 0.2.0 \
 *     --tag v0.2.0 \
 *     --repo wanglingtech/PV_Padron_Vehicular \
 *     --darwin-arch aarch64 \
 *     --notes-file docs/releases/v0.2.0.md
 *
 * Variables opcionales para pruebas: `--pub-date <ISO>` y `--base-url <url>`.
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_REPO = 'wanglingtech/PV_Padron_Vehicular';
const DARWIN_ARCHS = new Set(['aarch64', 'x86_64']);

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function findFile(files, predicate, label) {
  const matches = files.filter((file) => predicate(file.name));
  if (matches.length > 1) {
    throw new Error(`Hay más de un archivo para ${label}: ${matches.map((f) => f.name).join(', ')}`);
  }
  return matches[0] ?? null;
}

function readSignature(files, file, label) {
  const sig = files.find((candidate) => candidate.name === `${file.name}.sig`);
  if (!sig) {
    throw new Error(`Falta la firma ${file.name}.sig (${label}). ¿Se compiló con createUpdaterArtifacts y la clave de firma?`);
  }
  const content = readFileSync(sig.path, 'utf8').trim();
  if (!content) throw new Error(`La firma ${sig.name} está vacía.`);
  return { sig, content };
}

/**
 * Calcula los archivos renombrados y el contenido de `latest.json` sin tocar
 * el disco. Función pura: se puede probar con listas de archivos simuladas.
 *
 * @param {object} options
 * @param {Array<{name: string, path: string}>} options.files Archivos encontrados.
 * @param {string} options.version Versión SemVer de la app.
 * @param {string} options.tag Tag del release (p. ej. `v0.2.0`).
 * @param {string} options.repo Repositorio `owner/name` de GitHub.
 * @param {string} [options.notes] Notas de la versión para el aviso in-app.
 * @param {string} [options.pubDate] Fecha RFC 3339 (por defecto, ahora).
 * @param {string | null} [options.darwinArch] Arquitectura macOS (`aarch64` o `x86_64`).
 * @param {string | null} [options.baseUrl] URL base de descargas (por defecto, la del release).
 * @returns {{ manifest: object, copies: Array<{from: string, to: string}>, files: string[] }}
 */
export function buildReleasePlan({
  files,
  version,
  tag,
  repo,
  notes = '',
  pubDate,
  darwinArch = null,
  baseUrl = null,
}) {
  if (!version || !tag || !repo) {
    throw new Error('Faltan `version`, `tag` o `repo` para preparar el release.');
  }
  if (darwinArch !== null && !DARWIN_ARCHS.has(darwinArch)) {
    throw new Error(`--darwin-arch debe ser "aarch64" o "x86_64" (recibido: "${darwinArch}").`);
  }

  const base = (baseUrl || `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}`).replace(/\/+$/, '');
  const copies = [];
  const platforms = {};
  const outputNames = new Set();

  const addCopy = (from, to) => {
    if (outputNames.has(to)) throw new Error(`Nombre de salida duplicado: ${to}`);
    outputNames.add(to);
    copies.push({ from, to });
  };

  const addWithSignature = (file, label, newName) => {
    const { sig, content } = readSignature(files, file, label);
    addCopy(file.path, newName);
    addCopy(sig.path, `${newName}.sig`);
    return content;
  };

  const prefix = `padron-vehicular_${version}`;

  // Windows: el actualizador usa el instalador NSIS (instalación por usuario,
  // sin UAC). El MSI se publica solo como descarga manual.
  const nsis = findFile(files, (name) => /[-_]setup\.exe$/i.test(name), 'Windows NSIS');
  if (!nsis) throw new Error('No se encontró el instalador NSIS (*-setup.exe).');
  const nsisName = `${prefix}_x64-setup.exe`;
  platforms['windows-x86_64'] = {
    signature: addWithSignature(nsis, 'Windows NSIS', nsisName),
    url: `${base}/${encodeURIComponent(nsisName)}`,
  };

  const msi = findFile(files, (name) => /\.msi$/i.test(name), 'Windows MSI');
  if (msi) addWithSignature(msi, 'Windows MSI', `${prefix}_x64.msi`);

  // Linux: el actualizador usa el AppImage. El DEB es descarga manual.
  const appImage = findFile(files, (name) => /\.AppImage$/.test(name), 'Linux AppImage');
  if (!appImage) throw new Error('No se encontró el AppImage de Linux (*.AppImage).');
  const appImageName = `${prefix}_amd64.AppImage`;
  platforms['linux-x86_64'] = {
    signature: addWithSignature(appImage, 'Linux AppImage', appImageName),
    url: `${base}/${encodeURIComponent(appImageName)}`,
  };

  const deb = findFile(files, (name) => /\.deb$/i.test(name), 'Linux DEB');
  if (deb) addCopy(deb.path, `${prefix}_amd64.deb`);

  // macOS: el actualizador usa `*.app.tar.gz`; el DMG es descarga manual.
  const macTar = findFile(files, (name) => /\.app\.tar\.gz$/i.test(name), 'macOS .app.tar.gz');
  const dmg = findFile(files, (name) => /\.dmg$/i.test(name), 'macOS DMG');
  if (macTar || dmg) {
    if (!darwinArch) {
      throw new Error('Hay artefactos de macOS; indica `--darwin-arch aarch64` o `--darwin-arch x86_64`.');
    }
    if (macTar) {
      const macName = `${prefix}_${darwinArch}.app.tar.gz`;
      platforms[`darwin-${darwinArch}`] = {
        signature: addWithSignature(macTar, 'macOS .app.tar.gz', macName),
        url: `${base}/${encodeURIComponent(macName)}`,
      };
    }
    if (dmg) addCopy(dmg.path, `${prefix}_${darwinArch}.dmg`);
  }

  const manifest = {
    version,
    notes: notes.trim(),
    pub_date: pubDate || new Date().toISOString(),
    platforms,
  };

  return {
    manifest,
    copies,
    files: [...outputNames].sort(),
  };
}

function parseCli(argv) {
  const options = {};
  const withValue = new Map([
    ['--input', 'input'],
    ['--output', 'output'],
    ['--version', 'version'],
    ['--tag', 'tag'],
    ['--repo', 'repo'],
    ['--notes', 'notes'],
    ['--notes-file', 'notesFile'],
    ['--darwin-arch', 'darwinArch'],
    ['--base-url', 'baseUrl'],
    ['--pub-date', 'pubDate'],
  ]);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    const [flag, inlineValue] = arg.includes('=') ? arg.split(/=(.*)/s, 2) : [arg, undefined];
    if (!withValue.has(flag)) throw new Error(`Opción desconocida: ${arg}`);
    const value = inlineValue ?? argv[i + 1];
    if (value === undefined || (inlineValue === undefined && value.startsWith('--'))) {
      throw new Error(`Falta el valor de ${flag}`);
    }
    if (inlineValue === undefined) i += 1;
    options[withValue.get(flag)] = value;
  }
  return options;
}

function walkFiles(directory) {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      result.push({ name: entry.name, path: fullPath });
    }
  }
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

function printHelp() {
  console.log(
    [
      'Uso: node scripts/build-latest-json.mjs --input <dir> --output <dir> [opciones]',
      '',
      '  --input <dir>        Carpeta con los artefactos descargados (se lee recursivamente).',
      '  --output <dir>       Carpeta de salida con nombres ASCII y latest.json (se recrea).',
      `  --version <semver>   Versión (por defecto: package.json).`,
      '  --tag <tag>          Tag del release (por defecto: v<version>).',
      `  --repo <owner/repo>  Repositorio de GitHub (por defecto: ${DEFAULT_REPO}).`,
      '  --darwin-arch <arch> aarch64 o x86_64 si hay artefactos de macOS.',
      '  --notes <texto>      Notas de la versión para latest.json.',
      '  --notes-file <file>  Archivo Markdown con las notas (tiene prioridad sobre --notes).',
      '  --base-url <url>     URL base de descargas (por defecto, la del GitHub Release).',
      '  --pub-date <ISO>     Fecha RFC 3339 del manifiesto (por defecto, ahora).',
    ].join('\n')
  );
}

function main() {
  const options = parseCli(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  if (!options.input) fail('Falta --input <dir>.');
  if (!options.output) fail('Falta --output <dir>.');

  const packageJson = readJson(join(root, 'package.json'));
  const version = options.version || packageJson.version;
  const tag = options.tag || `v${version}`;
  const repo = options.repo || DEFAULT_REPO;
  const inputDir = resolve(options.input);
  const outputDir = resolve(options.output);
  if (!existsSync(inputDir) || !statSync(inputDir).isDirectory()) {
    fail(`No existe la carpeta de artefactos: ${inputDir}`);
  }
  if (inputDir === outputDir) fail('--input y --output deben ser carpetas distintas.');

  let notes = options.notes || '';
  if (options.notesFile) {
    const notesPath = resolve(options.notesFile);
    if (!existsSync(notesPath)) fail(`No existe el archivo de notas: ${notesPath}`);
    notes = readFileSync(notesPath, 'utf8');
  }
  if (!notes.trim()) {
    notes = `Novedades de la versión ${version}. Consulta las notas completas en la página de versiones del release.`;
  }
  if (notes.length > 6000) {
    notes = `${notes.slice(0, 5990).trimEnd()}…`;
  }

  const files = walkFiles(inputDir);
  if (files.length === 0) fail(`La carpeta ${inputDir} no tiene artefactos.`);

  let plan;
  try {
    plan = buildReleasePlan({
      files,
      version,
      tag,
      repo,
      notes,
      pubDate: options.pubDate,
      darwinArch: options.darwinArch ?? null,
      baseUrl: options.baseUrl ?? null,
    });
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  rmSync(outputDir, { recursive: true, force: true });
  mkdirSync(outputDir, { recursive: true });
  for (const copy of plan.copies) {
    copyFileSync(copy.from, join(outputDir, copy.to));
  }
  writeFileSync(join(outputDir, 'latest.json'), `${JSON.stringify(plan.manifest, null, 2)}\n`, 'utf8');

  console.log(`✔ ${plan.copies.length + 1} archivos preparados en ${outputDir}`);
  console.log(`  latest.json → versión ${plan.manifest.version}; plataformas: ${Object.keys(plan.manifest.platforms).join(', ')}`);
  for (const name of plan.files) console.log(`  · ${basename(name)}`);
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    main();
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
