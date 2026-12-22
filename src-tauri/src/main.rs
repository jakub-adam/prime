// Prime for Windows: the window, the tray, startup, updates, and storage for the web app inside.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    collections::HashMap,
    fs,
    io::{ErrorKind, Write},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use keyring::v1::{Entry, Error as KeyError};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{DownloadEvent, PageLoadEvent},
    AppHandle, Manager, State, Theme, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_opener::OpenerExt as _;
use tauri_plugin_updater::{Update, UpdaterExt as _};
use tauri_plugin_window_state::{AppHandleExt as _, StateFlags};

type Res<T> = Result<T, String>;
fn text(e: impl ToString) -> String {
    e.to_string()
}

/* ---- storage: one file per key, except the GitHub token, which Windows Credential Manager keeps ---- */

const TOKEN: &str = "prime.gh";
/// Everything the web app keeps on this PC, read once at startup (KEYS in src/core/storage.ts).
const KEYS: [&str; 3] = ["prime.cache", "prime.details", "prime.live"];
// Only used here:
const STARTUP_SET: &str = "startup-set";
const START_HIDDEN: &str = "start-hidden";
const AFTER_UPDATE: &str = "after-update";

fn token() -> Res<Entry> {
    Entry::new("Prime", "GitHub").map_err(text)
}

fn path(app: &AppHandle, key: &str) -> Res<PathBuf> {
    let dir = app.path().app_local_data_dir().map_err(text)?.join("store");
    fs::create_dir_all(&dir).map_err(text)?;
    Ok(dir.join(key))
}

/// Only a missing file is "nothing saved"; anything else that goes wrong is an error.
fn read(app: &AppHandle, key: &str) -> Res<Option<String>> {
    match fs::read_to_string(path(app, key)?) {
        Ok(v) => Ok(Some(v)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(text(e)),
    }
}

fn has(app: &AppHandle, key: &str) -> bool {
    matches!(read(app, key), Ok(Some(_)))
}

/// Writes beside the old file and then swaps them, so a crash never leaves half a file.
fn write(app: &AppHandle, key: &str, value: Option<&str>) -> Res<()> {
    let to = path(app, key)?;
    let Some(value) = value else {
        return if to.exists() { fs::remove_file(to).map_err(text) } else { Ok(()) };
    };
    let new = path(app, &format!("{key}.new"))?;
    let mut f = fs::File::create(&new).map_err(text)?;
    f.write_all(value.as_bytes()).and_then(|_| f.sync_all()).map_err(text)?;
    drop(f);
    fs::rename(new, to).map_err(text)
}

#[tauri::command]
fn load(app: AppHandle) -> Res<HashMap<String, String>> {
    let mut all = HashMap::new();
    for key in KEYS {
        if let Some(v) = read(&app, key)? {
            all.insert(key.to_string(), v);
        }
    }
    match token()?.get_password() {
        Ok(v) => drop(all.insert(TOKEN.into(), v)),
        Err(KeyError::NoEntry) => {}
        Err(e) => return Err(text(e)),
    }
    Ok(all)
}

#[tauri::command]
fn save(app: AppHandle, key: String, value: Option<String>) -> Res<()> {
    if key == TOKEN {
        return match value {
            Some(v) => token()?.set_password(&v).map_err(text),
            None => match token()?.delete_credential() {
                Err(KeyError::NoEntry) => Ok(()),
                r => r.map_err(text),
            },
        };
    }
    if !KEYS.contains(&key.as_str()) {
        return Err(format!("Unknown key {key}"));
    }
    write(&app, &key, value.as_deref())
}

/* ---- window ---- */

fn window_flags() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        if w.is_minimized().unwrap_or(false) {
            let _ = w.unminimize();
        }
        let _ = w.set_focus();
    }
}

/// The title bar follows the theme picked in the app.
#[tauri::command]
fn set_theme(app: AppHandle, theme: String) -> Res<()> {
    let theme = match theme.as_str() {
        "dark" => Some(Theme::Dark),
        "light" => Some(Theme::Light),
        _ => None,
    };
    app.get_webview_window("main").map_or(Ok(()), |w| w.set_theme(theme).map_err(text))
}

