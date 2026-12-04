// Окно программы: сайт из config.json, чужие ссылки открываются в браузере, второй запуск поднимает первое окно.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Deserialize;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AppConfig {
    url: String,
    title: String,
    width: f64,
    height: f64,
    resizable: bool,
    maximized: bool,
    hosts: Vec<String>,
    external_in_browser: bool,
    user_agent: Option<String>,
    lang: String,
    color: String,
}

fn is_own(url: &Url, hosts: &[String]) -> bool {
    let host = match url.host_str() {
        Some(h) => h.to_lowercase(),
        None => return false,
    };
    hosts.iter().any(|h| {
        let h = h.trim().to_lowercase();
        let h = h.strip_prefix("www.").unwrap_or(&h).to_string();
        !h.is_empty() && (host == h || host.ends_with(&format!(".{h}")))
    })
}

fn main() {
    let cfg: AppConfig = serde_json::from_str(include_str!("../app.json")).expect("app.json");

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            let handle = app.handle().clone();
            let hosts = cfg.hosts.clone();
            let external = cfg.external_in_browser;
            // Стартовая страница проверяет связь и показывает экран «нет интернета» вместо ошибки браузера.
            let start = format!(
                "index.html?url={}&lang={}&color={}",
                encode(&cfg.url),
                encode(&cfg.lang),
                encode(cfg.color.trim_start_matches('#'))
            );
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App(start.into()))
                .title(&cfg.title)
                .inner_size(cfg.width, cfg.height)
                .min_inner_size(360.0, 480.0)
                .resizable(cfg.resizable)
                .maximized(cfg.maximized)
                .center()
                .on_navigation(move |url| {
                    match url.scheme() {
                        "http" | "https" => {
                            if !external || is_own(url, &hosts) {
                                return true;
                            }
                        }
                        "tauri" | "about" | "data" | "blob" => return true,
                        _ => {}
                    }
                    if url.host_str() == Some("tauri.localhost") {
                        return true;
                    }
                    let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    false
                });
            if let Some(ua) = &cfg.user_agent {
                builder = builder.user_agent(ua);
            }
            builder.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("не удалось запустить программу");
}

fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}
