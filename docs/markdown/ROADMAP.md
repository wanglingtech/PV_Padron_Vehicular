# Roadmap del proyecto

Plan de evolución desde el núcleo web implementado hasta una plataforma **web + escritorio + móvil**, con **operación offline**, actualizaciones controladas y despliegues separados.

Leyenda: `[x]` hecho · `[ ]` pendiente · `[~]` en progreso

> **Estado global (actualizado 30-12-2026):** núcleo web con autenticación real, permisos por módulo y por unidad, padrón, personas, documentos por fecha, cursos, importación/exportación, rutas, portal institucional, auditoría y **378 pruebas en 29 archivos** más E2E Playwright. El **Portal del Operario** ya usa la API real (ficha, guardado con auditoría, cámara en vivo con cambio frontal/trasera y adjuntos privados en PostgreSQL). El **actualizador firmado de escritorio**, la **PWA instalable**, la detección de nueva versión web/PWA y el **pipeline de release** están implementados en el repositorio. Sigue sin estar listo para cargar datos reales de la asociación: falta ejecutar una publicación real de release y probar la actualización sobre una instalación anterior, validar SQLite/offline/impresión en equipos destino, cerrar el offline de adjuntos, probar en teléfonos/tablets físicos y completar la separación demo/producción con un **modo demo estático para Vercel** y el **acceso con Google** (en curso). Los checks `[x]` indican trabajo implementado/documentado, no aceptación en todas las plataformas.

### Orden de cierre

1. **Fase 1 primero:** cerrar lo que queda de la web: modo demo separado para portafolio, acceso con Google respetando roles, validación SMTP real y aceptación con datos de la asociación.
2. **Fase 2:** completar el contrato offline de todas las funciones que se acuerde admitir sin red, incluidos adjuntos; probar sincronización y recuperación.
3. **Fase 3:** publicar una versión firmada real, probar la actualización sobre una instalación anterior, datos persistentes y aceptación en equipos destino.
4. **Fase 4:** decidir el canal móvil (la PWA ya existe) y completar cámara, almacenamiento, offline y actualizaciones en dispositivos reales.
5. **Fase 5 y gate de producción:** operar con monitoreo, respaldos restaurables, despliegue separado y aceptación de roles/plataformas.

No se deben saltar dependencias: APK, webcam o builds verdes no demuestran autorización correcta, persistencia de documentos ni una actualización instalada sobre una versión anterior.

---

## Fase 0 — Base para publicar (actual)

**Objetivo:** repositorio instalable, documentado y reproducible para desarrollo y pruebas locales.

- [x] `.gitignore` completo y comentado.
- [x] README con stack, instalación, módulos y capturas.
- [x] Documentación en `docs/`.
- [x] Instrucciones para agentes en `AGENTS.md` y `.agents/`.
- [x] Colección de pruebas de API (Bruno).
- [x] CI de calidad, auditoría de dependencias y suite Vitest/PostgreSQL; Playwright E2E aún no corre en CI.
- [x] Validación de conexión a PostgreSQL al arrancar.
- [x] Health check con estado real de la base.
- [x] Matriz de roles y módulos (`admin`, `developer`, `gerente` con acceso total; el resto con su módulo propio y lecturas relacionadas).
- [x] RBAC por módulo en el backend (`requireModule`) y protección de roles institucionales.
- [x] Smoke test de API (`npm run smoke`) y guía de verificación.
- [x] `package-lock.json` versionado (npm como gestor oficial).
- [x] Licencia definida como propietaria (`UNLICENSED`) a la espera de la definitiva.
- [x] Primer release/tag `v0.1.0`.

**Criterio de salida:** `git clone` + instalación de dependencias + `.env` local + esquema + `npm run dev` funciona sin pasos ocultos. Esto valida desarrollo local, no un despliegue público o productivo.

---

## Fase 1 — Web estable y segura

**Objetivo:** cerrar la versión web para uso real con datos de la asociación. El núcleo está implementado, pero la fase sigue abierta y bloquea la carga de datos reales hasta cerrar los riesgos y aceptación que siguen.

