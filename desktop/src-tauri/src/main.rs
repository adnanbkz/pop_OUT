mod apps;
#[cfg(target_os = "linux")]
mod bus;
mod focus;
mod store;

/// Shows a desktop notification, or updates the one with ID `replaces` (0 for a new one).
#[tauri::command]
async fn notify(title: String, body: String, replaces: u32) -> Result<u32, String> {
    #[cfg(target_os = "linux")]
    {
        tauri::async_runtime::spawn_blocking(move || bus::notify(&title, &body, replaces))
            .await
            .map_err(|error| error.to_string())?
            .map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (title, body, replaces);
        Err("Desktop notifications are unavailable".into())
    }
}

#[tauri::command]
async fn close_notification(id: u32) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        tauri::async_runtime::spawn_blocking(move || bus::close(id))
            .await
            .map_err(|error| error.to_string())?
            .map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = id;
        Err("Desktop notifications are unavailable".into())
    }
}

fn main() {
    // A second launch only brings the running pop_OUT to the front.
    #[cfg(target_os = "linux")]
    let instance = match bus::claim() {
        bus::Instance::AlreadyRunning => return,
        bus::Instance::First(conn) => Some(conn),
        bus::Instance::NoBus => None,
    };

    let context = tauri::generate_context!();
    // Before the web view starts, so WebKit doesn't have the old storage open.
    #[cfg(target_os = "linux")]
    {
        let identifier = &context.config().identifier;
        if let Some(dir) = store::data_folder(|name| std::env::var(name).ok(), identifier) {
            let _ = store::remove_old_web_storage(&dir);
        }
    }

    tauri::Builder::default()
        .manage(focus::FocusState::default())
        .manage(apps::Catalog::default())
        .manage(store::Store::default())
        .setup(move |app| {
            #[cfg(target_os = "linux")]
            {
                if let Some(conn) = instance {
                    bus::serve(conn, app.handle().clone());
                }
                bus::watch_screen_lock(app.handle().clone());
            }
            focus::start(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            focus::focus_snapshot,
            focus::set_away_minutes,
            apps::app_info,
            store::load_state,
            store::save_state,
            notify,
            close_notification
        ])
        .run(context)
        .expect("could not launch pop_OUT");
}
