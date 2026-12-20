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

/// True for folders too broad to be a workspace: a filesystem/drive root, the
/// user's home folder, or any folder that contains it (e.g. /home, C:\\Users).
/// Granting one of those would give Xcape access to everything under it.
fn too_broad(app: &tauri::AppHandle, path: &std::path::Path) -> bool {
  let p = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
  if p.parent().is_none() {
    return true; // "/" or "C:\\"
  }
  match app.path().home_dir() {
    Ok(home) => {
      let home = std::fs::canonicalize(&home).unwrap_or(home);
      home.starts_with(&p)
    }
    Err(_) => false,
  }
}

/// The ONLY way the app gains access to a folder outside its own data dir:
/// the user picks it in the native dialog, it is checked here, and only then
/// added (recursively) to the fs scope. persisted-scope remembers the grant.
/// The webview cannot grant itself access to anything (no dialog/scope
/// permission is exposed to it). Returns None if the user cancelled.
#[tauri::command]
async fn pick_workspace_folder(app: tauri::AppHandle, title: String) -> Result<Option<String>, String> {
  use tauri_plugin_dialog::DialogExt;
  use tauri_plugin_fs::FsExt;
  // blocking_* is fine here: async commands run off the main thread.
  let Some(picked) = app.dialog().file().set_title(title).blocking_pick_folder() else {
    return Ok(None);
  };
  let path = picked.into_path().map_err(|e| e.to_string())?;
  if too_broad(&app, &path) {
    return Err(format!(
      "“{}” is too broad to be a workspace — Xcape would get access to everything inside it. Pick or create a folder inside it instead.",
      path.display()
    ));
  }
  app.fs_scope().allow_directory(&path, true).map_err(|e| e.to_string())?;
  Ok(Some(path.to_string_lossy().into_owned()))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // Local filesystem access for notes. The static scope (capabilities/default.json)
    // only covers the original $APPLOCALDATA/xcape-vault; every other workspace
    // folder is added at runtime, and ONLY when the user picks it in the native
    // folder dialog. No plugin here has network capability.
    .plugin(tauri_plugin_fs::init())
    // Native "Open folder" dialog, used only from Rust (pick_workspace_folder),
    // which checks the folder before granting access to it.
    .plugin(tauri_plugin_dialog::init())
    // Remembers those user-granted folders across restarts, so recent
    // workspaces reopen without asking again. Must come after the fs plugin.
    .plugin(tauri_plugin_persisted_scope::init())
    // Voice capture (🎤): the microphone is allowed when the app asks for it,
    // which only happens after the user clicks 🎤. Camera, screen, location and
    // everything else keep the webview's default (denied).
    .on_permission_request(|_, kind| match kind {
      tauri::webview::PermissionKind::Microphone => tauri::webview::PermissionResponse::Allow,
      _ => tauri::webview::PermissionResponse::Default,
    })
    .setup(|app| {
      // Linux WebKitGTK ships with getUserMedia switched off; turn on media
      // capture so the permission request above can happen at all.
      #[cfg(target_os = "linux")]
      if let Some(main) = app.get_webview_window("main") {
        let _ = main.with_webview(|wv| {
          use webkit2gtk::{SettingsExt, WebViewExt};
          if let Some(settings) = wv.inner().settings() {
            settings.set_enable_media_stream(true);
          }
        });
      }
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
    .invoke_handler(tauri::generate_handler![close_splashscreen, pick_workspace_folder])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