### Reestructuración del backend
- [x] `server.ts` reducido a arranque (dotenv, Vite/estáticos, `listen`).
- [x] App Express en `backend/app.ts` con rutas, middlewares y seed.
- [x] Mover lógica de servidor a `backend/` (`db`, `utils`, `middleware`, `lib`, `routes`, `services`, `config`).
- [x] Catálogo compartido de roles, módulos y fechas en `shared/`.
- [x] Dividir `backend/app.ts` en routers por dominio (`vehicles`, `persons`, `portal`, `backup`, `courses`, `users`, `roles`, `import-export`, `dashboard`, `padron-requests`, `health`).

### Arquitectura de despliegue
- [x] Decisión registrada: mantener **monolito modular** (`npm run dev`, un proceso, puerto 3000).
- [x] Guía de migración a repos separados en [`MIGRACION_ARQUITECTURA.md`](MIGRACION_ARQUITECTURA.md).
- [ ] Separar backend/frontend/shared únicamente si se cumplen ≥ 2 triggers del documento; no es requisito para cerrar el monolito actual.

### Autenticación y autorización
- [x] Endpoint `POST /api/auth/login` con validación de contraseña.
- [x] Hash de contraseñas con `argon2id` y migración de claves antiguas.
- [x] Sesiones con JWT firmado + cookie `HttpOnly` (`SameSite`) y Bearer para API.
- [x] Eliminar el login “fake” del frontend.
- [x] RBAC validado **siempre** en el servidor (no solo en el cliente).
- [x] `AUTH_DEV_MODE=false` en producción.
- [x] Cambio de contraseña (`POST /api/auth/change-password`).
- [x] Recuperación de contraseña por correo (`POST /api/auth/forgot-password` y `POST /api/auth/reset-password`), con token de un solo uso y SMTP configurable.

### Endurecimiento
- [x] `helmet` con CSP compatible con Vite.
- [x] `express-rate-limit` en login.
- [x] `express-rate-limit` en escrituras (`writeLimiter`, `sensitiveWriteLimiter`, `uploadLimiter`, `passwordResetLimiter`).
- [x] CORS restringido (`CORS_ORIGIN`).
- [x] Cuentas demo fuera de producción (`SEED_DEMO_DATA`, arranque bloqueado) y alta de administrador real (`npm run admin:create`).
- [x] Validación Zod en el 100% de las rutas de escritura (`validateBody`, `validateParam`).
- [x] Sanitización de archivos subidos (tipo, tamaño, nombre y firma binaria).
- [x] `npm audit` en CI con umbral `--audit-level=high`.
- [x] Antes de cargar datos reales, definir el contrato público de lectura y proteger el padrón completo: `GET /api/vehicles` y `GET /api/vehicles/:id` exigen sesión y permiso de lectura del padrón; toda cuenta con `assignedPadron` queda restringida a esa unidad (un operario sin unidad recibe 403) y los roles privilegiados o de lectura sin unidad conservan el padrón completo. Cubierto con pruebas negativas en `backend/__tests__/vehicles.test.ts` y `operator.test.ts`.
- [ ] Endurecer el arranque de sesión en producción: bloqueo por usuario, política de contraseñas y revocación inmediata de tokens (hoy el JWT dura `JWT_EXPIRES_IN` y solo se invalida al desactivar la cuenta).

