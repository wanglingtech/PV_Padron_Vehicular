/**
 * Prepara las claves de firma del actualizador de Tauri sin guardar secretos
 * en el repositorio.
 *
 * - Genera el par de claves (minisign) con `tauri signer generate` en
 *   `<HOME>/.tauri/` (o en `PV_SIGNING_DIR` si se define).
 * - La clave privada y su contraseña NUNCA se imprimen ni viven dentro del
 *   repositorio; solo la clave pública se copia a `src-tauri/tauri.conf.json`
 *   (`plugins.updater.pubkey`), que es información pública.
 * - Si no se define `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, genera una contraseña
 *   aleatoria y la guarda junto a la clave (`*.key.password`) para que el
 *   responsable la copie a los secretos de GitHub y a un almacén seguro.
 *
 * Uso:
 *   node scripts/setup-signing.mjs [--write-config] [--print] [--check] [--force]
 *
 *   --write-config  Copia la clave pública a src-tauri/tauri.conf.json.
 *   --print         Imprime la clave pública (segura de compartir).
 *   --check         Verifica que existan las claves y que coincidan con la
 *                   configuración; no genera nada. Código 1 si falta algo.
 *   --force         Regenera la clave aunque ya exista. ¡Peligro!: las
 *                   instalaciones anteriores dejarán de aceptar actualizaciones
 *                   firmadas con la clave nueva.
 *
 * Secretos para GitHub Actions (Settings → Secrets and variables → Actions):
 *   TAURI_SIGNING_PRIVATE_KEY           Contenido completo de `padron-vehicular.key`.
 *   TAURI_SIGNING_PRIVATE_KEY_PASSWORD  Contenido de `padron-vehicular.key.password`
 *                                       (si la clave tiene contraseña).
 *
 * Tras generar las claves, el workflow `.github/workflows/desktop.yml` firma
 * los paquetes del updater y publica `latest.json` al crear un tag `v*`.
 */

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const tauriConfigPath = resolve(root, 'src-tauri', 'tauri.conf.json');
const defaultKeysDir = join(homedir(), '.tauri');
const keysDir = resolve(process.env.PV_SIGNING_DIR || defaultKeysDir);
const keyPath = join(keysDir, 'padron-vehicular.key');
const pubPath = `${keyPath}.pub`;
const passwordPath = `${keyPath}.password`;

function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

