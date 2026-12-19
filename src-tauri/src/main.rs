#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod database;
mod documents;
mod inbox;
mod shell;

#[cfg(all(debug_assertions, feature = "smoke"))]
mod smoke;

use tauri::{Emitter, Manager};

#[tauri::command]
async fn ask_user(window: tauri::WebviewWindow, message: String, notice: bool) -> bool {
    use rfd::{AsyncMessageDialog, MessageButtons, MessageDialogResult};
    let buttons = if notice {
        MessageButtons::Ok
    } else {
        MessageButtons::OkCancel
    };
    AsyncMessageDialog::new()
        .set_parent(&window)
        .set_title("Probenmaker")
        .set_description(message)
        .set_buttons(buttons)
        .show()
        .await
        == MessageDialogResult::Ok
}

#[tauri::command]
fn print_document(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|error| error.to_string())
}

#[tauri::command]
fn close_window(app: tauri::AppHandle) {
    app.exit(0);
}

fn main() {
    let builder = shell::install(tauri::Builder::default());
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
            let documents = documents::Documents::new(root, data, default_folder);
            documents.restore(&database)?;
            app.manage(documents);
            app.manage(database);
            shell::startup(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            close_window,
            print_document,
            ask_user,
            shell::take_documents,
            inbox::inbox_request,
            documents::rename_document,
            documents::reveal_document,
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
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.emit("desktop-action", "close");
            }
        })
        .build(tauri::generate_context!())
        .expect("Probenmaker konnte nicht starten")
        .run(|app, event| {
            shell::on_event(app, &event);
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = event
            {
                api.prevent_exit();
                let _ = app.emit("desktop-action", "close");
            }
        });
}
