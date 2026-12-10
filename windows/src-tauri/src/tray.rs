// Windows System Tray integration (left-click restores window, localized right-click menu).
use serde::Deserialize;
use tauri::{
    menu::{Menu, MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime,
};

pub const TRAY_ID: &str = "main-tray";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayLabels {
    pub open: String,
    pub pause: String,
    pub toggle_pet: String,
    pub test_pop: String,
    #[serde(default = "default_restore_label")]
    pub restore_shield: String,
    pub quit: String,
}

fn default_restore_label() -> String {
    "Restore blocked sites & IPs".into()
}

impl Default for TrayLabels {
    fn default() -> Self {
        Self {
            open: "Open pop_OUT".into(),
            pause: "Pause session".into(),
            toggle_pet: "Show / Hide desktop pet".into(),
            test_pop: "Test floating pet".into(),
            restore_shield: default_restore_label(),
            quit: "Quit pop_OUT".into(),
        }
    }
}

pub fn build_tray_menu<R: Runtime>(
    app: &AppHandle<R>,
    labels: &TrayLabels,
    has_session: bool,
) -> tauri::Result<Menu<R>> {
    let open = MenuItemBuilder::with_id("open", &labels.open).build(app)?;
    let pause = MenuItemBuilder::with_id("toggle-pause", &labels.pause)
        .enabled(has_session)
        .build(app)?;
    let toggle_pet = MenuItemBuilder::with_id("toggle-pet", &labels.toggle_pet).build(app)?;
    let test_pop = MenuItemBuilder::with_id("test-pop", &labels.test_pop).build(app)?;
    let restore_shield =
        MenuItemBuilder::with_id("restore-shield", &labels.restore_shield).build(app)?;
    let quit = MenuItemBuilder::with_id("quit", &labels.quit).build(app)?;

    MenuBuilder::new(app)
        .item(&open)
        .item(&pause)
        .item(&toggle_pet)
        .item(&test_pop)
        .separator()
        .item(&restore_shield)
        .item(&quit)
        .build()
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn init_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let menu = build_tray_menu(app, &TrayLabels::default(), false)?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("pop_OUT")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main_window(app),
            "toggle-pause" => {
                let _ = app.emit_to("main", "tray-command", "toggle-pause");
            }
            "toggle-pet" => {
                let _ = app.emit_to("main", "tray-command", "toggle-pet");
            }
            "test-pop" => {
                let _ = app.emit_to("main", "tray-command", "test-pop");
            }
            "restore-shield" => {
                let _ = app.emit_to("main", "tray-command", "restore-shield");
            }
            "quit" => {
                if let Ok(dir) = app.path().app_data_dir() {
                    let _ = crate::platform::shield::clear_os_shield(&dir);
                }
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn update_tray_state<R: Runtime>(
    app: &AppHandle<R>,
    tooltip: &str,
    labels: &TrayLabels,
    has_session: bool,
) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(tooltip));
        if let Ok(menu) = build_tray_menu(app, labels, has_session) {
            let _ = tray.set_menu(Some(menu));
        }
    }
    Ok(())
}
