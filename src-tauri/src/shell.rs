use crate::{database::Database, documents::Documents};
use std::{
    path::{Component, Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    menu::{Menu, MenuItem, SubmenuBuilder},
    App, AppHandle, Builder, Emitter, Manager, RunEvent, State, Wry,
};

fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, label: &str, shortcut: &str| {
        MenuItem::with_id(app, id, label, true, Some(shortcut))
    };
    let quit = item("close", "Probenmaker beenden", "CmdOrCtrl+Q")?;
    let file = SubmenuBuilder::new(app, "Datei")
        .item(&item("new", "Neue Probe", "CmdOrCtrl+N")?)
        .item(&item("open", "Öffnen …", "CmdOrCtrl+O")?)
        .text("recent", "Zuletzt geöffnet")
        .separator()
        .item(&item("save", "Speichern", "CmdOrCtrl+S")?)
        .item(&item("save-as", "Speichern unter …", "CmdOrCtrl+Shift+S")?)
        .separator()
        .item(&item("export", "PDF exportieren …", "CmdOrCtrl+E")?)
        .item(&item("print", "Drucken …", "CmdOrCtrl+P")?)
        .separator();
    #[cfg(target_os = "macos")]
    let file = file.close_window_with_text("Fenster schließen");
    #[cfg(not(target_os = "macos"))]
    let file = file.item(&quit);
    let edit = SubmenuBuilder::new(app, "Bearbeiten")
        .undo_with_text("Rückgängig")
        .redo_with_text("Wiederholen")
        .separator()
        .cut_with_text("Ausschneiden")
        .copy_with_text("Kopieren")
        .paste_with_text("Einfügen")
        .select_all_with_text("Alles auswählen")
        .build()?;
    let menu = Menu::new(app)?;
    #[cfg(target_os = "macos")]
    menu.append(
        &SubmenuBuilder::new(app, "Probenmaker")
            .about_with_text("Über Probenmaker", None)
            .separator()
            .services_with_text("Dienste")
            .separator()
            .hide_with_text("Probenmaker ausblenden")
            .hide_others_with_text("Andere ausblenden")
            .show_all_with_text("Alle einblenden")
            .separator()
            .item(&quit)
            .build()?,
    )?;
    menu.append(&file.build()?)?;
    menu.append(&edit)?;
    #[cfg(target_os = "macos")]
    menu.append(
        &SubmenuBuilder::with_id(app, tauri::menu::WINDOW_SUBMENU_ID, "Fenster")
            .minimize_with_text("Im Dock ablegen")
            .maximize_with_text("Zoomen")
            .fullscreen_with_text("Vollbild")
            .build()?,
    )?;
    Ok(menu)
}

// Finder may send Opened before React is listening. Keep paths on the native
// side until the editor is ready, including while a recovery dialog is open.
#[derive(Default)]
pub struct Pending(Mutex<Vec<PathBuf>>);

impl Pending {
    fn push(&self, paths: impl IntoIterator<Item = PathBuf>) -> bool {
        let mut pending = self.0.lock().unwrap();
        let before = pending.len();
        for path in paths {
            if path.is_absolute()
                && path
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("probenmaker"))
                && !path.components().any(|c| c == Component::ParentDir)
                && !pending.contains(&path)
            {
                pending.push(path);
            }
        }
        pending.len() != before
    }

    fn take(&self, documents: &Documents, db: &Database) -> Vec<String> {
        let paths = std::mem::take(&mut *self.0.lock().unwrap());
        paths
            .into_iter()
            .filter_map(|path| {
                let name = path.to_str()?.to_owned();
                documents.grant(path, db).ok()?;
                Some(name)
            })
            .collect()
    }
}

#[tauri::command]
pub fn take_documents(
    pending: State<'_, Pending>,
    documents: State<'_, Documents>,
    db: State<'_, Database>,
) -> Vec<String> {
    pending.take(&documents, &db)
}

pub(crate) fn queue(app: &AppHandle, paths: impl IntoIterator<Item = PathBuf>) {
    if app.state::<Pending>().push(paths) {
        let _ = app.emit_to("main", "desktop-action", "files");
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn arguments(cwd: &Path, args: impl IntoIterator<Item = PathBuf>) -> Vec<PathBuf> {
    // Both the first launch and the single-instance plugin include argv[0].
    args.into_iter()
        .skip(1)
        .filter(|p| !p.as_os_str().as_encoded_bytes().starts_with(b"-"))
        .map(|p| cwd.join(p))
        .collect()
}

pub fn install(builder: Builder<Wry>) -> Builder<Wry> {
    let builder = if cfg!(all(debug_assertions, feature = "smoke")) {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            queue(
                app,
                arguments(Path::new(&cwd), args.into_iter().map(PathBuf::from)),
            );
        }))
    };
    builder
        .manage(Pending::default())
        .menu(menu)
        .on_menu_event(|app, event| {
            let action = event.id().as_ref();
            if matches!(
                action,
                "new" | "open" | "recent" | "save" | "save-as" | "export" | "print" | "close"
            ) {
                let _ = app.emit_to("main", "desktop-action", action);
            }
        })
}

pub fn startup(app: &App) {
    let cwd = std::env::current_dir().unwrap_or_default();
    let paths = arguments(&cwd, std::env::args_os().map(PathBuf::from));
    if !paths.is_empty() {
        queue(app.handle(), paths);
    }
}

pub fn on_event(app: &AppHandle, event: &RunEvent) {
    #[cfg(target_os = "macos")]
    if let RunEvent::Opened { urls } = event {
        queue(app, urls.iter().filter_map(|url| url.to_file_path().ok()));
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, event);
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;
    #[test]
    fn both_launch_paths_resolve_relative_and_absolute_arguments() {
        let home = tempdir().unwrap();
        let cwd = home.path().join("Schule");
        let external = home.path().join("Rechnen mit Geld.probenmaker");
        let args = vec![
            PathBuf::from("editor"),
            PathBuf::from("--flag=Probe.probenmaker"),
            PathBuf::from("Äpfel.probenmaker"),
            external.clone(),
        ];
        assert_eq!(
            arguments(&cwd, args),
            [cwd.join("Äpfel.probenmaker"), external]
        );
    }

    #[test]
    fn only_deduplicated_probes_reach_the_editor_in_open_order() {
        let home = tempdir().unwrap();
        let root = home.path();
        let data = root.join("App");
        std::fs::create_dir(&data).unwrap();
        let db = Database::open(&data.join("test.sqlite3")).unwrap();
        let documents = Documents::new(root.join("Proben"), data.clone(), true);
        let pending = Pending::default();
        let first = root.join("Zahlen 10.PROBENMAKER");
        let next = root.join("Äpfel.probenmaker");
        for path in [&first, &next] {
            std::fs::write(path, "{}").unwrap();
        }
        assert!(!pending.push([
            root.join("Probe.probenmaker.json"),
            PathBuf::from("relativ.probenmaker"),
            root.join("../Probe.probenmaker")
        ]));
        assert!(pending.push([first.clone(), data.join("privat.probenmaker")]));
        assert!(!pending.push([first.clone()]));
        assert!(pending.push([next.clone()]));
        assert_eq!(
            pending.take(&documents, &db),
            [first.to_str().unwrap(), next.to_str().unwrap()]
        );
        assert!(pending.take(&documents, &db).is_empty());
        let persisted: Vec<PathBuf> =
            serde_json::from_str(&db.setting("granted_paths").unwrap().unwrap()).unwrap();
        assert_eq!(persisted.len(), 2);
        assert!(persisted.contains(&first) && persisted.contains(&next));
        assert!(pending.push([first]));
    }
}
