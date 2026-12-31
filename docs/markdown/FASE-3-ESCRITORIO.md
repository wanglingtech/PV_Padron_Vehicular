# Fase 3 — Aplicación de escritorio

Estado (30-12-2026): **contenedor, actualizador firmado y pipeline de release implementados**; instaladores NSIS `.exe` y MSI generados. La app
de escritorio reutiliza exactamente el mismo frontend y el mismo cliente API que
la web; no hay una segunda interfaz que mantener. El aviso de actualización, la
descarga con confirmación, el progreso real, la cancelación antes de instalar y
el workflow que firma y publica `latest.json` ya están en el repositorio. Falta
**ejecutar un release real** con los secretos de firma configurados en GitHub,
probar la actualización sobre una instalación anterior, la aceptación en un
equipo destino y la firma de código/notarización donde aplique.

---

## 1. Qué se reutiliza

```mermaid
flowchart LR
    A["SPA React<br/>(mismo código)"] --> B["Tauri WebView"]
    A --> C["apiFetch()<br/>VITE_API_BASE_URL"]
    C --> D["API Express<br/>+ PostgreSQL"]
    B --> E["SQLite local<br/>tauri-plugin-sql"]
    E -. "cola de sincronización" .-> D
```

| Pieza | Web | Escritorio |
| :--- | :--- | :--- |
| Interfaz | `frontend/src/` | El mismo `dist/` |
| Datos | `apiFetch()` al mismo origen | `VITE_API_BASE_URL` + Bearer |
| Almacén local | IndexedDB (caché + outbox) | SQLite espejo + IndexedDB |
| Impresión | Descarga / diálogo del navegador | Diálogo del sistema |

---

## 2. Compilar el instalador

Requisitos ya presentes en el equipo de desarrollo:

- Rust **1.100.0** (`rustup default stable`); el `Cargo.toml` declara
  `rust-version = "1.90"` porque `tauri-plugin-updater` 2.14 lo exige.
- Visual Studio Build Tools con MSVC **14.44** (`cl.exe` y `link.exe`).
- Node 20+.

```bash
# 1. Build del frontend + servidor (incluye dist/sw.js y dist/version.json)
npm run build

# 2. Instalador (NSIS + MSI). Sin clave privada: no genera artefactos de updater.
npm run desktop:build

# Artefactos:
# src-tauri/target/release/bundle/nsis/*-setup.exe
# src-tauri/target/release/bundle/msi/*.msi
```

Para generar además los artefactos firmados del actualizador en local (opcional;
el CI lo hace con `src-tauri/tauri.release.conf.json`):

```bash
npm run firmar:verificar   # comprueba claves y coincidencia con la pubkey
npm run firmar:updater     # guía para generar/rotar claves fuera del repo
TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/padron-vehicular.key)" \
TAURI_SIGNING_PRIVATE_KEY_PASSWORD="..." \
npx tauri build --config src-tauri/tauri.release.conf.json
```

Primera compilación verificada en este equipo (Rust 1.100.0 + MSVC 14.44):

| Artefacto | Ruta | Tamaño |
| :--- | :--- | ---: |
| Instalador NSIS | `src-tauri/target/release/bundle/nsis/Padrón Vehicular_0.1.0_x64-setup.exe` | 3.29 MiB |
| Instalador MSI | `src-tauri/target/release/bundle/msi/Padrón Vehicular_0.1.0_x64_en-US.msi` | 4.21 MiB |
| Ejecutable | `src-tauri/target/release/padron-vehicular.exe` | — |

La primera compilación de release tarda ≈45 min porque compila todo el árbol de
Rust; las siguientes reutilizan `src-tauri/target` y bajan a pocos minutos.

Para desarrollo con recarga en caliente:

```bash
npm run desktop:dev
```

`tauri.conf.json` fija `frontendDist: ../dist` y `devUrl:
http://localhost:3000`. El bundle usa NSIS y MSI, instalación **por usuario**
(sin permisos de administrador) e idioma español.

> **Versiones enlazadas:** Tauri exige que el crate Rust y el paquete npm
> coincidan en la misma versión menor. Hoy: `tauri` **2.13.0** ↔
> `@tauri-apps/api` **2.13.0**; `tauri-plugin-sql` **2.7.0** ↔
> `@tauri-apps/plugin-sql` **2.7.0**; `tauri-plugin-updater` **2.14.1** ↔
> `@tauri-apps/plugin-updater` **2.14.1**; `tauri-plugin-process` **2.4.0** ↔
> `@tauri-apps/plugin-process` **2.4.0**. Al actualizar uno, actualiza el otro o el
> CLI aborta con «Found version mismatched Tauri packages».

### La app necesita saber dónde está la API

En el WebView la página se sirve desde `http://tauri.localhost`, así que una
ruta relativa `/api/...` no llega al servidor. Antes de compilar:

```env
# .env (solo build de escritorio)
VITE_API_BASE_URL="http://localhost:3000"
```

Y en el servidor, permitir el origen del contenedor:

```env
CORS_ORIGIN="http://tauri.localhost,https://tauri.localhost,tauri://localhost"
```

Las cookies `HttpOnly` no cruzan orígenes de forma fiable; el cliente ya envía
`Authorization: Bearer`, que es el mecanismo previsto.

---

## 3. Almacén local (SQLite)

- Esquema espejo: `frontend/src/repository/offline/sqlite-schema.ts` (versión 1).
- Apertura: `frontend/src/repository/offline/sqlite.ts`.
- Registro del plugin: `src-tauri/src/lib.rs` (`tauri_plugin_sql`).
- Permiso: `src-tauri/capabilities/default.json` (`sql:default`).

Al arrancar dentro de Tauri, `frontend/src/main.tsx` importa el módulo de forma
dinámica y abre `sqlite:padron-vehicular.db`. En la web ese chunk no se
descarga, así que no añade peso.

> El espejo guarda una copia de trabajo. **PostgreSQL sigue siendo la fuente de
> verdad**; la cola de cambios (`outbox`) se vacía al recuperar conexión.

---

## 4. Impresión directa de reportes

El exportador PDF (`frontend/src/components/common/GlobalPdfExporterModal.tsx`)
tiene dos acciones:

- **Descargar Documento PDF** → `doc.save(...)`.
- **Imprimir** → abre el PDF en una pestaña y lanza `window.print()`; si el
  navegador bloquea la pestaña, descarga el archivo para no perder el reporte.

Funciona igual en web y en escritorio, sin plugins adicionales. Para impresión
silenciosa en una impresora concreta haría falta un comando nativo de Tauri; no
es necesario para el flujo actual (el usuario elige impresora en el diálogo).

---

## 5. Actualizaciones por plataforma

La meta es que cada instalación compatible detecte una nueva versión, explique
qué cambia y permita al usuario confirmar la descarga e instalación. No se debe
forzar una actualización ni reiniciar la aplicación sin aviso, salvo que se
defina explícitamente una política de seguridad para una versión crítica.

### Comportamiento implementado en la aplicación

1. Consulta automática al iniciar (a los 3 s) y al recuperar conexión, además de
   «Buscar actualizaciones» en Configuración; no consulta en cada cambio de vista.
2. Sin versión nueva: mensaje «La aplicación está actualizada» solo tras una
   comprobación manual; si falla la red se muestra el error con opción de
   reintentar y el resto de la app sigue funcionando.
3. Con una versión nueva: aviso y diálogo con versión actual → nueva, notas,
   fecha y «Actualizar ahora» / «Más tarde».
4. La descarga solo empieza tras confirmar. Barra de progreso real (bytes
   descargados/total), botón «Cancelar» antes de instalar y errores de red,
   firma o instalación visibles y reintentables.
5. El plugin `tauri-plugin-updater` verifica la firma antes de instalar. Al
   terminar: en Windows se lanza el instalador y la app se cierra; en macOS/Linux
   se instala y se relanza con `tauri-plugin-process` (`relaunch()`). Si el
   reinicio falla se indica al usuario que abra la app manualmente. La sesión
   (cookie/JWT) y `padron-vehicular.db` no se tocan.
6. La web no reemplaza nada sin aviso: `UpdateContext` compara `version.json`
   (buildId) y el service worker en espera, y ofrece «Recargar para actualizar»;
   la persona decide cuándo recargar.

| Pieza | Archivo |
| :--- | :--- |
| Lógica compartida (web y escritorio) | `frontend/src/context/UpdateContext.tsx` |
| Aviso, diálogo y tarjeta de Configuración | `frontend/src/components/updates/` |
| Utilidades puras y pruebas | `frontend/src/utils/app-update.ts`, `app-update.test.ts`, `app-version.ts`, `pwa.ts` |
| Plugins y permisos | `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json`, `src-tauri/Cargo.toml` |
| Endpoint y clave pública | `src-tauri/tauri.conf.json` (`plugins.updater`) |
| Artefactos de updater solo en release | `src-tauri/tauri.release.conf.json` (`createUpdaterArtifacts: true`) |
| Servicio worker y versión web | `scripts/generate-pwa.mjs`, `vite.config.ts`, `server.ts` |

Las actualizaciones críticas obligatorias, si se necesitan, requieren una
política y señal de release separadas; no se deben inferir solo de que exista
una versión más nueva.

### Alcance por destino