function isInsideRepo(target) {
  const rel = relative(root, target);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function readTauriConfig() {
  return JSON.parse(readFileSync(tauriConfigPath, 'utf8'));
}

function configuredPubkey() {
  try {
    return String(readTauriConfig()?.plugins?.updater?.pubkey || '').trim();
  } catch {
    return '';
  }
}

function readPubkey() {
  return existsSync(pubPath) ? readFileSync(pubPath, 'utf8').trim() : '';
}

function writeConfigPubkey(pubkey) {
  const config = readTauriConfig();
  config.plugins = config.plugins || {};
  config.plugins.updater = { ...(config.plugins.updater || {}), pubkey };
  writeFileSync(tauriConfigPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

function check() {
  if (!existsSync(keyPath)) fail(`No existe la clave privada del updater en ${keyPath}.`);
  if (!existsSync(pubPath)) fail(`No existe la clave pública del updater en ${pubPath}.`);
  const pubkey = readPubkey();
  if (!pubkey) fail('La clave pública está vacía.');
  if (configuredPubkey() !== pubkey) {
    fail(
      'La clave pública configurada en src-tauri/tauri.conf.json no coincide con la clave generada. ' +
        'Ejecuta `npm run firmar:config` para sincronizarla.'
    );
  }
  const password = process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD || '';
  const hasPasswordFile = existsSync(passwordPath);
  if (!password && !hasPasswordFile) {
    fail(
      'No hay contraseña para la clave privada. Define TAURI_SIGNING_PRIVATE_KEY_PASSWORD ' +
        'o restaura el archivo .key.password.'
    );
  }
  console.log('✔ Claves del updater presentes y sincronizadas con tauri.conf.json.');
  console.log('  Recuerda configurar TAURI_SIGNING_PRIVATE_KEY y TAURI_SIGNING_PRIVATE_KEY_PASSWORD en GitHub.');
}

function ensureKeys() {
  if (isInsideRepo(keyPath)) {
    fail(
      `La clave privada no puede guardarse dentro del repositorio (${keyPath}). ` +
        'Usa la carpeta por defecto (~/.tauri) o define PV_SIGNING_DIR fuera del proyecto.'
    );
  }
  mkdirSync(keysDir, { recursive: true });

  if (existsSync(keyPath) && !args.has('--force')) {
    console.log(`• Ya existe una clave privada en ${keyPath}; no se sobrescribe (usa --force solo si es intencional).`);
    return;
  }

  // Contraseña: la del entorno, la guardada antes o una nueva aleatoria.
  let password = process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD || '';
  const passwordFromEnv = Boolean(password);
  if (!password && existsSync(passwordPath) && !args.has('--force')) {
    password = readFileSync(passwordPath, 'utf8').trim();
  }
  if (!password) {
    password = randomBytes(24).toString('base64url');
  }
  if (!passwordFromEnv) {
    writeFileSync(passwordPath, `${password}\n`, { encoding: 'utf8', mode: 0o600 });
    try {
      chmodSync(passwordPath, 0o600);
    } catch {
      // En Windows los permisos POSIX no aplican; la carpeta del perfil ya es del usuario.
    }
  }

  const cliPkgPath = join(root, 'node_modules', '@tauri-apps', 'cli', 'package.json');
  if (!existsSync(cliPkgPath)) {
    fail('Falta @tauri-apps/cli en node_modules. Ejecuta `npm install` antes.');
  }
  const cliPkg = JSON.parse(readFileSync(cliPkgPath, 'utf8'));
  const cliEntry = resolve(dirname(cliPkgPath), cliPkg.bin?.tauri || 'tauri.js');
  const result = spawnSync(
    process.execPath,
    [cliEntry, 'signer', 'generate', '--ci', '--force', '-p', password, '-w', keyPath],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password },
      windowsHide: true,
    }
  );
  if (result.error) fail(`No se pudo ejecutar tauri signer generate: ${result.error.message}`);
  if (result.status !== 0) {
    fail(`tauri signer generate falló:\n${result.stderr || result.stdout || '(sin salida)'}`);
  }
  if (!existsSync(keyPath) || !existsSync(pubPath)) {
    fail('tauri signer generate no creó los archivos esperados.');
  }
  console.log(`✔ Par de claves del updater generado en ${keysDir}`);
  console.log(`  Privada:    ${keyPath} (secreta, fuera del repositorio)`);
  console.log(`  Pública:    ${pubPath}`);
  if (!passwordFromEnv) {
    console.log(`  Contraseña: ${passwordPath} (cópiala a un almacén seguro y bórrala si no la necesitas localmente)`);
  }
}

function main() {
  if (args.has('--check')) {
    check();
    return;
  }

  if (!args.has('--print')) {
    ensureKeys();
  }

  const pubkey = readPubkey();
  if (!pubkey) {
    fail(`No se encontró la clave pública en ${pubPath}. Genera las claves primero.`);
  }

  if (args.has('--write-config') || !configuredPubkey()) {
    writeConfigPubkey(pubkey);
    console.log('✔ Clave pública escrita en src-tauri/tauri.conf.json → plugins.updater.pubkey');
  } else if (configuredPubkey() !== pubkey) {
    console.log('• La clave pública configurada difiere de la generada. Usa --write-config para actualizarla.');
  }

  if (args.has('--print') || (!args.has('--write-config') && !configuredPubkey())) {
    console.log('\nClave pública (segura de compartir):');
    console.log(pubkey);
  }

  console.log('\nSiguientes pasos:');
  console.log('  1. En GitHub → Settings → Secrets and variables → Actions crea:');
  console.log('       TAURI_SIGNING_PRIVATE_KEY          = contenido de padron-vehicular.key');
  console.log('       TAURI_SIGNING_PRIVATE_KEY_PASSWORD = contenido de padron-vehicular.key.password');
  console.log('  2. Guarda una copia de respaldo de ambas fuera de este equipo.');
  console.log('  3. Publica una versión con: npm run release -- 0.2.0');
}

try {
  main();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