fn open_window(app: &AppHandle, hidden: bool) -> tauri::Result<()> {
    let handle = app.clone();
    let shown = AtomicBool::new(hidden);
    WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title("Prime")
        .inner_size(1480.0, 900.0)
        .min_inner_size(420.0, 560.0)
        .center()
        .visible(false)
        .browser_accelerator_keys(false)
        // Shown once the page is there, so it never flashes white.
        .on_page_load(move |_, page| {
            if matches!(page.event(), PageLoadEvent::Finished) && !shown.swap(true, Ordering::Relaxed) {
                show(&handle);
            }
        })
        // Exports go to Downloads and are shown in Explorer, without the browser's download panel.
        .on_download(|w, event| {
            if let DownloadEvent::Finished { path: Some(path), success: true, .. } = event {
                let _ = w.app_handle().opener().reveal_item_in_dir(path);
            }
            true
        })
        .build()?;
    Ok(())
}

/* ---- startup ---- */

#[tauri::command]
fn startup(app: AppHandle) -> Res<(bool, bool)> {
    Ok((app.autolaunch().is_enabled().map_err(text)?, has(&app, START_HIDDEN)))
}

#[tauri::command]
fn set_startup(app: AppHandle, on: bool) -> Res<()> {
    let auto = app.autolaunch();
    if on { auto.enable() } else { auto.disable() }.map_err(text)
}

#[tauri::command]
fn set_start_hidden(app: AppHandle, on: bool) -> Res<()> {
    write(&app, START_HIDDEN, on.then_some("1"))
}

/* ---- updates: downloaded in the background, put in place when the window closes, on Quit, or when asked ---- */

#[derive(Default)]
struct Ready(Mutex<Option<(Update, Vec<u8>)>>);

/// Looks for a newer release and downloads it. Returns its version once it is ready to install.
#[tauri::command]
async fn check_update(app: AppHandle, ready: State<'_, Ready>) -> Res<Option<String>> {
    if let Some((update, _)) = &*ready.0.lock().unwrap() {
        return Ok(Some(update.version.clone()));
    }
    let Some(update) = app.updater().map_err(text)?.check().await.map_err(text)? else {
        return Ok(None);
    };
    let bytes = update.download(|_, _| {}, || {}).await.map_err(text)?;
    let version = update.version.clone();
    *ready.0.lock().unwrap() = Some((update, bytes));
    Ok(Some(version))
}

enum After {
    Show,
    Hide,
    Quit,
}

/// Does nothing without a downloaded update. With one, this process ends and the installer takes over.
/// The note for the next start names this version, so it only counts if the update really happened.
fn install(app: &AppHandle, after: After) {
    let Some((update, bytes)) = app.state::<Ready>().0.lock().unwrap().take() else {
        return;
    };
    let _ = app.save_window_state(window_flags());
    let restart = !matches!(after, After::Quit);
    if restart {
        let how = if matches!(after, After::Hide) { "hide" } else { "show" };
        let _ = write(app, AFTER_UPDATE, Some(&format!("{how} {}", app.package_info().version)));
    }
    // Only comes back if the installer could not start. The tray icon is gone by then, so start over.
    if update.restart_after_install(restart).install(bytes).is_err() && restart {
        app.restart();
    }
}

#[tauri::command]
fn install_update(app: AppHandle) {
    install(&app, After::Show);
}

fn main() {
    tauri::Builder::default()
        // First, so a second copy hands over to this one before anything else runs.
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|a| a == "--autostart") {
                show(app);
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().with_state_flags(window_flags()).build())
        .plugin(tauri_plugin_autostart::Builder::new().args(["--autostart"]).app_name("Prime").build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .manage(Ready::default())
        .invoke_handler(tauri::generate_handler![
            load, save, set_theme, startup, set_startup, set_start_hidden, check_update, install_update
        ])
        .setup(|app| {
            let app = app.handle();
            // On by default, but only once: turning it off in Settings has to last.
            if !has(app, STARTUP_SET) && app.autolaunch().enable().is_ok() {
                write(app, STARTUP_SET, Some("1"))?;
            }
            let note = read(app, AFTER_UPDATE).ok().flatten();
            let hidden = match note.as_deref().and_then(|n| n.split_once(' ')) {
                Some((how, from)) if from != app.package_info().version.to_string() => how == "hide",
                _ => std::env::args().any(|a| a == "--autostart") && has(app, START_HIDDEN),
            };
            write(app, AFTER_UPDATE, None)?;

            let open = MenuItem::with_id(app, "open", "Open Prime", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Prime")
                .menu(&Menu::with_items(app, &[&open, &quit])?)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show(app),
                    "quit" => {
                        install(app, After::Quit);
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show(tray.app_handle());
                    }
                })
                .build(app)?;
            open_window(app, hidden)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing keeps Prime in the tray.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
                let app = window.app_handle();
                let _ = app.save_window_state(window_flags());
                install(app, After::Hide);
            }
        })
        .run(tauri::generate_context!())
        .expect("Prime could not start");
}
