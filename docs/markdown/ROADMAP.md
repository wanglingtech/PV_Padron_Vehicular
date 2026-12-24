# Roadmap del proyecto

Plan de evolución desde el núcleo web implementado hasta una plataforma **web + escritorio + móvil**, con **operación offline**, actualizaciones controladas y despliegues separados.

Leyenda: `[x]` hecho · `[ ]` pendiente · `[~]` en progreso

> **Estado global:** hay un núcleo web amplio con autenticación, permisos por módulo, padrón, personas, documentos por fecha, cursos, importación/exportación, rutas, portal institucional, auditoría y pruebas automatizadas. Eso no equivale a estar listo para producción: siguen abiertos controles de acceso a registros, el flujo real del Portal del Operario, separación de demo, adjuntos persistentes, publicación/actualizaciones, validación en dispositivos y operación productiva. Los checks `[x]` indican trabajo implementado/documentado, no aceptación en todas las plataformas.

### Orden de cierre

1. **Fase 1 primero:** corregir exposición de datos, permisos por unidad y falsas operaciones del Portal del Operario; no cargar datos reales antes de cerrar sus criterios.
2. **Fase 2:** completar el contrato offline de todas las funciones que se acuerde admitir sin red, incluidos adjuntos; probar sincronización y recuperación.
3. **Fase 3:** distribuir y actualizar escritorio con firma, canal de releases, datos persistentes y aceptación en equipos destino.
4. **Fase 4:** decidir el canal móvil y completar cámara, almacenamiento, offline y actualizaciones en dispositivos reales.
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
- [ ] Antes de cargar datos reales, definir el contrato público de lectura y proteger el padrón completo: hoy `GET /api/vehicles` y `GET /api/vehicles/:id` no montan `requireAuth` ni filtran por usuario/unidad asignada. Añadir autorización por vehículo y pruebas de no exposición.

### Calidad
- [x] Vitest + Supertest configurados (base de pruebas `padron_vehicular_test`).
- [x] Supertest para rutas críticas: **305 pruebas en 24 archivos** (auth, usuarios, padrón, portal, health, env, importación, restablecimiento de contraseña, uploads, offline, rutas/rotación y directorio).
- [x] Unitarias para `shared/date-utils.ts`, `backend/utils/validation.ts`, `backend/utils/excel-handler.ts` y `backend/services/upload.service.ts`.
- [x] Playwright para flujos E2E (login, alta, swap de padrón, importación Excel) en puerto dedicado 3100.
- [x] axe-core para accesibilidad (sin violaciones graves en los módulos principales, tema claro y oscuro).
- [x] Cobertura por encima del objetivo del 60 % (≈68 % líneas / 51 % ramas).
- [ ] Completar tests del límite de autorización: usuario sin sesión, cada rol, usuario operario asignado/no asignado, acceso directo por ID, campos visibles y filtrado de resultados.
- [ ] Agregar E2E del Portal del Operario, persistencia tras recargar, errores de red/permisos, y casos de rechazo de cámara/archivo; ejecutar E2E en CI.