### Calidad
- [x] Vitest + Supertest configurados (base de pruebas `padron_vehicular_test`).
- [x] Supertest para rutas críticas: **378 pruebas en 29 archivos** (auth, usuarios, padrón, portal, health, env, importación, restablecimiento de contraseña, uploads, offline, rutas/rotación, directorio, Portal del Operario, manifiesto de release y utilidades de frontend).
- [x] Unitarias para `shared/date-utils.ts`, `backend/utils/validation.ts`, `backend/utils/excel-handler.ts`, `backend/services/upload.service.ts`, compresión de imágenes, cámara, detección de actualizaciones web/escritorio, outbox y repositorio web.
- [x] Playwright para flujos E2E (login, alta, swap de padrón, importación Excel, Portal del Operario con cámara simulada y cambio frontal/trasera, control de acceso por rol) en puerto dedicado 3100.
- [x] axe-core para accesibilidad (sin violaciones graves en los módulos principales, tema claro y oscuro).
- [x] Cobertura por encima del objetivo del 60 % (≈68 % líneas / 51 % ramas); revisar el informe vigente con `npm run test:coverage`.
- [x] Tests del límite de autorización: usuario sin sesión, cada rol, usuario operario asignado/no asignado, acceso directo por ID, campos visibles y filtrado de resultados.
- [x] E2E del Portal del Operario, persistencia tras recargar, errores de red/permisos y casos de rechazo de cámara/archivo; pendiente ejecutar E2E en CI (hoy se ejecutan en local con `npm run test:e2e`).

### Producto
- [x] Rutas configurables en PostgreSQL con trazado real, paraderos, geocerca y asignación por unidad; grupos de conductores y rotación semanal (`RUTAS-Y-ROTACION.md`).
- [x] Documentar la separación requerida entre demo de portafolio y producción (`guias/07-despliegue-gratuito-y-demo.md`).
- [x] Implementar y verificar la separación demo/producción en código y despliegues: APIs, bases, cuentas, medios, builds, identificadores y claves de actualización independientes. La guía está documentada, pero no acredita que esos entornos ya existan.
- [x] **Portal del Operario real:** `GET/PUT /api/operator/unit` trabajan contra la unidad asignada (el operario no puede elegir otra), guardan con control de versión (409), auditan cada cambio, registran notificación y devuelven el resultado real; el frontend muestra carga, error, reintento y confirmación verificable. [4b3a7f4, f4ddb6e]
- [x] Eliminar los valores ficticios del build real: el portal solo muestra datos del backend y las cuentas demo siguen bloqueadas en producción (`SEED_DEMO_DATA=false`).
- [x] Ciclo real de documentos/fotos: cámara en vivo (`getUserMedia`) o selector de archivo, previsualización, validación de tipo/tamaño/firma binaria, compresión en el cliente, guardado privado en PostgreSQL (`vehicle_attachments`), asociado a unidad/usuario/tipo, auditado, listado, descarga autorizada y eliminación. La subida es idempotente por `clientOperationId`.
- [~] Política de datos personales/adjuntos: tipos permitidos (JPG/PNG/WebP), tamaño máximo, almacenamiento privado (bytea, sin URL pública), acceso por rol/unidad, eliminación y auditoría ya aplicados; falta documento de retención/consentimiento y respaldo de adjuntos.
- [x] Captura de cámara en vivo con permiso del navegador (`getUserMedia`) en web de escritorio y móvil (selector trasera/frontal, cambio y reintento); en móvil y tablet se probó con cámara simulada en E2E y pruebas unitarias. Falta validación en dispositivo físico.
- [x] Sustituir mensajes de éxito ficticios por el resultado real del API con estados de carga, error, reintento y confirmación verificable en el Portal del Operario.
- [~] Notificaciones de vencimiento y reportes programados por correo están implementados; el envío real requiere credenciales SMTP válidas por entorno. El arranque local reportado rechazó la autenticación SMTP (535); corregir la configuración, añadir verificación de conexión/credenciales al arrancar y volver a probar. WhatsApp sigue siendo un enlace manual `wa.me`.
- [ ] **Modo demo estático para portafolio (Vercel)** separado del sistema real: datos sintéticos en memoria/caché, interfaz completa con aviso visible de DEMO, login normal y con Google, y reinicio al recargar. [en curso]
- [ ] **Acceso con Google (OAuth/OIDC)** para el sistema real y la demo: verificación del token en servidor, vinculación con `users`, correo del desarrollador como `developer`/admin y resto de cuentas con rol limitado según política, respetando RBAC. [en curso]
- [ ] Confirmar si aplica multi-asociación antes de diseñar tenant; no implementar aislamiento multi-tenant sin confirmar ese requisito de negocio.