| Destino | Canal implementado | Requisitos antes de declararlo disponible |
| :--- | :--- | :--- |
| Windows NSIS `.exe` / MSI | `tauri-plugin-updater` firmado con `latest.json` (`windows-x86_64` apunta al `.exe` NSIS) | Ejecutar el release real, instalar una versión N, publicar N+1, aceptar la actualización y verificar que conserva sesión y datos. Probar también el MSI como descarga manual. |
| Linux AppImage / DEB | `linux-x86_64` apunta al `.AppImage`; el `.deb` se publica como descarga alternativa | Probar por separado AppImage y DEB, arquitectura, firma, permisos y conservación de datos. |
| macOS DMG | Job `macos` en `macos-14` (arm64) con `--bundles app,dmg`; `latest.json` incluye `darwin-aarch64` generado desde el `.app.tar.gz` firmado | Firma Apple + notarización (`codesign`, `notarytool`) cuando se distribuya públicamente y prueba en un Mac real. El DMG solo no configura actualizaciones. |
| Android APK | Sin workflow APK todavía | Mantener `applicationId` y certificado; incrementar `versionCode`; comprobar confirmación del sistema y conservación de datos. |
| iOS | No configurado | No prometer actualización hasta implementar y probar su pipeline y distribución. |
| Web / PWA | `version.json` + `dist/sw.js` versionado; aviso «Recargar para actualizar» | Validar en producción con un despliegue real (el service worker solo se registra en `import.meta.env.PROD`). |

