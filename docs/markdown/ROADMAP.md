# Roadmap del proyecto

Plan de evolución desde el estado actual (web funcional con autenticación real) hasta una plataforma **web + escritorio + móvil**, con **operación offline** y despliegue de bajo costo.

Leyenda: `[x]` hecho · `[ ]` pendiente · `[~]` en progreso

---

## Fase 0 — Base para publicar (actual)

**Objetivo:** repositorio limpio, documentado y reproducible.

- [x] `.gitignore` completo y comentado.
- [x] README con stack, instalación, módulos y capturas.
- [x] Documentación en `docs/`.
- [x] Instrucciones para agentes en `AGENTS.md` y `.agents/`.
- [x] Colección de pruebas de API (Bruno).
- [x] CI básico (lint + build).
- [x] Validación de conexión a PostgreSQL al arrancar.
- [x] Health check con estado real de la base.
- [x] Matriz de roles y módulos (`admin`, `developer`, `gerente` con acceso total; el resto con su módulo propio y lecturas relacionadas).
- [x] RBAC por módulo en el backend (`requireModule`) y protección de roles institucionales.
- [x] Smoke test de API (`npm run smoke`) y guía de verificación.
- [x] `package-lock.json` versionado (npm como gestor oficial).
- [x] Licencia definida como propietaria (`UNLICENSED`) a la espera de la definitiva.
- [x] Primer release/tag `v0.1.0`.

**Criterio de salida:** `git clone` + `npm install` + `.env` + `npm run db:push` + `npm run dev` funciona sin pasos ocultos.

---

## Fase 1 — Web estable y segura

**Objetivo:** apto para uso real con datos de la asociación.

### Reestructuración del backend
- [x] `server.ts` reducido a arranque (dotenv, Vite/estáticos, `listen`).
- [x] App Express en `backend/app.ts` con rutas, middlewares y seed.
- [x] Mover lógica de servidor a `backend/` (`db`, `utils`, `middleware`, `lib`, `routes`, `services`, `config`).
- [x] Catálogo compartido de roles, módulos y fechas en `shared/`.
- [x] Dividir `backend/app.ts` en routers por dominio (`vehicles`, `persons`, `portal`, `backup`, `courses`, `users`, `roles`, `import-export`, `dashboard`, `padron-requests`, `health`).

### Arquitectura de despliegue
- [x] Decisión registrada: mantener **monolito modular** (`npm run dev`, un proceso, puerto 3000).
- [x] Guía de migración a repos separados en [`MIGRACION_ARQUITECTURA.md`](MIGRACION_ARQUITECTURA.md).
- [ ] Migrar a backend/frontend/shared separados solo cuando se cumplan ≥ 2 triggers del documento.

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

### Calidad
- [x] Vitest + Supertest configurados (base de pruebas `padron_vehicular_test`).
- [x] Supertest para rutas críticas: **277 pruebas en 18 archivos** (auth, usuarios, padrón, portal, health, env, importación, restablecimiento de contraseña, uploads).
- [x] Unitarias para `shared/date-utils.ts`, `backend/utils/validation.ts`, `backend/utils/excel-handler.ts` y `backend/services/upload.service.ts`.
- [x] Playwright para flujos E2E (login, alta, swap de padrón, importación Excel) en puerto dedicado 3100.
- [x] axe-core para accesibilidad (sin violaciones graves en los módulos principales, tema claro y oscuro).
- [x] Cobertura por encima del objetivo del 60 % (≈68 % líneas / 51 % ramas).

### Producto
- [ ] Notificaciones de vencimiento (email/WhatsApp).
- [ ] Reportes programados.
- [ ] Multi-asociación (tenant) si aplica.
- [x] Prototipo de UI de los 16 módulos en `docs/prototipos/` (HTML estático, interactivo, SVG vectorial y captura WebP, generados desde la app real).

**Criterio de salida:** ningún dato sensible en texto plano; pruebas automatizadas en CI; deploy web con HTTPS.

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
- [ ] Resolución de conflictos (last-write-wins con auditoría o merge por campo).
- [ ] Escrituras encoladas automáticamente (requiere la política de conflictos).
- [ ] Esquema SQLite espejo del modelo principal (`tauri-plugin-sql`).
- [ ] Pruebas de corte de red y reconexión.

**Decisión tomada:** PostgreSQL sigue siendo la fuente de verdad central; el
dispositivo guarda una copia de trabajo con cola de cambios.

**Detalle completo:** [`FASE-2-OFFLINE.md`](FASE-2-OFFLINE.md).

**Estado del entorno:** Rust **1.100.0** instalado ✅; Build Tools de Visual Studio
(MSVC 14.44) instalado ✅. El contenedor Tauri ya se puede compilar; falta
generar el primer instalador y cerrar el almacén SQLite. Ver §5 del documento de
la fase.

---

## Fase 3 — Escritorio

**Objetivo:** aplicación instalable para oficina con acceso local.

- [x] Elegir **Tauri v2** como contenedor (`.exe`, `.msi`, `.apk` con un solo frontend).
- [x] Andamiaje `src-tauri/` con `tauri.conf.json`, bundling NSIS/MSI y CSP.
- [x] Instalar toolchain (Rust 1.100 + MSVC 14.44).
- [ ] Compilar el primer `.exe`.
- [ ] Reutilizar la SPA y el cliente API.
- [ ] SQLite local + sincronización.
- [ ] Impresión directa de reportes.
- [ ] Actualizaciones automáticas.
- [ ] Firma de código (Windows/macOS) si se distribuye.
- [ ] Empaquetado en CI (MSI/DMG/AppImage).

---

## Fase 4 — Móvil

**Objetivo:** captura en campo con cámara y modo offline.

- [ ] PWA instalable (manifest + service worker) como primer paso.
- [ ] Evaluar **Capacitor** para acceso nativo.
- [ ] Cámara para DNI, licencia, SOAT y unidad.
- [ ] Compresión y almacenamiento local de imágenes.
- [ ] SQLite/almacenamiento local y sincronización.
- [ ] Notificaciones push.
- [ ] Diseño mobile-first y accesibilidad táctil.

---

## Fase 5 — Escala y operación

- [ ] Observabilidad (logs estructurados, métricas, alertas).
- [ ] Backups automáticos y restauración probada.
- [ ] Migraciones con ventana de mantenimiento.
- [ ] Pruebas de carga (k6/Artillery).
- [ ] Documentación de runbook e incidentes.
- [ ] Auditoría de seguridad externa.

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
| 🔴 Alta | E2E (Playwright) y cobertura ≥ 60% | Regresiones |
| 🟠 Media | `backend/app.ts` todavía concentra el seed y el montaje | Mantenibilidad |
| 🟠 Media | Sin separación frontend/API | Despliegue |
| 🟡 Baja | Sin paginación en algunos listados | Rendimiento |
| 🟡 Baja | Sin i18n | Alcance |

---

## Próximos 5 pasos concretos

1. Añadir Playwright para los flujos E2E críticos (login, alta, swap, importación).
2. Validación Zod en el 100% de las rutas de escritura.
3. Configurar CI con lint, build y tests.
4. Desplegar frontend en Vercel y API + BD en Railway/Supabase.
5. Prototipo Tauri con SQLite local.
