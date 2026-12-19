//! Only compiled for the debug smoke test. No test RPCs in the application.
use std::{process, thread, time::Duration};
use tauri::{webview::PageLoadEvent, Builder, Runtime};

pub fn install<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    thread::spawn(|| {
        thread::sleep(Duration::from_secs(60));
        eprintln!("Desktop-Test: Zeitüberschreitung beim Start der WebView");
        process::exit(1);
    });
    let offline = tauri::plugin::Builder::<R>::new("smoke")
        .js_init_script(
            "Object.defineProperty(navigator, 'onLine', {value: false, configurable: true})",
        )
        .build();
    builder.plugin(offline).on_page_load(move |view, load| {
        if view.label() != "main" || !matches!(load.event(), PageLoadEvent::Finished) {
            return;
        }
        view.eval(include_str!("../../scripts/desktop-smoke.js"))
            .expect("Desktop-Test konnte nicht starten");
        let view = view.clone();
        thread::spawn(move || loop {
            thread::sleep(Duration::from_millis(200));
            view.eval_with_callback("window.desktopSmokeResult ?? null", |result| {
                match result.as_str() {
                    "" | "null" => (),
                    "1" | "2" | "3" => {
                        println!("DESKTOP_SMOKE_OK_{result}");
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
