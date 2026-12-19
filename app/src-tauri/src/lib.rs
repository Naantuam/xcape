use tauri::Manager;

/// Invoked from the React app once it has mounted (see src/App.tsx). It closes
/// the native splash window and reveals the main window (which starts hidden, so
/// the user never sees a half-painted app behind the splash).
///
/// This is the whole JS<->Rust bridge in miniature: `#[tauri::command]` exposes
/// this function to the frontend, which calls it by name via `invoke(...)`. The
/// `AppHandle` is injected by Tauri and lets us reach any window by its label.
#[tauri::command]
fn close_splashscreen(app: tauri::AppHandle) {
  if let Some(splash) = app.get_webview_window("splashscreen") {
    let _ = splash.close();
  }
  if let Some(main) = app.get_webview_window("main") {
    let _ = main.show();
    let _ = main.set_focus();
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // Local filesystem access for notes. The static scope (capabilities/default.json)
    // only covers the original $APPLOCALDATA/xcape-vault; every other workspace
    // folder is added at runtime, and ONLY when the user picks it in the native
    // folder dialog. No plugin here has network capability.
    .plugin(tauri_plugin_fs::init())
    // Native "Open folder" dialog. A folder the user picks is added to the fs
    // scope (recursive), so Xcape can read/write that workspace and nothing else.
    .plugin(tauri_plugin_dialog::init())
    // Remembers those user-granted folders across restarts, so recent
    // workspaces reopen without asking again. Must come after the fs plugin.
    .plugin(tauri_plugin_persisted_scope::init())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    // register the command so the frontend's invoke("close_splashscreen") resolves
    .invoke_handler(tauri::generate_handler![close_splashscreen])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