### Producto
- [x] Rutas configurables en PostgreSQL con trazado real, paraderos, geocerca y asignación por unidad; grupos de conductores y rotación semanal (`RUTAS-Y-ROTACION.md`).
- [x] Documentar la separación requerida entre demo de portafolio y producción (`guias/07-despliegue-gratuito-y-demo.md`).
- [x] Implementar y verificar la separación demo/producción en código y despliegues: APIs, bases, cuentas, medios, builds, identificadores y claves de actualización independientes. La guía está documentada, pero no acredita que esos entornos ya existan.
- [ ] **Bloqueo Fase 1 - Portal del Operario:** terminar el Portal del Operario antes de usarlo con la asociación: actualmente precarga fotos/datos/fechas ficticias, el selector de unidad consulta vehículos sin limitarse al padrón asignado y el botón «Guardar y Notificar» no persiste cambios ni notifica. [crítica]
- [ ] Eliminar los valores ficticios del build real y hacer que el portal muestre únicamente datos obtenidos del backend; la demo de portafolio debe habilitarlos solo en un entorno explícito con datos sintéticos. [crítica]
- [ ] Implementar el ciclo real de documentos/fotos: capturar o elegir archivo, previsualizar, validar, comprimir, guardar de forma persistente, asociar a usuario/unidad/tipo, auditar, listar y eliminar con permisos. [alta]
- [ ] Definir política de datos personales/adjuntos: tipos permitidos, tamaño, retención, consentimiento/propósito, acceso, descarga, eliminación, respaldo y auditoría; aplicar validación en servidor y almacenamiento privado. [alta]
- [ ] En web de escritorio, implementar y probar captura de cámara en vivo con permiso del navegador (`getUserMedia`) además del selector de archivos. Hoy el botón solo abre un `<input type=file>`; `capture="environment"` no garantiza cámara en PC. [alta]
- [ ] Sustituir cualquier mensaje de éxito de guardado/notificación por el resultado real del API; incluir estados de carga, error, reintento y confirmación verificable.
- [~] Notificaciones de vencimiento y reportes programados por correo están implementados; el envío real requiere credenciales SMTP válidas por entorno. El arranque local reportado rechazó la autenticación SMTP (535); corregir la configuración y volver a probar. WhatsApp sigue siendo un enlace manual `wa.me`.
- [ ] Confirmar si aplica multi-asociación antes de diseñar tenant; no implementar aislamiento multi-tenant sin confirmar ese requisito de negocio.

**Criterio de salida Fase 1:** permisos por entidad verificados en servidor; sin fixtures visibles en producción; altas/cambios/fotos que sobreviven recarga; errores visibles; suite API/E2E cubre roles y casos negativos. El portal del operario debe mostrar datos reales, persistir cambios y soportar captura de cámara (PC) o selección de archivo con persistencia (móvil). HTTPS, SMTP, respaldo y despliegue deben verificarse en el entorno elegido.
**Bloqueo de uso real Fase 1:** no cargar información personal/documentación de la asociación ni declarar el portal del operario listo hasta cerrar el filtrado por unidad, retirar datos ficticios del build real y probar persistencia/autorización de documentos. La captura de cámara en PC es un bloqueo previo a Fase 4; la captura móvil real se separa en Fase 4 para evitar que un mock se confunda con una función terminada.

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
- [ ] Definir caché/cola offline de fotos y documentos, límites de almacenamiento, reintentos, cancelación y resolución de conflictos; hoy la outbox no cubre los adjuntos del Portal del Operario.
- [ ] Inventariar las vistas y operaciones que siguen usando directamente `api` en vez del repositorio; decidir por dominio si requieren modo offline o se deshabilitan claramente sin conexión.
- [ ] Definir tratamiento de cambios simultáneos, borrados y adjuntos parciales; asegurar idempotencia y que reintentar no cree documentos duplicados.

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
- [ ] Releases y actualizaciones firmadas por sistema operativo/arquitectura; el updater detecta versiones y pide confirmación antes de descargar/instalar, con notas, progreso real, «Más tarde», reintento y errores visibles.
- [ ] Firma de código (Windows/macOS/Android/Linux) si se distribuye.
- [~] Builds de escritorio en CI para NSIS/MSI, AppImage/DEB y DMG; hoy suben artefactos de Actions, no publican un release ni metadatos de actualización.
- [ ] Completar publicación de releases inmutables: versión SemVer, notas, paquetes, firmas/metadatos, claves de CI y endpoint de cada canal.
- [ ] Prueba de aceptación en el equipo destino: instalación, login por API, uso offline, sincronización al reconectar e impresión.
- [ ] Probar migración/versionado SQLite, reinicio/cierre forzado, actualización del cliente, copia/restauración de datos y compatibilidad de API con el cliente instalado.
- [ ] Definir los perfiles de distribución (uso interno y demo de portafolio): URL de API, identificador, datos, claves y canal de actualización; no crear instaladores hasta decidir si la demo también se instala.
- [ ] Usar `frontend/public/favicon.svg` como fuente de marca; regenerar y verificar los iconos nativos PNG/ICO/ICNS por sistema desde esa fuente.
- [ ] Integrar cámara web de Tauri (permisos WebView) y probarla en Windows, Linux y macOS; el build existente no constituye una prueba de acceso a webcam.

