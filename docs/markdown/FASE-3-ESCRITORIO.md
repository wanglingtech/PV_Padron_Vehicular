# Fase 3 — Aplicación de escritorio

Estado: **contenedor listo e instaladores generados** (NSIS `.exe` y MSI). La app
de escritorio reutiliza exactamente el mismo frontend y el mismo cliente API que
la web; no hay una segunda interfaz que mantener. Falta la prueba en un equipo
destino y la firma de código.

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

- Rust **1.100.0** (`rustup default stable`).
- Visual Studio Build Tools con MSVC **14.44** (`cl.exe` y `link.exe`).
- Node 20+.

```bash
# 1. Build del frontend + servidor
npm run build

# 2. Instalador (NSIS + MSI)
npm run desktop:build

# Artefactos:
# src-tauri/target/release/bundle/nsis/*-setup.exe
# src-tauri/target/release/bundle/msi/*.msi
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
> `@tauri-apps/api` **2.13.0** y `tauri-plugin-sql` **2.7.0** ↔
> `@tauri-apps/plugin-sql` **2.7.0**. Al actualizar uno, actualiza el otro o el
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

## 5. Actualizaciones automáticas

Pendiente: requiere un par de claves de firma que debe generar y custodiar el
responsable del proyecto.

```bash
# 1. Generar claves (guarda la privada fuera del repositorio)
npx tauri signer generate -w ~/.tauri/padron.key

# 2. Añadir el plugin
npm install @tauri-apps/plugin-updater
cargo add tauri-plugin-updater --manifest-path src-tauri/Cargo.toml

# 3. Registrar en src-tauri/src/lib.rs
#    .plugin(tauri_plugin_updater::Builder::new().build())

# 4. Declarar en tauri.conf.json
#    "plugins": {
#      "updater": {
#        "pubkey": "<clave pública generada>",
#        "endpoints": [
#          "https://github.com/<org>/<repo>/releases/latest/download/latest.json"
#        ]
#      }
#    }
#    "bundle": { "createUpdaterArtifacts": true }
```

Cada release debe publicar los instaladores **y** un `latest.json` con versión,
notas, fecha y firmas. La app compara su versión, descarga la nueva y verifica la
firma antes de instalar.

Variables de entorno para firmar en CI:

| Variable | Uso |
| :--- | :--- |
| `TAURI_SIGNING_PRIVATE_KEY` | Contenido de la clave privada (secreto de GitHub). |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Contraseña de la clave, si tiene. |

Sin claves, el resto de la Fase 3 funciona; solo queda desactivada la
auto-actualización.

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

`.github/workflows/desktop.yml` compila en cada tag `v*` o a mano:

| Job | Runner | Artefacto |
| :--- | :--- | :--- |
| `windows` | `windows-latest` | `.exe` (NSIS) y `.msi` |
| `linux` | `ubuntu-latest` | `.AppImage` y `.deb` |
| `macos` | `macos-latest` | `.dmg` (solo si hay runner macOS disponible) |

Los instaladores se suben como artefactos del workflow. Para publicarlos, se
crea un release con `gh release upload` o con `tauri-apps/tauri-action`.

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

- [x] `cargo check` sin errores.
- [x] Los instaladores NSIS y MSI se generan (`npm run desktop:build`).
- [ ] El instalador abre y muestra el login (falta probarlo en un equipo destino).
- [ ] Con `VITE_API_BASE_URL` apunta a la API y el login funciona por Bearer.
- [ ] La base `padron-vehicular.db` se crea en el directorio de datos de la app.
- [ ] Sin red, las lecturas cacheadas siguen visibles y las escrituras se
      encolan.
- [ ] Al reconectar, la cola se vacía.
- [ ] «Imprimir» abre el diálogo del sistema.
- [x] La versión de `package.json` y `tauri.conf.json` coinciden (0.1.0).

---

[← Fase 2: offline](FASE-2-OFFLINE.md) · [Roadmap](ROADMAP.md) · [Guía de escritorio y móvil](guias/06-escritorio-y-movil.md)
