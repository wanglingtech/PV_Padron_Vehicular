# Documentación técnica

Toda la documentación del Sistema de Padrón Vehicular en Markdown.

| Documento | Contenido |
| :--- | :--- |
| [INSTALACION.md](INSTALACION.md) | Instalación paso a paso y solución de problemas. |
| [STACK.md](STACK.md) | Stack, versiones y justificación técnica. |
| [ARQUITECTURA_SISTEMA.md](ARQUITECTURA_SISTEMA.md) | Reglas de negocio y arquitectura. |
| [DIAGRAMAS.md](DIAGRAMAS.md) | Diagramas Mermaid (arquitectura, ER, flujos). |
| [API.md](API.md) | Endpoints de la API REST. |
| [ROLES.md](ROLES.md) | Matriz de roles, módulos y RBAC del servidor. |
| [AUTENTICACION.md](AUTENTICACION.md) | Flujo de sesión, cookies HttpOnly, JWT y cambio de contraseña. |
| [MIGRACION_ARQUITECTURA.md](MIGRACION_ARQUITECTURA.md) | Cuándo y cómo separar backend, frontend y paquete compartido. |
| [VERIFICACION.md](VERIFICACION.md) | Checklist de verificación y smoke test. |
| [ROADMAP.md](ROADMAP.md) | Fases y pendientes. |
| [FASE-2-OFFLINE.md](FASE-2-OFFLINE.md) | Arquitectura offline: caché, cola de sincronización y empaquetado Tauri. |
| [FASE-3-ESCRITORIO.md](FASE-3-ESCRITORIO.md) | App de escritorio: build, impresión, actualizaciones y empaquetado en CI. |
| [IMPORTACION-EXPORTACION.md](IMPORTACION-EXPORTACION.md) | Formatos Excel aceptados, mapeo de columnas y reglas de actualización. |
| [RUTAS-Y-ROTACION.md](RUTAS-Y-ROTACION.md) | Rutas configurables, grupos de conductores y rotación semanal. |
| [DESPLIEGUE.md](DESPLIEGUE.md) | Vercel, Railway, Supabase/Neon. |
| [CALIDAD.md](CALIDAD.md) | Indicadores de calidad y cómo medirlos. |
| [SEGURIDAD.md](SEGURIDAD.md) | Modelo de amenazas y deuda técnica. |
| [TESTING.md](TESTING.md) | Estrategia de pruebas. |
| [CONTRIBUCION.md](CONTRIBUCION.md) | Flujo de trabajo y convenciones. |
| [MANUAL_USUARIO.md](MANUAL_USUARIO.md) | Manual de uso de la interfaz. |
| [guias/](guias/README.md) | Guías paso a paso del `.env` (PostgreSQL, JWT, SMTP, Gemini, notificaciones, escritorio) y del despliegue gratuito con demo separado. |

## Carpetas hermanas

| Carpeta | Contenido |
| :--- | :--- |
| [`../prototipos/`](../prototipos/) | Prototipos de UI de cada módulo (HTML, SVG, WebP). |
| [`../screenshots/`](../screenshots/) | Capturas de pantalla en formato WebP. |
| [`guias/`](guias/README.md) | Configuración del `.env` explicada paso a paso. |

Las políticas de documentación (dónde va cada cosa, convenciones de imágenes) están
en [`.agents/docs-rules.md`](../../.agents/docs-rules.md).