---

## Fase 4 — Móvil

**Objetivo:** captura en campo con cámara y modo offline.

- [ ] Decidir la estrategia móvil (PWA, Tauri Android o Capacitor) antes de añadir otro contenedor; hoy no hay PWA ni integración Capacitor.
- [ ] Implementar la opción elegida; si no se requieren APIs nativas, comenzar por PWA instalable (manifest + service worker).
- [ ] Para Android, agregar build/release de APK firmado y flujo que avise de una nueva versión, muestre notas y solicite confirmación de instalación; mantener `applicationId`, certificado y `versionCode` creciente.
- [ ] Para PWA, avisar cuando el service worker detecte una versión nueva y pedir confirmación antes de recargar la app.
- [ ] Implementar cámara móvil de verdad: permisos y captura frontal/trasera, manejo de rechazo/ausencia de cámara, orientación, retoma, cámara Android/WebView y navegadores móviles soportados.
- [~] El selector móvil de archivos puede solicitar captura según navegador, pero no es una función de cámara garantizada; la imagen solo vive en estado React y se pierde al salir/recargar.
- [ ] Comprimir y almacenar imágenes localmente con límites/cuotas, miniaturas y opción de eliminar; sincronizar el adjunto con su registro sin duplicarlo.
- [ ] Verificar el flujo en teléfono y tablet físicos; emulación responsive no comprueba permisos ni hardware de cámara.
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
| 🔴 Crítica | Portal del Operario usa datos ficticios y confirma guardado/notificación sin persistir | Datos incorrectos y falsas confirmaciones |
| 🔴 Crítica | API de listado/detalle de vehículos no aplica autenticación ni alcance por unidad | Exposición de datos personales |
| 🔴 Alta | Sin almacenamiento/API de adjuntos para documentos y fotos; no hay cámara en vivo de PC | Flujo de documentación incompleto |
| 🔴 Alta | Fotos de muestra están precargadas en el frontend sin separación por entorno | Datos de portafolio en build de producción |
| 🔴 Alta | No existe ciclo probado de fotos/documentos desde cámara/archivo hasta almacenamiento y consulta autorizada | Requisito del operario no implementado |
| 🔴 Alta | La guía menciona despliegues demo/real, pero no demuestra que existan servicios ni builds aislados | Riesgo de mezclar datos o canales |
| 🟠 Media | La ejecución local reporta rechazo SMTP 535; validar credenciales de aplicación y envío real por entorno | Notificaciones no entregadas |
| 🟡 Baja | `express-rate-limit` usa el export default deprecado; cambiar al export nombrado para quitar el warning de arranque | Compatibilidad futura |
| 🟠 Media | `RoutesView.tsx` concentra ~1.900 líneas (dividir en componentes y hook) | Mantenibilidad |
| 🟠 Media | Rutas y rotación no están en la caché offline | Uso en campo |
| 🟠 Media | `backend/app.ts` todavía concentra el seed y el montaje | Mantenibilidad |
| 🟠 Media | Sin separación frontend/API | Despliegue |
| 🟡 Baja | Asignación del conductor ligada por nombre; falta `users.personId` | Consulta por DNI |
| 🟡 Baja | Sin paginación en algunos listados | Rendimiento |
| 🟡 Baja | Sin i18n | Alcance |

---

## Próximos 5 pasos concretos

1. Cerrar primero los bloqueos del Portal del Operario: restringir padrón por cuenta, eliminar mocks en producción y hacer que guardar/notificar solo confirme después de una operación real.
2. Diseñar e implementar adjuntos persistentes y captura: webcam en PC, cámara móvil con permisos, selector alternativo, almacenamiento seguro y pruebas en dispositivos físicos.
3. Implementar y probar el ciclo de versiones/releases y aviso con confirmación para los destinos priorizados; después validar upgrade desde una instalación anterior.
4. Separar y validar builds/canales demo y producción; demo solo con datos sintéticos, API/base, identificadores y claves distintas.
5. Completar aceptación multiplataforma (offline, SQLite, cámara, sincronización, impresión y carga) y preparar producción (SMTP, HTTPS, backups, monitoreo/runbook); decidir multi-asociación/iOS aparte.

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