**Criterio de salida Fase 1:** permisos por entidad verificados en servidor; sin fixtures visibles en producción; altas/cambios/fotos que sobreviven recarga; errores visibles; suite API/E2E cubre roles y casos negativos. El portal del operario debe mostrar datos reales, persistir cambios y soportar captura de cámara (PC) o selección de archivo con persistencia (móvil). HTTPS, SMTP, respaldo y despliegue deben verificarse en el entorno elegido.
**Bloqueo de uso real Fase 1:** no cargar información personal/documentación de la asociación hasta validar SMTP real, publicar y probar el canal de actualización y ejecutar la aceptación en el equipo destino. La captura de cámara en móvil físico se separa en Fase 4 para evitar que una prueba simulada se confunda con una función terminada.

---

## Fase 2 — Offline y SQLite

**Objetivo:** operar en campo sin internet y sincronizar después.

- [x] Definir estrategia: **IndexedDB** para caché y cola local; **SQLite** (Tauri) para el almacén definitivo en escritorio/móvil.
- [x] Capa de repositorio abstracta (`WebRepository` / `LocalRepository`) con contrato único.
- [x] Caché de lecturas offline (IndexedDB, red primero con respaldo).
- [x] Cola de operaciones pendientes (`outbox`) con idempotencia (UUID v7).
- [x] Reenvío de la cola con aislamiento de fallos y trazabilidad por operación.
- [x] URL base de la API configurable (`VITE_API_BASE_URL`) para el `.exe`.
- [x] Vistas de solo lectura conectadas al repositorio (`PadronView`, `PersonsView`, `ExpirationsView`, `DashboardView`).
- [x] Indicador de estado offline/sincronizando en la barra superior.
- [x] Resolución de conflictos (last-write-wins con auditoría: `clientUpdatedAt` + HTTP 409).
- [x] Escrituras encoladas automáticamente (vehículos, personas y curso vial).
- [x] Esquema SQLite espejo del modelo principal (`tauri-plugin-sql`, versión 1).
- [x] Pruebas de corte de red y reconexión (`frontend/src/repository/web.test.ts`, `outbox.test.ts`).
- [x] Validación de `scripts/verify-version.mjs` y del manifiesto `latest.json` (`backend/__tests__/release-manifest.test.ts`).
- [ ] Definir caché/cola offline de fotos y documentos, límites de almacenamiento, reintentos, cancelación y resolución de conflictos; hoy la outbox no cubre los adjuntos del Portal del Operario (aunque la subida es idempotente por `clientOperationId`).
- [ ] Inventariar las vistas y operaciones que siguen usando directamente `api` en vez del repositorio; decidir por dominio si requieren modo offline o se deshabilitan claramente sin conexión.
- [ ] Definir tratamiento de cambios simultáneos, borrados y adjuntos parciales; asegurar idempotencia y que reintentar no cree documentos duplicados (la subida de adjuntos ya es idempotente; falta la cola local).
- [ ] Añadir caché/cola offline para rutas y rotación (hoy exigen conexión).

**Decisión tomada:** PostgreSQL sigue siendo la fuente de verdad central; el
dispositivo guarda una copia de trabajo con cola de cambios.

**Detalle completo:** [`FASE-2-OFFLINE.md`](FASE-2-OFFLINE.md).

**Estado del entorno:** Rust **1.100.0** instalado ✅; Build Tools de Visual Studio
(MSVC 14.44) instalado ✅. El primer empaquetado se generó correctamente
(NSIS 3.29 MiB y MSI 4.21 MiB). El esquema y la cola existen, pero falta la
validación de extremo a extremo en un equipo destino, incluida la persistencia
SQLite, el corte/reconexión y la impresión. Ver §5 del documento de la fase.

---

## Fase 3 — Escritorio

**Objetivo:** aplicación instalable para oficina con acceso local.

