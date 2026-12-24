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
    fit_to_screen(&main);
    let _ = main.show();
    let _ = main.set_focus();
  }
}

/// The window's default size (tauri.conf.json) is for a roomy screen. On a
/// smaller one (e.g. 1280×720, or a laptop at 125% scaling) it would hang off
/// the edges, so open maximized instead; otherwise keep the size, centred.
fn fit_to_screen(win: &tauri::WebviewWindow) {
  let monitor = match win.current_monitor() {
    Ok(Some(m)) => m,
    _ => match win.primary_monitor() {
      Ok(Some(m)) => m,
      _ => return,
    },
  };
  let area = monitor.work_area(); // screen minus panels/taskbar, physical pixels
  let Ok(size) = win.outer_size() else { return };
  if size.width > area.size.width || size.height > area.size.height {
    let _ = win.maximize();
  } else {
    let _ = win.center();
  }
}

/// True for folders too broad to be a workspace without a warning: a
/// filesystem/drive root, the user's home folder, or any folder that contains it
/// (e.g. /home, C:\\Users). Granting one gives Xcape read/write/delete over
/// everything under it (~/.ssh, other apps' data), so the user must confirm in a
/// native dialog first (founder decision 2026-12-22: warn, don't refuse).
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
  use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind, MessageDialogResult};
  const PICK_ANOTHER: &str = "Pick another folder";
  const USE_ANYWAY: &str = "Use it anyway";
  // blocking_* is fine here: async commands run off the main thread.
  let path = loop {
    let Some(picked) = app.dialog().file().set_title(title.clone()).blocking_pick_folder() else {
      return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    if !too_broad(&app, &path) {
      break path;
    }
    // The confirmation happens here, natively: the webview can't skip or answer it.
    let choice = app
      .dialog()
      .message(format!(
        "“{}” is a very broad folder.\n\n\
         Xcape will be able to read and change every file in this folder, including private keys and other apps' data. \
         Looking for notes in it can also be slow.\n\n\
         Use a project folder instead?",
        path.display()
      ))
      .title("Use this whole folder?")
      .kind(MessageDialogKind::Warning)
      .buttons(MessageDialogButtons::YesNoCancelCustom(
        PICK_ANOTHER.into(),
        USE_ANYWAY.into(),
        "Cancel".into(),
      ))
      .blocking_show_with_result();
    // Only an explicit "Use it anyway" grants. Closing the dialog / Esc is Cancel.
    match choice {
      // Grant ONLY on the exact label: some backends report close/Esc as a plain
      // `No`, so a bare button kind never grants (worst case there: the user
      // can't choose "Use it anyway", which is the safe direction).
      MessageDialogResult::Custom(ref b) if b == USE_ANYWAY => break path,
      MessageDialogResult::Custom(ref b) if b == PICK_ANOTHER => continue,
      MessageDialogResult::Yes => continue,
      _ => return Ok(None),
    }
  };
  app.fs_scope().allow_directory(&path, true).map_err(|e| e.to_string())?;
  allow_xcape_dir(&app, &path)?;
  Ok(Some(path.to_string_lossy().into_owned()))
}

/// On Unix, Tauri's fs scope never matches dot-folders through a `dir/**`
/// grant, so a workspace's own `.xcape/` (keys, encrypted map, conversations)
/// must be allowed by name. Only ever `<workspace>/.xcape` — no other hidden
/// folder (.git, .ssh, …) becomes reachable.
fn allow_xcape_dir(app: &tauri::AppHandle, workspace: &std::path::Path) -> Result<(), String> {
  use tauri_plugin_fs::FsExt;
  app
    .fs_scope()
    .allow_directory(workspace.join(".xcape"), true)
    .map_err(|e| e.to_string())
}

// --- Screen capture (req #2 capture, 2026-12-22) ---
// Images are returned to the webview as JPEG bytes and never written to disk
// here: the webview reads the text locally and stores the image ENCRYPTED in
// the workspace. Nothing is sent anywhere.
//
// Permission lives HERE, not in the webview: the capture commands refuse unless
// the user said yes in a NATIVE dialog (which the webview can't click or fake),
// remembered by a marker file in the app config folder, outside every fs scope
// the webview has. Turning it off needs no dialog.

const SCREENSHOT_MARKER: &str = "screenshots-allowed";

fn screenshot_marker(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
  use tauri::Manager;
  Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join(SCREENSHOT_MARKER))
}

fn screenshots_on(app: &tauri::AppHandle) -> bool {
  screenshot_marker(app).map(|p| p.is_file()).unwrap_or(false)
}

fn require_screenshots(app: &tauri::AppHandle) -> Result<(), String> {
  if screenshots_on(app) {
    Ok(())
  } else {
    Err("Screenshots are turned off. Allow them when Capture asks, or in Privacy.".into())
  }
}

