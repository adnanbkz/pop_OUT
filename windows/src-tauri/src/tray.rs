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
    #[serde(default = "default_dismiss_nudge_label")]
    pub dismiss_nudge: String,
    #[serde(default = "default_break5_label")]
    pub break5: String,
    pub quit: String,
}

fn default_restore_label() -> String {
    "Restore blocked sites & IPs".into()
}

fn default_dismiss_nudge_label() -> String {
    "Dismiss the pet's nudge".into()
}

fn default_break5_label() -> String {
    "Take a 5-minute break".into()
}

/// What the session looks like to the tray menu.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct TrayState {
    pub has_session: bool,
    pub is_paused: bool,
    /// A nudge is waiting for an answer. The pet window never takes keyboard focus, so the
    /// tray (and the main window) give keyboard and screen-reader users a way to answer it.
    pub has_nudge: bool,
}

/// The menu, top to bottom: item id and whether it can be clicked (None = a separator).
pub fn menu_plan(state: TrayState) -> Vec<Option<(&'static str, bool)>> {
    let mut plan = vec![Some(("open", true))];
    if state.has_nudge {
        plan.push(Some(("dismiss-nudge", true)));
    }
    plan.push(Some(("break5", state.has_session && !state.is_paused)));
    plan.push(Some(("toggle-pause", state.has_session)));
    plan.push(Some(("toggle-pet", true)));
    plan.push(Some(("test-pop", true)));
    plan.push(None);
    plan.push(Some(("restore-shield", true)));
    plan.push(Some(("quit", true)));
    plan
}

impl Default for TrayLabels {
    fn default() -> Self {
        Self {
            open: "Open pop_OUT".into(),
            pause: "Pause session".into(),
            toggle_pet: "Show / Hide desktop pet".into(),
            test_pop: "Test floating pet".into(),
            restore_shield: default_restore_label(),
            dismiss_nudge: default_dismiss_nudge_label(),
            break5: default_break5_label(),
            quit: "Quit pop_OUT".into(),
        }
    }
}

pub fn build_tray_menu<R: Runtime>(
    app: &AppHandle<R>,
    labels: &TrayLabels,
    state: TrayState,
) -> tauri::Result<Menu<R>> {
    let mut menu = MenuBuilder::new(app);
    for entry in menu_plan(state) {
        let Some((id, enabled)) = entry else {
            menu = menu.separator();
            continue;
        };
        let label = match id {
            "open" => &labels.open,
            "dismiss-nudge" => &labels.dismiss_nudge,
            "break5" => &labels.break5,
            "toggle-pause" => &labels.pause,
            "toggle-pet" => &labels.toggle_pet,
            "test-pop" => &labels.test_pop,
            "restore-shield" => &labels.restore_shield,
            _ => &labels.quit,
        };
        let item = MenuItemBuilder::with_id(id, label)
            .enabled(enabled)
            .build(app)?;
        menu = menu.item(&item);
    }
    menu.build()
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

pub fn init_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let menu = build_tray_menu(app, &TrayLabels::default(), TrayState::default())?;
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("pop_OUT")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main_window(app),
            "toggle-pause" => {
                let _ = app.emit_to("main", "tray-command", "toggle-pause");
            }
            "dismiss-nudge" => {
                let _ = app.emit_to("main", "tray-command", "dismiss-nudge");
            }
            "break5" => {
                let _ = app.emit_to("main", "tray-command", "break5");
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
            // Save the running session first (also clears the OS shield, as before).
            "quit" => crate::lifecycle::request_graceful_exit(app),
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
    state: TrayState,
) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(tooltip));
        if let Ok(menu) = build_tray_menu(app, labels, state) {
            let _ = tray.set_menu(Some(menu));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(state: TrayState) -> Vec<(&'static str, bool)> {
        menu_plan(state).into_iter().flatten().collect()
    }

    #[test]
    fn a_waiting_nudge_can_be_answered_from_the_tray() {
        let running = TrayState { has_session: true, is_paused: false, has_nudge: true };
        let items = ids(running);
        assert_eq!(items[1], ("dismiss-nudge", true));
        assert!(items.contains(&("break5", true)));
    }

    #[test]
    fn break_and_dismiss_only_when_they_make_sense() {
        let none = ids(TrayState::default());
        assert!(!none.iter().any(|(id, _)| *id == "dismiss-nudge"));
        assert!(none.contains(&("break5", false)), "no session: nothing to pause");
        assert!(none.contains(&("toggle-pause", false)));
        let paused = ids(TrayState { has_session: true, is_paused: true, has_nudge: false });
        assert!(paused.contains(&("break5", false)), "already on a break");
        assert!(paused.contains(&("toggle-pause", true)));
    }
}
