# Fase 3 — Aplicación de escritorio

Estado: **contenedor listo e instaladores generados** (NSIS `.exe` y MSI). La app
de escritorio reutiliza exactamente el mismo frontend y el mismo cliente API que
la web; no hay una segunda interfaz que mantener. Falta la prueba en un equipo
destino, un flujo de releases para usuarios y la firma de código donde aplique.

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

## 5. Actualizaciones por plataforma

La meta es que cada instalación compatible detecte una nueva versión, explique
qué cambia y permita al usuario confirmar la descarga e instalación. No se debe
forzar una actualización ni reiniciar la aplicación sin aviso, salvo que se
defina explícitamente una política de seguridad para una versión crítica.

### Comportamiento esperado en la aplicación

1. Consultar actualizaciones al iniciar, cuando vuelve la conexión y desde una
   acción visible «Buscar actualizaciones» en Acerca de/Configuración; no
   consultar en cada cambio de vista.
2. Si no hay versión nueva, mostrar «La aplicación está actualizada» solo ante
   una comprobación iniciada por la persona. Si la red no está disponible,
   mantener la aplicación utilizable y ofrecer reintentar.
3. Si hay una actualización, mostrar versión, notas y tamaño/plataforma cuando
   esos datos estén disponibles, con **Actualizar ahora** y **Más tarde**.
4. Descargar únicamente después de la confirmación. Mostrar progreso real,
   permitir cancelar antes de instalar y comunicar claramente errores de red,
   firma o instalación.
5. Verificar la firma antes de instalar. Al terminar, solicitar reinicio cuando
   la plataforma lo requiera y conservar sesión recuperable y datos locales.
6. La UI web no intenta reemplazar silenciosamente los archivos abiertos. En
   una PWA, el service worker detecta la nueva versión y ofrece «Recargar para
   actualizar»; la persona elige cuándo recargar.

Las actualizaciones críticas obligatorias, si se necesitan, requieren una
política y señal de release separadas; no se deben inferir solo de que exista
una versión más nueva.

### Alcance por destino

| Destino | Canal previsto | Requisitos antes de declararlo disponible |
| :--- | :--- | :--- |
| Windows NSIS `.exe` / MSI | Tauri updater firmado; instalador también disponible como descarga | Probar ambos formatos, arquitectura, instalación por usuario, aviso/confirmación, firma y actualización desde una versión anterior. |
| Linux AppImage / DEB | Tauri updater firmado donde el formato esté soportado; descarga alternativa de cada paquete | Probar por separado AppImage y DEB, arquitectura, firma, permisos y conservación de datos. |
| macOS DMG | Distribución y mecanismo de actualización compatibles con el bundle firmado | Runner macOS, firma, notarización cuando se distribuya públicamente y prueba en equipo real; generar un DMG por sí solo no configura actualizaciones. |
| Android APK | Canal de release de APK firmado y flujo compatible con el instalador del sistema | Mantener `applicationId` y certificado Android; aumentar `versionCode`; comprobar que Android permite confirmar la actualización y conserva los datos. El updater Tauri lista Android como plataforma soportada, pero este repositorio aún no tiene workflow APK ni prueba de actualización. |
| iOS | Definir canal de distribución y mecanismo permitido por la plataforma | No está configurado ni publicado aquí; no prometer actualización hasta implementar y probar su pipeline y distribución. |
| Web | Deploy del mismo origen; PWA cuando se implemente | La web actual no tiene service worker/PWA. Añadir detección de versión y aviso de recarga al implementar ese canal. |

El updater de Tauri declara soporte para varias plataformas, pero eso no crea por
sí solo los paquetes, firmas, releases ni experiencia de actualización. Cada
formato necesita un build nativo, el artefacto correcto y una prueba de upgrade.
La documentación actual del plugin declara Windows, Linux, macOS, Android e
iOS y requiere Rust 1.94 o superior. Este proyecto declara `rust-version = 1.85`
en `src-tauri/Cargo.toml`; al incorporar el plugin hay que confirmar y ajustar
el mínimo real de Rust, el lockfile y los runners. Ver la
[documentación oficial del updater de Tauri](https://v2.tauri.app/plugin/updater/).

### Versiones, publicación y compatibilidad

- Mantener sincronizados `package.json`, `src-tauri/tauri.conf.json` y
  `src-tauri/Cargo.toml`; para Android incrementar también el `versionCode`.
- Cada release usa un tag SemVer nuevo e inmutable. No reemplazar un instalador
  bajo la misma versión/tag.
- El workflow actual `.github/workflows/desktop.yml` genera y sube artefactos
  de escritorio a Actions al publicar un tag o ejecutarlo manualmente; todavía
  no publica un GitHub Release, `latest.json`, manifiesto de PWA ni APK.
- Una publicación completa debe incluir notas, paquetes por sistema/arquitectura,
  firmas/verificaciones y metadatos de actualización para cada canal.
- Guardar las claves privadas de Tauri y Android fuera del repositorio, en un
  almacén seguro y con copia de recuperación controlada. La clave pública del
  updater se incluye en la configuración; perder la privada impide firmar
  actualizaciones que acepten las instalaciones existentes.
- Una actualización de frontend/servidor y una migración de SQLite/PostgreSQL
  son operaciones distintas. Mantener compatibilidad del API y migrar datos sin
  borrarlos; no ejecutar un reset o `db:push` del usuario como parte del
  actualizador del cliente.

Pendiente: plugin, permisos/capacidades, endpoint, llaves y release workflow
deben configurarse y probarse por cada plataforma.

```bash
# 1. Generar las claves oficiales una sola vez (guarda la privada fuera del repositorio)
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

Estos comandos describen el trabajo futuro, no una configuración ya activa. Sin
claves, releases firmadas y pruebas de actualización desde una versión previa,
la app solo se distribuye mediante instaladores descargables.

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
- [ ] Cada plataforma comprueba versión actual/nueva, muestra notas y pide confirmación.
- [ ] Actualizar ahora, Más tarde, sin conexión, descarga cancelada y firma inválida tienen resultados visibles y seguros.
- [ ] Una instalación anterior se actualiza sin perder sesión recuperable ni datos SQLite.
- [ ] Los canales demo y real no detectan ni instalan releases del otro canal.

---

[← Fase 2: offline](FASE-2-OFFLINE.md) · [Roadmap](ROADMAP.md) · [Guía de escritorio y móvil](guias/06-escritorio-y-movil.md)
