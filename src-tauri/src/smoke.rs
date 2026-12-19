//! Only compiled for the debug smoke test. No test RPCs in the application.
use std::{
    process,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread,
    time::Duration,
};
use tauri::{webview::PageLoadEvent, Builder, Runtime};

pub fn install<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(60));
        eprintln!("Desktop-Test: Zeitüberschreitung beim Start der WebView");
        process::exit(1);
    });
    let polling = Arc::new(AtomicBool::new(false));
    builder.on_page_load(move |view, load| {
        if view.label() != "main" || !matches!(load.event(), PageLoadEvent::Finished) {
            return;
        }
        view.eval(include_str!("../../scripts/desktop-smoke.js"))
            .expect("Desktop-Test konnte nicht starten");
        if polling.swap(true, Ordering::SeqCst) {
            return;
        }
        let view = view.clone();
        thread::spawn(move || loop {
            thread::sleep(Duration::from_millis(200));
            view.eval_with_callback("window.desktopSmokeResult ?? null", |result| {
                match result.as_str() {
                    // WebView2 can lose the current JS context during the
                    // recovery reload. The watchdog still limits the wait.
                    "" | "null" => (),
                    "true" => {
                        println!("DESKTOP_SMOKE_OK");
                        process::exit(0);
                    }
                    _ => {
                        eprintln!("Desktop-Test fehlgeschlagen: {result}");
                        process::exit(1);
                    }
                }
            })
            .expect("WebView nicht erreichbar");
        });
    })
}
