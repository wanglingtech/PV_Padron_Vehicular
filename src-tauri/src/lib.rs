//! Contenedor Tauri del Padrón Vehicular.
//!
//! La app reutiliza la SPA React/Vite existente (`dist/` en producción) y el
//! cliente API. El almacén local es SQLite vía `tauri-plugin-sql`, con el
//! esquema espejo definido en `frontend/src/repository/offline/sqlite-schema.ts`.
//!
//! Ver `docs/markdown/FASE-2-OFFLINE.md` y `docs/markdown/FASE-3-ESCRITORIO.md`.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::default().build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación Tauri");
}
