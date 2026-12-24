# Contexto del proyecto

## Qué es

Sistema de gestión de **padrón vehicular** para asociaciones de transporte público. Cubre altas, bajas, reasignaciones de padrón, control documentario, fiscalización, portal institucional y auditoría.

## Alcance funcional actual

- Padrón de vehículos con número de padrón desacoplado del `id` interno.
- Propietarios y conductores (relaciones muchos-a-muchos con vigencia).
- SOAT/AFOCAT, CITV, licencia de conducir y curso vial anual.
- Intercambio transaccional de padrones (`SWAP`) con historial inmutable.
- Importación/exportación Excel y PDF.
- Portal institucional (publicaciones, eventos, carrusel).
- Portal del operario prototipado: usa fotos/datos/fechas ficticios; el selector solo mantiene la imagen en estado de UI, no hay captura webcam demostrada ni guardado persistente. No tratarlo como funcional para producción.
- Auditoría de cambios y backups JSON/SQL.
- RBAC por módulo (roles y permisos).

## Estado real (importante)

- **Autenticación real:** `POST /api/auth/login` valida correo y contraseña contra PostgreSQL. La sesión se entrega en una cookie `HttpOnly` (`padron_session`) y también como JWT Bearer para API/pruebas.
- **Contraseñas con argon2id** en `users.password`. Las claves heredadas en texto plano se migran al arrancar y en el primer login exitoso.
- **RBAC en el servidor:** `requireAuth`, `requireAdmin` y `requireModule` validan rol y permisos en cada petición, refrescando el rol desde la base.
- **Alcance de vehículos pendiente:** `GET /api/vehicles` y `GET /api/vehicles/:id` actualmente no aplican autenticación ni filtro por `assignedPadron`; revisar el contrato público y cerrar autorización por entidad antes de cargar datos reales.
- **Backend separado:** la lógica de servidor vive en `backend/` (`app.ts`, `routes/`, `services/`, `middleware/`, `db/`, `utils/`). `server.ts` solo arranca Express, Vite o los estáticos.
- **Catálogo compartido:** roles, módulos y utilidades de fecha viven en `shared/` y los importan frontend y backend.
- **Pruebas automatizadas:** Vitest + Supertest, **305 pruebas en 24 archivos** (incluye fixtures sintéticos de importación, conflictos, offline y rutas/rotación). Playwright cubre flujos críticos, pero aún faltan E2E del Portal del Operario, aislamiento por unidad y cámara/adjuntos.
- **Importación/exportación Excel:** formato de padrón completo y planillas de constatación (solo conductor). Ver [`docs/markdown/IMPORTACION-EXPORTACION.md`](../docs/markdown/IMPORTACION-EXPORTACION.md).
- **Rutas y rotación:** circuitos en PostgreSQL con trazado real, paraderos, geocerca y asignación por unidad; grupos de conductores que rotan semanalmente entre rutas. Ver [`docs/markdown/RUTAS-Y-ROTACION.md`](../docs/markdown/RUTAS-Y-ROTACION.md).
- **Offline:** caché en IndexedDB, cola automática (`outbox`) para vehículos, personas y curso vial, conflictos last-write-wins con HTTP 409 y espejo SQLite en Tauri.
- **Escritorio:** contenedor Tauri v2 con NSIS/MSI, espejo SQLite e impresión PDF. Se generó un instalador inicial; generación no equivale a aceptación en un equipo real. Faltan probar el espejo SQLite, webcam/permisos, firma, publicación y actualización automática. CI de escritorio en `.github/workflows/desktop.yml`.
- **Demo frente a producción:** hay una guía de despliegue, pero eso no confirma que existan despliegues aislados. Mantener demo solo con datos sintéticos y separar API, base, cuentas, medios, builds, identificadores y canal antes de publicar cualquiera.
- **Notificaciones:** resumen diario de vencimientos por correo y reporte semanal programado. El Directorio WhatsApp ya no inventa números: sin teléfono real el contacto queda inhabilitado y un rol con escritura puede agregarlo.

## Decisiones de arquitectura

| Decisión | Motivo |
| :--- | :--- |
| Drizzle ORM | Tipado extremo a extremo y migraciones reproducibles. |
| PostgreSQL | Integridad relacional, transacciones y consultas analíticas. |
| Express + Vite en un proceso | Simplicidad de desarrollo y despliegue inicial. |
| Un solo repositorio | Frontend, API, esquema y documentación versionados juntos. |
| Firebase Auth opcional | Login con Google sin gestionar contraseñas. |

## Visión multiplataforma

El plan es reutilizar el núcleo web y añadir:

- **Escritorio:** Tauri (preferido por tamaño y seguridad) o Electron.
- **Móvil:** PWA/Capacitor con cámara.
- **Offline:** SQLite local + cola de sincronización hacia PostgreSQL.

Ver `docs/markdown/ROADMAP.md`.