- [x] Elegir **Tauri v2** como contenedor (`.exe`, `.msi`, `.apk` con un solo frontend).
- [x] Andamiaje `src-tauri/` con `tauri.conf.json`, bundling NSIS/MSI y CSP.
- [x] Instalar toolchain (Rust 1.100 + MSVC 14.44).
- [x] Compilar el primer `.exe` (NSIS + MSI generados; falta probar en equipo destino).
- [x] Reutilizar la SPA y el cliente API (`frontendDist: ../dist`, `VITE_API_BASE_URL`).
- [~] SQLite local + sincronización (esquema espejo y plugin registrados; falta validar el ciclo completo en un equipo destino).
- [x] Impresión directa de reportes (botón «Imprimir» en el exportador PDF).
- [~] Actualizador firmado de escritorio: `tauri-plugin-updater` + `tauri-plugin-process`, endpoint `latest.json` y clave pública en `tauri.conf.json`, UI con versión/notas/progreso real/cancelar antes de instalar/«Más tarde»/reintento y workflow que firma y publica `latest.json`. Falta ejecutar un release real con secretos de GitHub y probar el upgrade sobre una instalación anterior.
- [ ] Firma de código (Windows/macOS/Android/Linux) si se distribuye; la notarización de macOS queda pendiente (el flujo usa `macos-14` arm64 y `--bundles app,dmg`).
- [x] Workflow de escritorio: compila NSIS/MSI (Windows), AppImage/DEB (Linux) y DMG + `.app.tar.gz` (macOS arm64), sube artefactos con permisos de solo lectura y un único job `publish` con `contents: write` crea el borrador y lo publica con `--latest`.
- [x] Publicación de releases inmutables: `scripts/release.mjs` sincroniza versión SemVer en 6 archivos y crea commit+tag; `scripts/build-latest-json.mjs` renombra a ASCII, exige `.sig` por paquete, arma `latest.json` y admite notas en `docs/releases/<tag>.md`; el workflow se niega a reutilizar un tag ya publicado.
- [ ] Probar `npm run release -- X.Y.Z --push` en un tag real, configurar `TAURI_SIGNING_PRIVATE_KEY` y `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` en GitHub y verificar la descarga/instalación firmada.
- [ ] Prueba de aceptación en el equipo destino: instalación, login por API, uso offline, sincronización al reconectar e impresión.
- [ ] Probar migración/versionado SQLite, reinicio/cierre forzado, actualización del cliente, copia/restauración de datos y compatibilidad de API con el cliente instalado.
- [~] Perfiles de distribución: el canal de actualización vive en `tauri.conf.json` y la demo web (Vercel) es un build estático sin backend; falta decidir si la demo también se distribuye como instalador con identificador, claves y endpoint propios.
- [x] Iconos nativos y PWA regenerados desde la marca del sistema (`frontend/public/logo.svg` y `logo-maskable.svg`, mismo isotipo del sidebar): PWA 192/512/maskable/apple-touch, Tauri PNG/ICO/ICNS y Android/iOS con `tauri icon`.
- [ ] Integrar cámara web de Tauri (permisos WebView) y probarla en Windows, Linux y macOS; el build existente no constituye una prueba de acceso a webcam.

---

## Fase 4 — Móvil

**Objetivo:** captura en campo con cámara y modo offline.

