//! Contenedor Tauri del Padrón Vehicular.
//!
//! La app reutiliza la SPA React/Vite existente (`dist/` en producción) y el
//! cliente API. El almacén local es SQLite vía `tauri-plugin-sql`, con el
//! esquema espejo definido en `frontend/src/repository/offline/sqlite-schema.ts`.
//!
//! Ver `docs/markdown/FASE-2-OFFLINE.md` y `docs/markdown/FASE-3-ESCRITORIO.md`.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_log::Builder::default().build())
        .plugin(tauri_plugin_sql::Builder::default().build());
    #[cfg(desktop)]
    let app = app
        // Actualizador firmado: la clave pública y el endpoint viven en
        // `tauri.conf.json` → `plugins.updater`. La clave privada solo se usa
        // al firmar releases (nunca se guarda en el repositorio).
        .plugin(tauri_plugin_updater::Builder::new().build())
        // `relaunch()` tras instalar una actualización en macOS/Linux.
        .plugin(tauri_plugin_process::init());
    app.run(tauri::generate_context!())
        .expect("error al iniciar la aplicación Tauri");
}
