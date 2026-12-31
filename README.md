# 🚐 Sistema de Gestión de Padrón Vehicular

Sistema integral para la administración, fiscalización y control documental del **padrón vehicular de asociaciones de transporte público** (mototaxis, motofurgones y unidades autorizadas).

Permite mantener un padrón depurado, gestionar propietarios y conductores, controlar vencimientos (SOAT/AFOCAT, CITV, licencias y curso vial), administrar la cartelera institucional y operar con trazabilidad completa mediante auditoría inmutable.

<p align="center">
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" />
  <img alt="Express" src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white" />
  <img alt="Drizzle ORM" src="https://img.shields.io/badge/Drizzle_ORM-0.45-C5F74F?logo=drizzle&logoColor=black" />
</p>

> **Estado del proyecto:** núcleo web implementado: autenticación con argon2id/JWT/cookie `HttpOnly`, permisos por módulo y por unidad, módulos de padrón y gestión, **378 pruebas en 29 archivos** + E2E Playwright, rutas/rotación, importación/exportación, caché/cola offline, **Portal del Operario real con cámara en vivo y adjuntos privados**, **PWA instalable** con aviso «Recargar para actualizar», contenedor Tauri con **actualizador firmado** y pipeline de release con `latest.json`. **Aún no está listo para cargar datos reales de la asociación.** Falta ejecutar un release real y probar el upgrade sobre una instalación anterior, validar SQLite/offline/impresión en equipos destino, cerrar el offline de adjuntos, probar en dispositivos físicos y terminar la separación demo/producción (modo demo estático para Vercel y acceso con Google, en curso). El detalle, estado y criterios de salida están en [`docs/markdown/ROADMAP.md`](docs/markdown/ROADMAP.md).

---

## 📑 Tabla de contenido