- [x] Estrategia móvil: **PWA instalable** (manifest, iconos propios, service worker generado en el build) más el contenedor Tauri existente; sin Capacitor.
- [x] PWA: `frontend/public/manifest.webmanifest`, iconos 192/512/maskable/apple-touch generados desde el logo del sistema, `scripts/generate-pwa.mjs` emite `dist/sw.js` con caché versionada por build, `dist/version.json` y aviso «Recargar para actualizar» cuando hay una versión nueva (nunca recarga sola).
- [ ] Para Android, agregar build/release de APK firmado y flujo que avise de una nueva versión, muestre notas y solicite confirmación de instalación; mantener `applicationId`, certificado y `versionCode` creciente.
- [x] Cámara móvil real: `getUserMedia` con permisos, selector trasera/frontal, manejo de rechazo/ausencia/ocupada, cambio de cámara y reintento (`utils/camera.ts` + `OperatorCameraModal.tsx`), cubierto con 14 pruebas unitarias y E2E con cámara simulada.
- [~] Compresión y guardado: las fotos se comprimen en el cliente (`utils/image-compression.ts`), se suben como adjunto privado idempotente y sobreviven a la recarga; falta cuota/almacenamiento local offline y miniaturas.
- [ ] Verificar el flujo en teléfono y tablet físicos; emulación responsive y cámara simulada no comprueban permisos ni hardware real.
- [ ] Ejecutar pruebas de aceptación para Android soportado: instalación nueva, upgrade firmado, permiso denegado/concedido, orientación, batería, offline/reconexión, almacenamiento y pérdida/recuperación del proceso.
- [~] IndexedDB/outbox y esquema SQLite están implementados para el núcleo; falta validar el flujo móvil/Android de almacenamiento y sincronización.
- [ ] Notificaciones push.
- [~] Hay diseño responsive y reglas táctiles base; falta validar y completar los flujos en teléfonos y tabletas.
- [ ] Validar en cada plataforma móvil el arranque frío/caliente, actualización aceptada/pospuesta, permisos, pérdida de red y conservación de datos.

---

## Fase 5 — Escala y operación

- [~] Health check, logs de consola y auditoría de cambios existen; faltan logs estructurados, métricas y alertas operativas (incluidos errores de SMTP).
- [~] Exportación/restauración manual JSON y SQL con pruebas; faltan backups automáticos, almacenamiento externo protegido y simulacros de restauración.
- [~] Drizzle genera y aplica cambios de esquema; falta documentar y ensayar el procedimiento de despliegue, ventana de mantenimiento y rollback.
- [ ] Pruebas de carga (k6/Artillery).
- [~] Hay pantalla inicial con `favicon.svg`, carga diferida y estados de carga por vista; falta medir y optimizar arranque, imágenes, recursos, errores/reintentos y experiencia en red lenta.
- [ ] Verificar todas las pantallas de carga, error, vacío, reintento y sincronización; la pantalla inicial tiene aviso por demora, pero no sustituye estados recuperables por vista ni una prueba de arranque fallido.
- [ ] Documentación de runbook e incidentes.
- [ ] Auditoría de seguridad externa.
- [ ] Probar restore desde backup realista en un entorno aislado, documentar RPO/RTO y confirmar acceso restringido a copias y adjuntos.
- [ ] Definir monitoreo de errores de autenticación, API, sincronización, actualizaciones, tareas programadas y capacidad; añadir alertas y responsable de atención.
- [ ] Hacer pruebas con usuarios de cada rol y accesibilidad práctica (teclado/lector de pantalla), además de las auditorías automáticas.

---

## Infraestructura y despliegue

| Necesidad | Opción gratuita | Opción de pago |
| :--- | :--- | :--- |
| Frontend | **Vercel Hobby** | Vercel Pro |
| API | **Railway trial / Render free** | Railway Pro |
| PostgreSQL | **Supabase / Neon free** | Supabase Pro |
| Auth | **Propia** (PostgreSQL + JWT + argon2id) | — |
| Archivos | Supabase Storage | S3/R2 |

### Restricciones a tener en cuenta
- Los free tiers **duermen** o limitan horas: no usar para producción crítica.
- Supabase/Neon pueden pausar bases inactivas.
- Vercel es ideal para el frontend; el Express actual necesita adaptación para serverless.
- Definir `VITE_API_URL` y CORS al separar frontend y API.

Ver [`DESPLIEGUE.md`](DESPLIEGUE.md).

---

## Deuda técnica priorizada

