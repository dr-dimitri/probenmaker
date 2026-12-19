#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(all(debug_assertions, feature = "smoke"))]
mod smoke;

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(all(debug_assertions, feature = "smoke"))]
    let builder = smoke::install(builder);
    builder
        .run(tauri::generate_context!())
        .expect("Probenmaker konnte nicht starten");
}
