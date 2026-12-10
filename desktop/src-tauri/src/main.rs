mod focus;

#[tauri::command]
async fn show_nudge(spanish: bool) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        let text = if spanish {
            "¿Volvemos a la tarea que elegiste?"
        } else {
            "Ready to get back to your task?"
        };
        let status = tauri::async_runtime::spawn_blocking(move || {
            std::process::Command::new("notify-send")
                .args([
                    "--app-name=pop_OUT",
                    "--icon=pop-out-desktop",
                    "--",
                    "Pip · pop_OUT",
                    text,
                ])
                .status()
        })
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
        if status.success() {
            return Ok(());
        }
    }
    #[cfg(not(target_os = "linux"))]
    let _ = spanish;
    Err("Desktop notifications are unavailable".into())
}

fn main() {
    tauri::Builder::default()
        .manage(focus::FocusState::default())
        .setup(|app| {
            focus::start(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![focus::focus_snapshot, show_nudge])
        .run(tauri::generate_context!())
        .expect("could not launch pop_OUT");
}