| Prioridad | Deuda | Impacto |
| :---: | :--- | :--- |
| 🔴 Alta | Actualizador firmado sin prueba real de publicación/upgrade; faltan secretos de firma en GitHub y notarización macOS | Fallos de actualización no detectados |
| 🔴 Alta | Adjuntos del Portal del Operario sin cola offline ni cuota/almacenamiento local | Fotos perdidas sin red en campo |
| 🔴 Alta | Aceptación en equipo destino y dispositivos físicos pendiente (instalador, SQLite, impresión, cámara, permisos) | Comportamiento real sin verificar |
| 🟠 Media | La guía de demo/producción debe reflejar el modo demo estático de Vercel y el acceso con Google (en curso) | Riesgo de mezclar datos o canales |
| 🟠 Media | La ejecución local reporta rechazo SMTP 535; validar credenciales de aplicación, añadir verificación al arrancar y probar envío real por entorno | Notificaciones no entregadas |
| 🟠 Media | Logs estructurados, métricas y alertas operativas pendientes (incluidos errores SMTP) | Diagnóstico lento |
| 🟠 Media | `RoutesView.tsx` concentra ~1.900 líneas (dividir en componentes y hook) | Mantenibilidad |
| 🟠 Media | Rutas y rotación no están en la caché offline | Uso en campo |
| 🟠 Media | `backend/app.ts` todavía concentra el seed y el montaje | Mantenibilidad |
| 🟠 Media | Sin separación frontend/API en producción (Vercel solo para demo estática) | Despliegue |
| 🟡 Baja | `express-rate-limit` usa el export default deprecado; cambiar al export nombrado para quitar el warning de arranque | Compatibilidad futura |
| 🟡 Baja | Asignación del conductor ligada por nombre; falta `users.personId` | Consulta por DNI |
| 🟡 Baja | Sin paginación en algunos listados | Rendimiento |
| 🟡 Baja | Sin i18n | Alcance |

---

## Próximos 5 pasos concretos

1. Cerrar el modo demo estático de Vercel (datos sintéticos en memoria, login normal y con Google, aviso visible de DEMO) y el acceso con Google del sistema real respetando roles.
2. Ejecutar una publicación real: configurar secretos de firma en GitHub, `npm run release -- X.Y.Z --push`, instalar la versión N, publicar N+1, aceptar la actualización y verificar datos/sesión.
3. Completar el offline de adjuntos (cola local idempotente, cuota y limpieza) y validar SQLite, sincronización e impresión en un equipo destino.
4. Probar en teléfonos/tablets reales la PWA y la cámara (permisos, cambio frontal/trasera, rechazo, reconexión) y decidir si se publica APK firmado.
5. Cerrar operación: SMTP real, logs estructurados, backups restaurables, HTTPS, runbook y aceptación por rol; actualizar el gate de salida con evidencia.

## Gate de salida para declarar el sistema listo

Marcar el proyecto «listo para producción» solo cuando se cumpla y se guarde evidencia de **todos** estos puntos:

- [ ] Matriz de roles validada en UI y API, incluyendo peticiones directas, registros ajenos y respuesta sin sesión; cada rol solo ve y modifica los registros permitidos.
- [ ] Cero usuarios, DNI, fotos, teléfonos, fechas u otros fixtures en el build/configuración real; demo contiene exclusivamente datos sintéticos y tiene API, base, secretos y canal separados.
- [ ] Funciones de los módulos priorizados guardan, consultan, editan y eliminan datos reales; no hay botones que muestren éxito sin guardar.
- [ ] Cámara/selector, validación, almacenamiento privado, sincronización, permisos y recuperación probados en los dispositivos que se van a soportar.
- [ ] Tests unitarios/integración/E2E pasan en CI; lint, build y migraciones se validan; se ejecuta smoke contra el entorno de release.
- [ ] Instaladores firmados y actualizador probado desde una versión anterior por cada destino publicado; la persona puede aceptar/posponer y los errores no destruyen datos.
- [ ] Backups cifrados/restringidos y restauración probada; HTTPS, SMTP, alertas, monitoreo, runbook, responsables y política de incidentes listos.
- [ ] Aceptación manual por rol en web, desktop y móvil soportados, incluyendo carga lenta, offline, reintentos, accesibilidad y tamaños de pantalla.

El alcance de plataformas y funciones debe quedar explícito. No declarar iOS, Android, macOS firmado/notarizado, PWA, actualizaciones o modo offline de adjuntos como disponibles hasta que exista build/configuración y prueba real.
