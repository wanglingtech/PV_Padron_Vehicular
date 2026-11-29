//! Contenedor Tauri del Padrón Vehicular.
//!
//! Estado Fase 2: andamiaje mínimo. La app abre el frontend React ya existente
//! (`npm run dev` en desarrollo, `dist/` en producción).
//!
//! Lo que falta y dónde va:
//!  - Base SQLite local  → módulo `db` + `tauri-plugin-sql`.
//!  - Comandos al front  → módulo `commands` + `invoke_handler`.
//!  - Cola de sincronización → módulo `sync`.
//!
//! No se implementan todavía porque el equipo aún no tiene instalado el
//! toolchain de Rust (`rustup` + Build Tools de Visual Studio), así que no
//! podrían compilarse ni verificarse.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::default().build())
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación Tauri");
}