#[tauri::command]
fn screenshots_allowed(app: tauri::AppHandle) -> bool {
  screenshots_on(&app)
}

/// Ask in a native dialog; remember a yes. Returns whether screenshots are allowed.
#[tauri::command]
async fn allow_screenshots(app: tauri::AppHandle) -> Result<bool, String> {
  use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
  if screenshots_on(&app) {
    return Ok(true);
  }
  // blocking_* is fine here: async commands run off the main thread.
  let yes = app
    .dialog()
    .message(
      "Capture can take a screenshot of your whole screen (Xcape steps aside first) or of one app window you pick.\n\n\
       Images stay on this computer, encrypted in the workspace. Only text read from them can be sent to the AI, after your review.\n\n\
       You can turn this off any time in Privacy.",
    )
    .title("Allow Xcape to take screenshots?")
    .kind(MessageDialogKind::Info)
    .buttons(MessageDialogButtons::OkCancelCustom("Allow".into(), "Not now".into()))
    .blocking_show();
  if !yes {
    return Ok(false);
  }
  let marker = screenshot_marker(&app)?;
  if let Some(dir) = marker.parent() {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
  }
  std::fs::write(&marker, b"allowed by the user in a native dialog\n").map_err(|e| e.to_string())?;
  Ok(true)
}

#[tauri::command]
fn disallow_screenshots(app: tauri::AppHandle) -> Result<(), String> {
  let marker = screenshot_marker(&app)?;
  match std::fs::remove_file(&marker) {
    Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
    _ => Ok(()),
  }
}

#[derive(serde::Serialize)]
struct CaptureWindow {
  id: u32,
  title: String,
  app: String,
}

fn to_jpeg(img: xcap::image::RgbaImage) -> Result<Vec<u8>, String> {
  use image::ImageEncoder;
  let rgb = image::DynamicImage::ImageRgba8(img).to_rgb8();
  let mut out = Vec::new();
  image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 90)
    .write_image(rgb.as_raw(), rgb.width(), rgb.height(), image::ExtendedColorType::Rgb8)
    .map_err(|e| e.to_string())?;
  Ok(out)
}

/// Other apps' visible windows, for "capture a window". Xcape's own windows are left out.
#[tauri::command]
async fn list_capture_windows(app: tauri::AppHandle) -> Result<Vec<CaptureWindow>, String> {
  require_screenshots(&app)?;
  tauri::async_runtime::spawn_blocking(|| {
    let me = std::process::id();
    let mut out = Vec::new();
    for w in xcap::Window::all().map_err(|e| e.to_string())? {
      if w.pid().ok() == Some(me) || w.is_minimized().unwrap_or(false) {
        continue;
      }
      let title = w.title().unwrap_or_default();
      if title.trim().is_empty() || w.width().unwrap_or(0) < 80 || w.height().unwrap_or(0) < 80 {
        continue;
      }
      // Not "windows" a person means: the desktop background and system panels.
      let app = w.app_name().unwrap_or_default();
      let a = app.to_lowercase();
      if ["desktop", "panel", "plasmashell", "gnome-shell", "dock", "xfdesktop", "nautilus-desktop", "explorer", "program manager"]
        .iter()
        .any(|k| a.contains(k) || title.eq_ignore_ascii_case(k))
      {
        continue;
      }
      if let Ok(id) = w.id() {
        out.push(CaptureWindow { id, title, app });
      }
    }
    Ok(out)
  })
  .await
  .map_err(|e| e.to_string())?
}

