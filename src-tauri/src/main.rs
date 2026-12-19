#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod database;
mod documents;

#[cfg(all(debug_assertions, feature = "smoke"))]
mod smoke;

use tauri::Manager;

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(all(debug_assertions, feature = "smoke"))]
    let builder = smoke::install(builder);
    builder
        .setup(|app| {
            #[cfg(not(all(debug_assertions, feature = "smoke")))]
            let data = app.path().app_local_data_dir()?;
            #[cfg(all(debug_assertions, feature = "smoke"))]
            let data = std::path::PathBuf::from(std::env::var("PROBENMAKER_TEST_DIR")?).join("app");
            std::fs::create_dir_all(&data)?;
            let database = database::Database::open(&data.join("probenmaker.sqlite3"))?;
            let folder = database.setting("folder")?;
            let default_folder = folder.is_none();
            let root = if cfg!(all(debug_assertions, feature = "smoke")) {
                data.parent().unwrap().join("Proben")
            } else {
                folder
                    .map(Into::into)
                    .unwrap_or(app.path().document_dir()?.join("Probenmaker"))
            };
            app.manage(documents::Documents::new(root, data, default_folder));
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            database::read_pool,
            database::write_pool,
            database::acquire_lease,
            database::release_lease,
            database::get_setting,
            database::set_setting,
            documents::choose_folder,
            documents::list_files,
            documents::choose_files,
            documents::read_document,
            documents::write_document,
            documents::import_document,
            documents::delete_document,
            documents::export_document
        ])
        .run(tauri::generate_context!())
        .expect("Probenmaker konnte nicht starten");
}
