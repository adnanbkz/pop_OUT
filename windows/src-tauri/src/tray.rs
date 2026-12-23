// The icon next to the clock (left-click restores window, localized right-click menu). Linux panels
// only open the menu, so everything is there too. Not every system has one: see platform::info().
use crate::platform;
use serde::Deserialize;
use tauri::{
    menu::{Menu, MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Runtime,
};

pub const TRAY_ID: &str = "main-tray";

/// The pet's face at each size the tray uses. The system blurs any other size to fit.
const ICONS: [(i32, &[u8]); 5] = [
    (16, include_bytes!("../../../design/icon/tray-16.png")),
    (20, include_bytes!("../../../design/icon/tray-20.png")),
    (24, include_bytes!("../../../design/icon/tray-24.png")),
    (32, include_bytes!("../../../design/icon/tray-32.png")),
    (48, include_bytes!("../../../design/icon/tray-48.png")),
];

/// The smallest picture that covers `side` pixels.
fn icon_for(side: i32) -> &'static [u8] {
    let fits = ICONS.iter().find(|(s, _)| *s >= side);
    fits.unwrap_or(&ICONS[ICONS.len() - 1]).1
}

/// Recent tasks the tray offers to start again (one click each), newest first.
pub const MAX_RECENT: usize = 3;
const RECENT_IDS: [&str; MAX_RECENT] = ["start:0", "start:1", "start:2"];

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
    /// "Start “Report” · 25 min" for each recent task, newest first (shown with no session running).
    #[serde(default)]
    pub recent: Vec<String>,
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
    /// How many recent tasks there are to start again (only offered with no session running).
    pub recent: usize,
}

/// The menu, top to bottom: item id and whether it can be clicked (None = a separator). `floats`: the
/// pet can stand on the desktop here, so it can also be hidden.
pub fn menu_plan(state: TrayState, floats: bool) -> Vec<Option<(&'static str, bool)>> {
    let mut plan = vec![Some(("open", true))];
    if !state.has_session && state.recent > 0 {
        for id in RECENT_IDS.iter().take(state.recent) {
            plan.push(Some((id, true)));
        }
        plan.push(None);
    }
    if state.has_nudge {
        plan.push(Some(("dismiss-nudge", true)));
    }
    plan.push(Some(("break5", state.has_session && !state.is_paused)));
    plan.push(Some(("toggle-pause", state.has_session)));
    if floats {
        plan.push(Some(("toggle-pet", true)));
        plan.push(Some(("test-pop", true)));
    }
    plan.push(None);
    if platform::shield::IS_HERE {
        plan.push(Some(("restore-shield", true)));
    }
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
            recent: Vec::new(),
        }
    }
}

pub fn build_tray_menu<R: Runtime>(
    app: &AppHandle<R>,
    labels: &TrayLabels,
    state: TrayState,
) -> tauri::Result<Menu<R>> {
    let mut menu = MenuBuilder::new(app);
    for entry in menu_plan(state, platform::info().floating_pet) {
        let Some((id, enabled)) = entry else {
            menu = menu.separator();
            continue;
        };
        let recent = id
            .strip_prefix("start:")
            .and_then(|n| n.parse::<usize>().ok())
            .and_then(|n| labels.recent.get(n));
        let label = recent.unwrap_or(match id {
            "open" => &labels.open,
            "dismiss-nudge" => &labels.dismiss_nudge,
            "break5" => &labels.break5,
            "toggle-pause" => &labels.pause,
            "toggle-pet" => &labels.toggle_pet,
            "test-pop" => &labels.test_pop,
            "restore-shield" => &labels.restore_shield,
            _ => &labels.quit,
        });
        let item = MenuItemBuilder::with_id(id, label)
            .enabled(enabled)
            .build(app)?;
        menu = menu.item(&item);
    }
    menu.build()
}

pub fn show_main_window<R: Runtime>(app: &AppHandle<R>) {
    // On a Mac, Cmd+H hides the whole app, and then no window of it can be shown on its own.
    #[cfg(target_os = "macos")]
    let _ = app.show();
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
            // "start:0".. — start a recent task again; the main window knows which one.
            id if id.starts_with("start:") => {
                let _ = app.emit_to("main", "tray-command", id);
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

    if let Ok(icon) = tauri::image::Image::from_bytes(icon_for(platform::tray_icon_side())) {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

/// The panel that shows the icon came or went while pop_OUT runs (Linux).
pub fn follow_panel<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let shown = app.tray_by_id(TRAY_ID).is_some();
    if platform::info().tray == shown {
        return Ok(());
    }
    if !shown {
        return init_tray(app);
    }
    app.remove_tray_by_id(TRAY_ID);
    // If the window was hidden there, nothing else could bring it back. One that is open or minimized
    // is left alone, and none asks for the keyboard: it was the panel that went, not the user who came.
    if let Some(win) = app.get_webview_window("main") {
        if !win.is_visible().unwrap_or(false) {
            let _ = win.show();
        }
    }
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
        menu_plan(state, true).into_iter().flatten().collect()
    }

    #[test]
    fn a_waiting_nudge_can_be_answered_from_the_tray() {
        let running = TrayState { has_session: true, is_paused: false, has_nudge: true, recent: 0 };
        let items = ids(running);
        assert_eq!(items[1], ("dismiss-nudge", true));
        assert!(items.contains(&("break5", true)));
    }

    #[test]
    fn recent_tasks_start_from_the_tray_only_when_nothing_runs() {
        let idle = TrayState { recent: 5, ..TrayState::default() };
        let items = ids(idle);
        assert_eq!(
            &items[1..4],
            &[("start:0", true), ("start:1", true), ("start:2", true)],
            "newest first, at most three"
        );
        assert_eq!(menu_plan(idle, true)[4], None, "a separator after them");
        let one = ids(TrayState { recent: 1, ..TrayState::default() });
        assert!(one.contains(&("start:0", true)) && !one.iter().any(|(id, _)| *id == "start:1"));
        let running = TrayState { has_session: true, recent: 3, ..TrayState::default() };
        assert!(!ids(running).iter().any(|(id, _)| id.starts_with("start:")));
    }

    #[test]
    fn the_menu_only_offers_what_the_system_can_do() {
        let has = |floats, id| menu_plan(TrayState::default(), floats).into_iter().flatten().any(|(i, _)| i == id);
        assert!(has(true, "toggle-pet") && has(true, "test-pop"));
        assert!(!has(false, "toggle-pet") && !has(false, "test-pop"));
        assert_eq!(has(true, "restore-shield"), cfg!(windows));
        assert!(has(false, "open") && has(false, "quit"));
    }

    #[test]
    fn break_and_dismiss_only_when_they_make_sense() {
        let none = ids(TrayState::default());
        assert!(!none.iter().any(|(id, _)| *id == "dismiss-nudge"));
        assert!(none.contains(&("break5", false)), "no session: nothing to pause");
        assert!(none.contains(&("toggle-pause", false)));
        let paused = ids(TrayState { has_session: true, is_paused: true, has_nudge: false, recent: 0 });
        assert!(paused.contains(&("break5", false)), "already on a break");
        assert!(paused.contains(&("toggle-pause", true)));
    }
}