El updater de Tauri declara soporte para varias plataformas, pero eso no crea por
sí solo los paquetes, firmas, releases ni experiencia de actualización. Cada
formato necesita un build nativo, el artefacto correcto y una prueba de upgrade.
`src-tauri/Cargo.toml` declara `rust-version = "1.90"`, mínimo que exige
`tauri-plugin-updater` 2.14. Ver la
[documentación oficial del updater de Tauri](https://v2.tauri.app/plugin/updater/).

### Versiones, publicación y compatibilidad

- `npm run version:verificar` comprueba que la versión coincida en
  `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`,
  `src-tauri/Cargo.toml` y `src-tauri/Cargo.lock`. El CI lo ejecuta en cada push.
- `npm run release -- X.Y.Z` actualiza esos archivos, verifica, crea el commit
  `chore(release): vX.Y.Z` y el tag anotado `vX.Y.Z` (con `--push` publica
  `main` y el tag; `--no-git` solo escribe versiones).
- Cada release usa un tag SemVer nuevo e inmutable. El workflow rechaza un tag
  si ya existe un release publicado para él.
- El workflow `.github/workflows/desktop.yml`, al empujar un tag `v*` o a mano,
  compila Windows, Linux y macOS con `--config src-tauri/tauri.release.conf.json`
  y `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; los jobs
  de compilación tienen `contents: read` y sin credenciales persistidas. Un
  único job `publish` con `contents: write` descarga los artefactos, ejecuta
  `scripts/build-latest-json.mjs`, crea un **borrador** con `gh release create
  --draft --verify-tag` y solo después lo publica con `--latest`. Las notas
  salen de `docs/releases/<tag>.md` o de un texto genérico.
- `build-latest-json.mjs` renombra los archivos a nombres ASCII
  (`padron-vehicular_<versión>_...`), exige `.sig` para NSIS/AppImage y para el
  `.app.tar.gz` de macOS, y arma `latest.json` con versión, notas, fecha y firmas
  por plataforma. Sin firma, falla el release en lugar de publicar un manifiesto
  incompleto.
- Las claves privadas viven fuera del repositorio (`~/.tauri/padron-vehicular.key`
  en este equipo, generadas con `scripts/setup-signing.mjs` / en CI como
  secretos). La clave pública está en `src-tauri/tauri.conf.json`; perder la
  privada impide firmar actualizaciones que acepten las instalaciones existentes.
- Una actualización de frontend/servidor y una migración de SQLite/PostgreSQL
  son operaciones distintas. Mantener compatibilidad del API y migrar datos sin
  borrarlos; no ejecutar un reset o `db:push` del usuario como parte del
  actualizador del cliente.

Variables de entorno para firmar en CI:

| Variable | Uso |
| :--- | :--- |
| `TAURI_SIGNING_PRIVATE_KEY` | Contenido de la clave privada (secreto de GitHub). |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Contraseña de la clave (`.key.password` local). |

En este equipo las claves se generaron en `C:\Users\User\.tauri\` y
`npm run firmar:verificar` confirma que la pública coincide con la configuración.
El workflow **no se ha ejecutado todavía** con un tag real: falta cargar ambos
secretos en GitHub, publicar una versión y verificar la descarga y la instalación
firmada en un equipo destino.

---

## 6. Firma de código

Solo es necesaria si se distribuye fuera de la asociación (evita el aviso de
SmartScreen en Windows y Gatekeeper en macOS).

- **Windows:** certificado de firma de código (EV o estándar) y `signtool`. Tauri
  firma el `.exe`/`.msi` si se configuran `certificateThumbprint` y
  `digestAlgorithm` en `bundle.windows`.
- **macOS:** cuenta de Apple Developer, `codesign` + `notarytool` (DMG).
- **Linux:** AppImage no requiere firma; se puede publicar el hash SHA-256.

Los certificados son un costo recurrente y una decisión del usuario; no se
inventan claves en el repositorio.

---

## 7. Empaquetado en CI

`.github/workflows/desktop.yml` se dispara con un tag `v*` o manualmente
(`workflow_dispatch`, que solo sube artefactos sin publicar release):

| Job | Runner | Artefacto |
| :--- | :--- | :--- |
| `windows` | `windows-latest` | `.exe` (NSIS) y `.msi` + sus `.sig` |
| `linux` | `ubuntu-latest` | `.AppImage` (firmado) y `.deb` |
| `macos` | `macos-14` (arm64) | `.app.tar.gz` firmado y `.dmg` |
| `publish` | `ubuntu-latest` | Release de GitHub en borrador → publicado con `latest.json` y todos los instaladores con nombres ASCII |

Detalles de seguridad del workflow:

- Acciones fijadas por SHA (`actions/checkout`, `setup-node`,
  `upload-artifact`, `download-artifact`, `cache`, `dtolnay/rust-toolchain`).
- Permiso `contents: read` a nivel de workflow; solo `publish` eleva a
  `contents: write`.
- `persist-credentials: false` en `checkout`; los secretos de firma solo se
  exponen en los pasos de compilación del job correspondiente.
- `publish` verifica la versión con `--tag vX.Y.Z`, se niega a continuar si el
  release ya existe, crea el borrador, sube los archivos con `gh release upload`
  y publica con `gh release edit --draft=false --latest`.

`.github/workflows/ci.yml` (calidad, auditoría y pruebas) también usa acciones
fijadas por SHA y permisos `contents: read`.

> El build de escritorio tarda varios minutos (compila Rust). Por eso vive en un
> workflow aparte y no en el CI de calidad, que debe seguir siendo rápido.

---

## 8. Accesibilidad táctil y móvil

Aunque el `.apk` es Fase 4, la interfaz ya incluye la base:

- `viewport-fit=cover` para pantallas con notch.
- Objetivos táctiles mínimos de 44 px en dispositivos con puntero grueso.
- Campos con `font-size: 16px` en táctil (evita el zoom automático de iOS).
- Respeto de `prefers-reduced-motion`.

Reglas en `frontend/src/index.css`, sección «Accesibilidad táctil».

---

## 9. Verificación

```bash
npm run lint
npm test
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
npm run desktop:build   # genera el instalador
```

Checklist antes de distribuir:

- [x] `cargo check` sin errores con los plugins de updater y process.
- [x] Los instaladores NSIS y MSI se generan (`npm run desktop:build`); los iconos nativos se regeneraron desde `frontend/public/logo.svg` (Tauri PNG/ICO/ICNS + Android/iOS).
- [x] `npm run firmar:verificar` confirma que la clave pública coincide con `tauri.conf.json` y la privada está fuera del repositorio.
- [x] `npm run build` genera `dist/version.json` y `dist/sw.js` con el `buildId` de la compilación.
- [ ] El instalador abre y muestra el login (falta probarlo en un equipo destino).
- [ ] Con `VITE_API_BASE_URL` apunta a la API y el login funciona por Bearer.
- [ ] La base `padron-vehicular.db` se crea en el directorio de datos de la app.
- [ ] Sin red, las lecturas cacheadas siguen visibles y las escrituras se
      encolan.
- [ ] Al reconectar, la cola se vacía.
- [ ] «Imprimir» abre el diálogo del sistema.
- [x] La versión está sincronizada en los 6 archivos (`npm run version:verificar`).
- [x] Pruebas unitarias de `checkWebVersion` / `describeUpdateError` (`app-update.test.ts`, 15 casos).
- [x] Pruebas del manifiesto `latest.json` y del rechazo de paquetes sin firma (`release-manifest.test.ts`, 3 casos).
- [ ] Cada plataforma comprueba versión actual/nueva, muestra notas y pide confirmación en un build real publicado.
- [ ] Actualizar ahora, Más tarde, sin conexión, descarga cancelada y firma inválida tienen resultados visibles y seguros en un equipo real.
- [ ] Una instalación anterior se actualiza sin perder sesión recuperable ni datos SQLite.
- [ ] Los canales demo y real no detectan ni instalan releases del otro canal.
- [ ] PWA en producción: desplegar, publicar un build nuevo y verificar el aviso «Recargar para actualizar» en un navegador real.

---

[← Fase 2: offline](FASE-2-OFFLINE.md) · [Roadmap](ROADMAP.md) · [Guía de escritorio y móvil](guias/06-escritorio-y-movil.md)