/// Capture the screen Xcape is on. Xcape hides itself first so it isn't in the
/// picture, and always comes back, even if the capture fails.
#[tauri::command]
async fn capture_screen(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Result<tauri::ipc::Response, String> {
  require_screenshots(&app)?;
  let (x, y) = match (window.outer_position(), window.outer_size()) {
    (Ok(p), Ok(s)) => (p.x + s.width as i32 / 2, p.y + s.height as i32 / 2),
    _ => (0, 0),
  };
  let _ = window.hide();
  let shot = tauri::async_runtime::spawn_blocking(move || {
    std::thread::sleep(std::time::Duration::from_millis(450)); // let the window disappear
    let monitor = match xcap::Monitor::from_point(x, y) {
      Ok(m) => m,
      Err(_) => xcap::Monitor::all()
        .map_err(|e| e.to_string())?
        .into_iter()
        .next()
        .ok_or("No screen found.")?,
    };
    to_jpeg(monitor.capture_image().map_err(|e| e.to_string())?)
  })
  .await
  .map_err(|e| e.to_string());
  let _ = window.show();
  let _ = window.set_focus();
  Ok(tauri::ipc::Response::new(shot??))
}

/// Capture one window, picked from list_capture_windows.
#[tauri::command]
async fn capture_window(app: tauri::AppHandle, id: u32) -> Result<tauri::ipc::Response, String> {
  require_screenshots(&app)?;
  let bytes = tauri::async_runtime::spawn_blocking(move || {
    let w = xcap::Window::all()
      .map_err(|e| e.to_string())?
      .into_iter()
      .find(|w| w.id().ok() == Some(id))
      .ok_or("That window is no longer open.")?;
    to_jpeg(w.capture_image().map_err(|e| e.to_string())?)
  })
  .await
  .map_err(|e| e.to_string())??;
  Ok(tauri::ipc::Response::new(bytes))
}

/// Reopening a workspace picked earlier (its folder grant was remembered by
/// persisted-scope, but older grants lack `.xcape`). Only for a folder the user
/// ALREADY granted — this can't be used to reach anything new. (A broad folder
/// is only in the scope if the user confirmed "Use it anyway" when picking it.)
#[tauri::command]
fn allow_workspace_data(app: tauri::AppHandle, path: String) -> Result<(), String> {
  use tauri_plugin_fs::FsExt;
  let p = std::path::PathBuf::from(&path);
  if !app.fs_scope().is_allowed(&p) {
    return Err("This folder hasn't been opened in Xcape — use Open folder to pick it.".into());
  }
  allow_xcape_dir(&app, &p)
}

// --- Reminders (req #15, 2026-12-23) ---
// The webview decides WHEN (it holds the decrypted commitments); the OS shows the
// notification on this computer. Nothing is sent anywhere. So reminders keep
// coming while the window is closed, closing hides Xcape to the tray; Quit is
// in the tray menu. Single-instance: starting Xcape again brings the running
// window back (on desktops where the tray icon is hidden).

/// Show a system notification. Text is capped; the OS displays it locally.
#[tauri::command]
fn notify(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
  use tauri_plugin_notification::NotificationExt;
  let title: String = title.chars().take(120).collect();
  let body: String = body.chars().take(400).collect();
  app.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

struct TrayState(bool);

fn show_main(app: &tauri::AppHandle) {
  if let Some(main) = app.get_webview_window("main") {
    let _ = main.unminimize();
    let _ = main.show();
    let _ = main.set_focus();
  }
}

/// The first time the window is closed, explain where Xcape went.
fn tray_notice_once(app: &tauri::AppHandle) {
  use tauri_plugin_notification::NotificationExt;
  let Ok(dir) = app.path().app_config_dir() else { return };
  let marker = dir.join("tray-notice-shown");
  if marker.exists() {
    return;
  }
  let _ = std::fs::create_dir_all(&dir);
  let _ = std::fs::write(&marker, b"1\n");
  let _ = app
    .notification()
    .builder()
    .title("Xcape is still running")
    .body("It stays in the tray so your reminders can reach you. To quit, choose Quit Xcape from the tray icon.")
    .show();
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
  use tauri::menu::{Menu, MenuItem};
  use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
  let open = MenuItem::with_id(app, "open", "Open Xcape", true, None::<&str>)?;
  let quit = MenuItem::with_id(app, "quit", "Quit Xcape", true, None::<&str>)?;
  let menu = Menu::with_items(app, &[&open, &quit])?;
  let mut tray = TrayIconBuilder::with_id("xcape")
    .tooltip("Xcape: reminders stay on while it runs")
    .menu(&menu)
    .show_menu_on_left_click(false)
    .on_menu_event(|app, e| match e.id.as_ref() {
      "open" => show_main(app),
      "quit" => app.exit(0),
      _ => {}
    })
    .on_tray_icon_event(|tray, e| {
      if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
        show_main(tray.app_handle());
      }
    });
  if let Some(icon) = app.default_window_icon() {
    tray = tray.icon(icon.clone());
  }
  tray.build(app)?;
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // Must be first: a second launch just brings the running window back.
    .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
    // Reminders: system notifications, shown locally (only via the notify command).
    .plugin(tauri_plugin_notification::init())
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
      // Without a tray, closing must really quit (or Xcape would vanish).
      let has_tray = build_tray(app).is_ok();
      app.manage(TrayState(has_tray));
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    // Closing the main window hides it to the tray, so reminders keep coming.
    .on_window_event(|window, event| {
      if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        let app = window.app_handle();
        if window.label() == "main" && app.state::<TrayState>().0 {
          api.prevent_close();
          let _ = window.hide();
          tray_notice_once(app);
        }
      }
    })
    // register the command so the frontend's invoke("close_splashscreen") resolves
    .invoke_handler(tauri::generate_handler![
      close_splashscreen,
      pick_workspace_folder,
      allow_workspace_data,
      screenshots_allowed,
      allow_screenshots,
      disallow_screenshots,
      list_capture_windows,
      capture_screen,
      capture_window,
      notify
    ])
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