- [¿Qué es?](#-qué-es)
- [Capturas](#-capturas)
- [Módulos](#-módulos)
- [Stack tecnológico](#-stack-tecnológico)
- [Arquitectura](#-arquitectura)
- [Estructura del proyecto](#-estructura-del-proyecto)
- [Requisitos](#-requisitos)
- [Instalación rápida](#-instalación-rápida)
- [Variables de entorno](#-variables-de-entorno)
- [Scripts disponibles](#-scripts-disponibles)
- [Base de datos y migraciones](#-base-de-datos-y-migraciones)
- [Pruebas de API (Bruno)](#-pruebas-de-api-bruno)
- [Despliegue](#-despliegue)
- [Seguridad](#-seguridad)
- [Roadmap](#-roadmap)
- [Documentación](#-documentación)
- [Contribuir](#-contribuir)
- [Licencia](#-licencia)

---

## 🎯 ¿Qué es?

El sistema resuelve el ciclo de vida completo de una unidad de transporte:

1. **Alta** de vehículo y propietario(s).
2. **Asignación / reasignación / intercambio** de número de padrón sin romper el historial.
3. **Control documentario** de SOAT/AFOCAT, CITV, licencia de conducir y curso vial.
4. **Fiscalización** con alertas de vencimiento y semaforización.
5. **Baja / retiro** de unidades con motivo, fecha y usuario responsable.
6. **Auditoría** de cada cambio sobre los datos.

Además incluye un **portal institucional** (cartelera, comunicados y agenda), un **Portal del Operario** conectado a la API real (ficha de la unidad asignada, cámara en vivo con cambio frontal/trasera, adjuntos privados en PostgreSQL, auditoría) y módulos de **importación/exportación** en PDF y Excel.

---

## 📸 Capturas

> Las capturas se encuentran en [`docs/screenshots/`](docs/screenshots/) en formato **WebP** (un 45–70% más livianas que PNG). Si acabas de clonar el repositorio y aún no existen, consulta [docs/screenshots/README.md](docs/screenshots/README.md).

| Módulo | Captura |
| :--- | :--- |
| Inicio de sesión | ![Login](docs/screenshots/01-login.webp) |
| Portal institucional | ![Portal](docs/screenshots/02-portal-inicio.webp) |
| Dashboard estadístico | ![Dashboard](docs/screenshots/03-dashboard.webp) |
| Padrón vehicular | ![Padrón](docs/screenshots/04-padron.webp) |
| Directorio de personas | ![Personas](docs/screenshots/05-personas.webp) |
| Conductores y curso vial | ![Curso vial](docs/screenshots/06-curso-vial.webp) |
| Alertas de vencimiento | ![Vencimientos](docs/screenshots/07-vencimientos.webp) |
| Importar / Exportar | ![Importar](docs/screenshots/08-importar-exportar.webp) |
| Portal del operario | ![Operario](docs/screenshots/09-operario-portal.webp) |
| Historial de auditoría | ![Auditoría](docs/screenshots/10-historial.webp) |
| Cuentas y accesos | ![Usuarios](docs/screenshots/11-usuarios.webp) |
| Configuración | ![Configuración](docs/screenshots/12-configuracion.webp) |
| Gestión del portal | ![Gestión portal](docs/screenshots/13-gestion-portal.webp) |
| Backup y migración | ![Backup](docs/screenshots/14-backup-migracion.webp) |
| Directorio WhatsApp | ![Directorio](docs/screenshots/15-directorio-whatsapp.webp) |

### 🧩 Prototipos de UI

Cada módulo tiene además un **prototipo navegable** generado desde la UI real del
sistema (no es un rediseño): HTML estático, versión interactiva con tema claro/oscuro
y vista móvil, vector SVG importable en Figma y captura WebP.

```bash
npm run prototipos:servir   # http://localhost:4321/
```

Ver [`docs/prototipos/README.md`](docs/prototipos/README.md).

---

## 🧩 Módulos

| Módulo | Descripción | Permiso |
| :--- | :--- | :--- |
| **Inicio & Cartelera** | Portal público con carrusel, comunicados, agenda y calendario de eventos. | Lectura |
| **Dashboard estadístico** | Métricas de flota, estados, documentos por vencer y gráficos. | Lectura / Escritura |
| **Padrón vehicular** | Listado maestro, búsqueda, filtros, orden, paginación y ficha detallada. | Lectura / Escritura |
| **Registrar unidad** | Alta de vehículo con placa, motor, propietarios y documentación. | Escritura |
| **Directorio de personas** | Propietarios y conductores con DNI, contacto y ficha. | Lectura / Escritura |
| **Conductores & curso vial** | Carga de actas, cruce por DNI y sincronización masiva. | Lectura / Escritura |
| **Directorio WhatsApp** | Contactos por rol con enlace directo a WhatsApp y edición del número. | Lectura / Escritura |
| **Rutas & Rotación** | Circuitos con trazado real, paraderos, grupos de conductores y rotación semanal. | Lectura / Escritura |
| **Alertas de vencimiento** | SOAT/AFOCAT, CITV, licencias y cursos con semaforización. | Lectura / Escritura |
| **Importar / Exportar** | Importación idempotente desde Excel/PDF y exportación de reportes. | Escritura |
| **Portal del operario** | Ficha real de la unidad asignada, cámara en vivo (trasera/frontal), adjuntos privados, guardado con auditoría y notificación. | Escritura |
| **Gestión del portal** | CRUD de publicaciones, eventos y orden del carrusel. | Escritura |
| **Backup & migración** | Exportación JSON/SQL y restauración de la base de datos. | Escritura |
| **Historial de auditoría** | Bitácora inmutable de cambios por entidad y usuario. | Lectura |
| **Cuentas y accesos** | Usuarios, roles y matriz de permisos por módulo. | Escritura |
| **Configuración & empresa** | Datos institucionales, logo y preferencias visuales. | Lectura / Escritura |

### Distribución por roles

`admin`, `developer` (programador/soporte) y `gerente` acceden a **todos** los módulos. El resto de roles solo ve su módulo propio y las lecturas relacionadas:

> Esta es la matriz de módulos; el servidor aplica RBAC por módulo y, además, toda cuenta con `assignedPadron` solo puede consultar/operar sobre su unidad (un operario sin unidad recibe 403).

| Rol | Módulo propio (escritura) | Lecturas relacionadas |
| :--- | :--- | :--- |
| `operator` | Portal del Operario | Inicio, Dashboard, Padrón, Personas, Curso Vial, Vencimientos, Directorio, Rutas (solo lectura) |
| `tesorero` | Importar / Exportar | Inicio, Dashboard, Padrón, Personas, Curso Vial, Vencimientos, Auditoría, Directorio, Configuración, Backup, Rutas (solo lectura) |
| `fiscalizador` | Alertas de Vencimiento | Inicio, Dashboard, Padrón, Personas, Curso Vial, Auditoría, Directorio, Rutas (solo lectura) |
| `secretaria` | Personas, Curso Vial, Directorio, Gestión del Portal, Rutas | Inicio, Dashboard, Padrón, Vencimientos, Auditoría |
| `registrador` | Registrar Unidad, Padrón, Personas, Rutas | Inicio, Dashboard, Curso Vial, Vencimientos, Directorio |

La matriz completa y el detalle del RBAC están en [`docs/markdown/ROLES.md`](docs/markdown/ROLES.md). El backend valida las escrituras con `requireModule`, no solo el menú del frontend.

---

## 🛠 Stack tecnológico

### Frontend
| Tecnología | Uso |
| :--- | :--- |
| **React 19** + **TypeScript 5.8** | Interfaz SPA y tipado estricto. |
| **Vite 6** | Dev server, HMR y build de producción. |
| **Tailwind CSS 4** | Estilos utilitarios y diseño responsive. |
| **Lucide React** | Iconografía. |
| **Recharts** | Gráficos del dashboard. |
| **Leaflet** | Mapas y rutas de vehículos. |
| **Motion** | Animaciones. |
| **SweetAlert2** | Diálogos y notificaciones. |
| **jsPDF + AutoTable** | Generación de PDF. |
| **ExcelJS** | Importación/exportación Excel. |

### Backend
| Tecnología | Uso |
| :--- | :--- |
| **Node.js 20+** + **Express 4** | API REST y servidor de la SPA. |
| **tsx** | Ejecución directa de TypeScript en desarrollo. |
| **esbuild** | Empaquetado del servidor para producción. |
| **Drizzle ORM 0.45** | Esquema tipado, consultas y migraciones. |
| **pg (node-postgres)** | Pool de conexiones a PostgreSQL. |
| **Zod 4** | Validación de payloads. |
| **dotenv** | Carga de variables de entorno. |
| **@google/genai** | Procesamiento de documentos con Gemini (opcional). |

### Datos e infraestructura
| Tecnología | Uso |
| :--- | :--- |
| **PostgreSQL 17** | Base de datos relacional principal. |
| **Vercel** | Frontend estático / SPA. |
| **Railway / Supabase / Neon** | API y PostgreSQL gestionado (según presupuesto). |

---

## 🏗 Arquitectura

```mermaid
flowchart LR
    subgraph Cliente
        A[React 19 SPA]
        B[Portal institucional]
        C[Portal del operario]
    end

    subgraph Servidor
        D[Express 4 API REST]
        E[Middleware auth / RBAC]
        F[Servicios: Excel, PDF, Backup, IA]
    end

    subgraph Datos
        G[(PostgreSQL 17)]
        I[Gemini API]
    end

    A -->|/api/*| D
    B --> D
    C --> D
    D --> E
    E --> G
    D --> F
    F --> G
    F -.->|procesamiento opcional| I
```

**Patrón:** monolito modular. El frontend y la API comparten tipos y esquema; en desarrollo un único proceso Express sirve la SPA mediante middleware de Vite. En producción Express sirve los archivos estáticos de `dist/`.

### Modelo de datos (resumen)

```mermaid
erDiagram
    USERS ||--o{ AUDIT_LOGS : registra
    SYSTEM_ROLES ||--o{ USERS : asigna
    PERSONS ||--o{ VEHICLE_OWNERS : posee
    PERSONS ||--o{ VEHICLE_DRIVERS : conduce
    VEHICLES ||--o{ VEHICLE_OWNERS : tiene
    VEHICLES ||--o{ VEHICLE_DRIVERS : tiene
    VEHICLES ||--o{ INSURANCES : asegura
    VEHICLES ||--o{ TECHNICAL_INSPECTIONS : inspecciona
    VEHICLES ||--o{ ROAD_SAFETY_COURSES : capacita
    VEHICLES ||--o{ DRIVER_LICENSES : licencia
    VEHICLES ||--o{ VEHICLE_PADRON_HISTORY : historial
    VEHICLES ||--o{ PADRON_CHANGE_REQUESTS : solicita
```

El diagrama completo está en [`docs/markdown/DIAGRAMAS.md`](docs/markdown/DIAGRAMAS.md).

---

## 📁 Estructura del proyecto

```text
padrón-vehicular/
├── .agents/                 # Instrucciones y convenciones para agentes de IA
├── .github/                 # CI, plantillas de issues/PR y dependabot
├── api-tests/bruno/         # Colección Bruno para probar la API
├── backend/                 # Punto de entrada y re-exports del backend
├── database/
│   └── schema.sql           # Esquema SQL generado desde Drizzle
├── docs/                    # Documentación del proyecto
│   └── screenshots/         # Capturas de los módulos
├── drizzle/                 # Migraciones generadas por drizzle-kit
├── backend/
│   ├── app.ts               # App Express: middlewares, rutas y seed
│   ├── config/              # Variables de entorno y sesión
│   ├── db/                  # Esquema, conexión y consultas Drizzle
│   ├── middleware/          # Autenticación y RBAC del servidor
│   ├── routes/              # Rutas por dominio (auth, etc.)
│   ├── services/            # Password, tokens y lógica de auth
│   └── utils/               # Excel, PDF, backup, validación
├── shared/                  # Roles, módulos y utilidades compartidas
├── frontend/
│   ├── public/              # Recursos estáticos
│   └── src/
│       ├── api/             # Cliente HTTP
│       ├── components/      # Componentes reutilizables
│       ├── context/         # Auth, tema y estado global
│       ├── hooks/           # Hooks personalizados
│       ├── types/           # Tipos compartidos
│       ├── utils/           # PDF, alertas y rutas del cliente
│       └── views/           # Vistas por módulo
├── server.ts                # Arranque: Express + Vite/estático
├── index.html               # HTML raíz de la SPA
├── package.json
├── tsconfig.json
├── vite.config.ts
└── .env.example
```

---

## ✅ Requisitos

| Herramienta | Versión mínima | Notas |
| :--- | :--- | :--- |
| **Node.js** | 20 LTS (probado con 24) | Incluye npm. |
| **npm** | 10+ | Gestor oficial del proyecto. |
| **PostgreSQL** | 15+ (probado con 17) | Servicio local o remoto. |
| **Git** | 2.40+ | Control de versiones. |
| **Bruno** | 1.30+ | Opcional, para probar la API. |

---

## 🚀 Instalación rápida

### 1. Clonar el repositorio

```bash
git clone https://github.com/<tu-usuario>/padron-vehicular.git
cd padron-vehicular
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Crear la base de datos

Con PostgreSQL local en el puerto `5432`:

```bash
# Windows (ruta típica del instalador)
"C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres -c "CREATE DATABASE padron_vehicular;"

# Linux / macOS
createdb -U postgres padron_vehicular
```

### 4. Configurar variables de entorno

```bash
# Windows
copy .env.example .env

# Linux / macOS
cp .env.example .env
```

Edita `.env` con tus credenciales reales (ver [Variables de entorno](#-variables-de-entorno)).

### 5. Crear el esquema y datos base

```bash
npm run db:push
```

Esto crea las 15 tablas desde `backend/db/schema.ts`. Los roles, usuarios y contenido base se insertan automáticamente al arrancar por primera vez.

### 6. Arrancar en desarrollo

```bash
npm run dev
```

Abre **http://localhost:3000**.

> Credenciales demo (solo si `SEED_DEMO_DATA=true`): `admin@transporte.pe` / `admin123` y `operador@transporte.pe` / `operador123`. El login valida contra PostgreSQL con **argon2id**; ver [Autenticación](docs/markdown/AUTENTICACION.md) y [Seguridad](#-seguridad).

> ⚠️ **Antes de publicar en producción** las cuentas demo deben desaparecer (sus contraseñas son públicas). El backend se encarga: con `NODE_ENV=production` no las crea y **se niega a arrancar** si las detecta. Para una instalación real:
> ```bash
> npm run db:remove-demo-users   # elimina las cuentas demo
> npm run admin:create           # crea tu administrador real (te lo pregunta)
> ```

---

## 🔐 Variables de entorno

Copia `.env.example` y completa los valores. **Nunca subas tu `.env` real.**

| Variable | Obligatoria | Descripción |
| :--- | :---: | :--- |
| `SQL_HOST` | ✅ | Host de PostgreSQL (`localhost` en desarrollo). |
| `SQL_PORT` | ✅ | Puerto (`5432` por defecto). |
| `SQL_USER` | ✅ | Usuario de la aplicación. |
| `SQL_PASSWORD` | ✅ | Contraseña del usuario. |
| `SQL_DB_NAME` | ✅ | Nombre de la base (`padron_vehicular`). |
| `SQL_SSL` | ❌ | `true` para PostgreSQL gestionado que exija SSL. |
| `SQL_ADMIN_USER` | ❌ | Usuario para `drizzle-kit` (por defecto usa `SQL_USER`). |
| `SQL_ADMIN_PASSWORD` | ❌ | Contraseña para `drizzle-kit` (por defecto usa `SQL_PASSWORD`). |
| `AUTH_DEV_MODE` | ❌ | `true` habilita tokens de desarrollo. En producción debe ser `false`. |
| `JWT_SECRET` | ✅ (prod) | Secreto para firmar sesiones JWT (mínimo 32 caracteres en producción). |
| `JWT_EXPIRES_IN` | ❌ | Duración de la sesión (`8h` por defecto). |
| `AUTH_COOKIE_NAME` | ❌ | Nombre de la cookie de sesión (`padron_session`). |
| `AUTH_COOKIE_SECURE` | ❌ | `true` fuerza cookies `Secure` (HTTPS). En producción se activa solo. |
| `AUTH_COOKIE_SAME_SITE` | ❌ | `lax` (mismo origen) o `none` (dominios distintos, requiere HTTPS). |
| `CORS_ORIGIN` | ❌ | Orígenes permitidos separados por coma. Vacío = mismo origen. |
| `GEMINI_API_KEY` | ❌ | Clave de Google Gemini para funciones de IA. |
| `APP_URL` | ❌ | URL pública de la aplicación. |

---

## 📜 Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo con Vite y API Express. |
| `npm run build` | Compila la SPA y empaqueta el servidor en `dist/`. |
| `npm start` | Ejecuta el servidor compilado (`dist/server.cjs`). |
| `npm run preview` | Previsualiza el build de Vite. |
| `npm run lint` | Verificación de tipos con TypeScript en modo estricto (`tsc --noEmit`). |
| `npm test` | Pruebas automatizadas (Vitest + Supertest, **378 pruebas en 29 archivos**) sobre la base `padron_vehicular_test`. |
| `npm run version:verificar` | Comprueba que la versión esté sincronizada en `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml` y `Cargo.lock`. |
| `npm run release -- 0.2.0` | Actualiza versiones, verifica, crea commit+tag `v0.2.0` (`--push` publica; `--no-git` solo escribe archivos). |
| `npm run release:manifiesto` | Genera `latest.json` y renombra artefactos ASCII a partir de una carpeta de build (`scripts/build-latest-json.mjs`). |
| `npm run firmar:verificar` | Verifica que la clave privada del updater exista fuera del repo y coincida con la pública de `tauri.conf.json`. |
| `npm run firmar:updater` | Guía para generar o rotar claves de firma del actualizador (nunca guarda la privada en el repo). |
| `npm run desktop:build` | Compila los instaladores de escritorio con Tauri (sin artefactos de updater; usar `src-tauri/tauri.release.conf.json` para firmarlos). |
| `npm run test:watch` | Modo interactivo de las pruebas. |
| `npm run test:e2e` | Pruebas E2E con Playwright (puerto 3100, base `padron_vehicular_test`). |
| `npm run test:coverage` | Suite con informe de cobertura (objetivo ≥ 60 %). |
| `npm run db:push` | Aplica el esquema de Drizzle a la base de datos. |
| `npm run db:generate` | Genera una migración SQL desde el esquema. |
| `npm run db:studio` | Abre Drizzle Studio para explorar la base. |
| `npm run db:reset-demo-passwords` | Restablece las contraseñas de las cuentas demo (solo desarrollo). |
| `npm run db:remove-demo-users` | Elimina las cuentas demo de la base (antes de publicar en producción). |
| `npm run admin:create` | Crea un administrador real (interactivo) con hash argon2. |
| `npm run clean` | Elimina `dist/` y artefactos de build. |

---

## 🗄 Base de datos y migraciones

La **fuente de verdad** del esquema es [`backend/db/schema.ts`](backend/db/schema.ts). El archivo [`database/schema.sql`](database/schema.sql) es una instantánea completa generada con `npm run db:schema-sql` (no se edita a mano) y sirve como referencia para crear una base vacía.

```bash
# Tras cambiar schema.ts
npm run db:generate     # crea drizzle/000X_*.sql
npm run db:push         # aplica los cambios a la base local
npm run db:schema-sql   # regenera database/schema.sql (referencia completa)

# Alternativa: ejecutar las migraciones manualmente en orden
psql -U postgres -d padron_vehicular -f drizzle/0000_*.sql
```

> Si la consola muestra `no existe la relación «vehicle_attachments»` (u otra tabla recién agregada), falta aplicar el esquema a esa base: ejecuta `npm run db:push` con el `.env` correcto.

### Tablas principales

`system_roles`, `users`, `password_reset_tokens`, `persons`, `vehicles`, `vehicle_owners`, `vehicle_drivers`, `vehicle_attachments`, `insurances`, `technical_inspections`, `road_safety_courses`, `driver_licenses`, `vehicle_padron_history`, `padron_change_requests`, `routes`, `route_groups`, `route_group_members`, `route_rotations`, `audit_logs`, `portal_posts`, `portal_events`.

---

## 🧪 Pruebas de API (Bruno)

La colección vive en [`api-tests/bruno/`](api-tests/bruno/):

1. Abre **Bruno** → *Open Collection* → selecciona `api-tests/bruno`.
2. Elige el entorno `local` (`api-tests/bruno/environments/local.bru`).
3. Ejecuta las peticiones: health, vehículos, personas, dashboard, portal, auditoría y rutas/rotación.

Las peticiones de escritura envían los headers de desarrollo (`Authorization: Bearer dev-admin-token`). Con `AUTH_DEV_MODE=false` debes iniciar sesión con `POST /api/auth/login` y reemplazarlos por el token Bearer devuelto.

> También puedes importar la colección en Postman si lo prefieres; Bruno se eligió por ser *git-friendly* (cada request es un archivo de texto).

---

## ☁️ Despliegue

La arquitectura actual es un **monolito Express** que sirve la SPA. Hay dos caminos:

### Opción A — Recomendada a corto plazo (gratis)
- **Frontend (SPA)** → **Vercel** (`npm run build`, salida `dist/`).
- **API + PostgreSQL** → **Railway** o **Render** (ejecuta `dist/server.cjs`).
- **PostgreSQL gestionado** → **Supabase** o **Neon** (free tier).

### Opción B — Todo en Railway
- Un solo servicio con `npm run build && npm start` y un addon PostgreSQL.

### Opción C — Vercel serverless
- Requiere adaptar `backend/app.ts` a un handler serverless y separar el frontend. Está previsto en el roadmap.

> **Nota:** la web usa `/api/*` en el mismo origen. Para escritorio/móvil (o frontend y API separados) existe `VITE_API_BASE_URL` y CORS; el detalle está en [`docs/markdown/guias/06-escritorio-y-movil.md`](docs/markdown/guias/06-escritorio-y-movil.md) y [`docs/markdown/DESPLIEGUE.md`](docs/markdown/DESPLIEGUE.md).

---

## 🔒 Seguridad

Antes de publicar el repositorio o desplegar con datos reales, revisa [`SECURITY.md`](SECURITY.md) y [`docs/markdown/SEGURIDAD.md`](docs/markdown/SEGURIDAD.md). Puntos clave:

- ✅ Autenticación real con argon2id, JWT firmado y cookie `HttpOnly`; los tokens `dev-*` solo existen en desarrollo (`AUTH_DEV_MODE=true` o `NODE_ENV!=production`).
- ✅ Las contraseñas se guardan cifradas con argon2id; las claves heredadas en texto plano se migran al arrancar.
- ✅ `helmet`, CORS configurable y rate limit en login, escrituras, subidas y restablecimiento.
- ✅ La integración con **Firebase se eliminó**: la autenticación es 100 % propia (PostgreSQL + JWT + argon2id) y no queda ninguna clave de terceros en el repositorio.
- ✅ Sanitización de archivos subidos (tipo, tamaño, nombre y firma binaria) y URLs de multimedia.
- ✅ Recuperación de contraseña por correo (token 32 bytes, hash SHA-256, un uso, 60 min, invalida previos, respuesta idéntica).
- ✅ `npm audit` sin vulnerabilidades altas ni críticas en CI.
- ⚠️ En producción define `JWT_SECRET` (mínimo 32 caracteres), `AUTH_DEV_MODE=false`, `AUTH_COOKIE_SECURE=true` y `SEED_DEMO_DATA=false`.

---

## 🗺 Roadmap

El plan por fases (web, escritorio, móvil, offline y SQLite) está en [`docs/markdown/ROADMAP.md`](docs/markdown/ROADMAP.md). Resumen:

| Fase | Objetivo |
| :--- | :--- |
| **0. Base** | Repositorio, documentación, CI y despliegue web. |
| **1. Web estable** | Núcleo implementado: autenticación, RBAC, Portal del Operario real, cámara y adjuntos privados. Pendiente: modo demo estático + Google, SMTP real y aceptación. 🚧 |
| **2. Offline** | Caché IndexedDB, cola automática, conflictos y espejo SQLite implementados; adjuntos offline y aceptación en dispositivo pendientes. 🚧 |
| **3. Escritorio** | Tauri v2, instaladores, actualizador firmado, PWA y workflow de release con `latest.json`. Pendiente: ejecutar release real, upgrade probado, firma de código y aceptación. 🚧 |
| **4. Móvil** | PWA instalable y cámara frontal/trasera implementadas; pendiente validación en dispositivos físicos, offline de adjuntos y decisión APK. 🚧 |
| **5. Operación** | Monitoreo, backups probados, seguridad y salida a producción pendientes. |

---

## 📚 Documentación

La documentación vive en `docs/`, organizada en tres carpetas:

| Carpeta | Contenido |
| :--- | :--- |
| [`docs/markdown/`](docs/markdown/) | Documentación técnica en Markdown. |
| [`docs/markdown/guias/`](docs/markdown/guias/README.md) | Guías paso a paso del `.env`: PostgreSQL, JWT, SMTP, Gemini, notificaciones, escritorio y despliegue gratuito con demo separado. |
| [`docs/prototipos/`](docs/prototipos/) | Prototipos de UI de los módulos principales (HTML autónomo, vector SVG e interactivo). |
| [`docs/screenshots/`](docs/screenshots/) | Capturas de pantalla de cada módulo, en formato WebP. |

| Documento | Contenido |
| :--- | :--- |
| [`docs/markdown/INSTALACION.md`](docs/markdown/INSTALACION.md) | Instalación paso a paso y solución de problemas. |
| [`docs/markdown/STACK.md`](docs/markdown/STACK.md) | Stack, versiones y justificación técnica. |
| [`docs/markdown/ARQUITECTURA_SISTEMA.md`](docs/markdown/ARQUITECTURA_SISTEMA.md) | Reglas de negocio y arquitectura. |
| [`docs/markdown/DIAGRAMAS.md`](docs/markdown/DIAGRAMAS.md) | Diagramas Mermaid (arquitectura, ER, flujos). |
| [`docs/markdown/API.md`](docs/markdown/API.md) | Endpoints de la API REST. |
| [`docs/markdown/ROLES.md`](docs/markdown/ROLES.md) | Matriz de roles, módulos y RBAC del servidor. |
| [`docs/markdown/RUTAS-Y-ROTACION.md`](docs/markdown/RUTAS-Y-ROTACION.md) | Rutas con mapa, grupos de conductores y rotación semanal. |
| [`docs/markdown/AUTENTICACION.md`](docs/markdown/AUTENTICACION.md) | Flujo de sesión, cookies HttpOnly, JWT y cambio de contraseña. |
| [`docs/markdown/MIGRACION_ARQUITECTURA.md`](docs/markdown/MIGRACION_ARQUITECTURA.md) | Cuándo y cómo separar backend, frontend y paquete compartido. |
| [`docs/markdown/VERIFICACION.md`](docs/markdown/VERIFICACION.md) | Checklist de verificación y smoke test de la Fase 0. |
| [`docs/markdown/ROADMAP.md`](docs/markdown/ROADMAP.md) | Fases y pendientes. |
| [`docs/markdown/FASE-2-OFFLINE.md`](docs/markdown/FASE-2-OFFLINE.md) | Capa offline: caché, cola de sincronización y empaquetado Tauri. |
| [`docs/markdown/FASE-3-ESCRITORIO.md`](docs/markdown/FASE-3-ESCRITORIO.md) | App de escritorio: build, SQLite, impresión, actualizaciones y CI. |
| [`docs/markdown/IMPORTACION-EXPORTACION.md`](docs/markdown/IMPORTACION-EXPORTACION.md) | Formatos Excel, mapeo de columnas y reglas de actualización. |
| [`docs/markdown/DESPLIEGUE.md`](docs/markdown/DESPLIEGUE.md) | Vercel, Railway, Supabase/Neon. |
| [`docs/markdown/CALIDAD.md`](docs/markdown/CALIDAD.md) | Indicadores de calidad y cómo medirlos. |
| [`docs/markdown/SEGURIDAD.md`](docs/markdown/SEGURIDAD.md) | Modelo de amenazas y deuda técnica. |
| [`docs/markdown/TESTING.md`](docs/markdown/TESTING.md) | Estrategia de pruebas. |
| [`docs/markdown/CONTRIBUCION.md`](docs/markdown/CONTRIBUCION.md) | Flujo de trabajo y convenciones. |
| [`docs/markdown/MANUAL_USUARIO.md`](docs/markdown/MANUAL_USUARIO.md) | Manual de uso de la interfaz. |
| [`docs/markdown/guias/README.md`](docs/markdown/guias/README.md) | Guías para obtener y configurar cada clave del `.env` paso a paso. |
| [`docs/prototipos/README.md`](docs/prototipos/README.md) | Prototipos de UI: cómo verlos y regenerarlos. |
| [`AGENTS.md`](AGENTS.md) | Guía para agentes de IA que trabajen en el repo. |

---

## 🤝 Contribuir

Lee [`CONTRIBUTING.md`](CONTRIBUTING.md) y [`docs/markdown/CONTRIBUCION.md`](docs/markdown/CONTRIBUCION.md). Antes de abrir un PR:

```bash
npm run lint
npm test
npm run build
```

Usa mensajes de commit en formato [Conventional Commits](https://www.conventionalcommits.org/).

---

## 📄 Licencia

Licencia **propietaria** (`UNLICENSED`): todos los derechos reservados. El código se publica para consulta y evaluación, pero no se concede permiso de uso, copia, modificación ni distribución sin autorización expresa del titular. La licencia definitiva (por ejemplo MIT o Apache-2.0) se decidirá antes de una distribución pública como software libre.

---

<p align="center">
  Desarrollado para la gestión transparente del transporte público 🚐
</p>
