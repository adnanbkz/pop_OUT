//! Wayland. By itself it tells an app nothing of the others, on purpose. Two extensions do: the list
//! of windows (Sway, Hyprland, labwc, Wayfire, river, niri and others made like wlroots) and the time
//! without keys or mouse (those, and KDE). GNOME has neither: see `session_bus.rs`.
use crate::hub::{lock, Hub, Screen};
use crate::keys::{middle, Area};
use crate::names::{rule_name, OWN_NAME};
use crate::state::{open_list, ScreenCan};
use crate::toplevels::{States, Toplevels};
use crate::work::Windows;
use crate::{Event, Front, OpenApp, Sees, Shortcut};
use ext_idle_notification_v1::ExtIdleNotificationV1;
use ext_idle_notifier_v1::ExtIdleNotifierV1;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use wayland_client::globals::{registry_queue_init, GlobalListContents};
use wayland_client::protocol::{wl_output, wl_registry, wl_seat};
use wayland_client::{
    delegate_noop, event_created_child, Connection, Dispatch, Proxy, QueueHandle,
};
use wayland_protocols::ext::idle_notify::v1::client::{
    ext_idle_notification_v1, ext_idle_notifier_v1,
};
use wayland_protocols::xdg::xdg_output::zv1::client::{zxdg_output_manager_v1, zxdg_output_v1};
use wayland_protocols_wlr::foreign_toplevel::v1::client::{
    zwlr_foreign_toplevel_handle_v1, zwlr_foreign_toplevel_manager_v1,
};
use wl_output::WlOutput;
use wl_registry::WlRegistry;
use wl_seat::WlSeat;
use zwlr_foreign_toplevel_handle_v1::ZwlrForeignToplevelHandleV1;
use zwlr_foreign_toplevel_manager_v1::ZwlrForeignToplevelManagerV1;
use zxdg_output_manager_v1::ZxdgOutputManagerV1;
use zxdg_output_v1::ZxdgOutputV1;

/// The desktop only tells when nobody has touched anything for this long; before, time away is 0. The
/// shortest wait the settings allow is a minute, so nothing is missed.
const AWAY_AFTER: Duration = Duration::from_secs(30);

/// What is known, for any thread that asks. The thread that listens writes it.
#[derive(Default)]
struct Known {
    toplevels: Toplevels,
    handles: HashMap<u64, ZwlrForeignToplevelHandleV1>,
    /// Where each screen is, in the coordinates of the desktop.
    screens: HashMap<u32, Area>,
    /// When the desktop said that nobody was there.
    away: Option<Instant>,
    /// Somebody wants to know when they are back.
    wants_return: bool,
    /// The desktop does not tell about windows any more.
    stopped: bool,
}

struct Wayland {
    hub: &'static Hub,
    conn: Connection,
    seat: Option<WlSeat>,
    known: Arc<Mutex<Known>>,
    can: ScreenCan,
}

/// Returns when the desktop closes the connection, or at once if it tells nothing.
pub fn listen(hub: &'static Hub) {
    let _ = try_to_listen(hub);
}

fn try_to_listen(hub: &'static Hub) -> Result<(), Box<dyn std::error::Error>> {
    let conn = Connection::connect_to_env()?;
    let (globals, mut queue) = registry_queue_init::<Ears>(&conn)?;
    let ask = queue.handle();
    let known = Arc::new(Mutex::new(Known::default()));
    let mut ears = Ears {
        known: known.clone(),
        places: globals.bind(&ask, 1..=3, ()).ok(),
        changed: false,
        finished: false,
        returned: false,
    };
    // The screens first: windows are said to be on one of the ones asked for.
    let screens = globals.contents().clone_list();
    for screen in screens
        .iter()
        .filter(|g| g.interface == WlOutput::interface().name)
    {
        ears.add_screen(globals.registry(), screen.name, screen.version, &ask);
    }
    let seat: Option<WlSeat> = globals.bind(&ask, 1..=1, ()).ok();
    let windows: Option<ZwlrForeignToplevelManagerV1> = globals.bind(&ask, 1..=3, ()).ok();
    let idle: Option<ExtIdleNotifierV1> = globals.bind(&ask, 1..=2, ()).ok();
    let watched = seat.as_ref().zip(idle.as_ref()).map(|(seat, idle)| {
        let after = AWAY_AFTER.as_millis() as u32;
        // A film keeps the screen on, and in the first version that counts as somebody there. The
        // clock is about hands on the computer, as on the other systems.
        if idle.version() >= 2 {
            idle.get_input_idle_notification(after, seat, &ask, ())
        } else {
            idle.get_idle_notification(after, seat, &ask, ())
        }
    });
    let mut can = ScreenCan {
        sees: if windows.is_some() {
            Sees::Titles
        } else {
            Sees::Nothing
        },
        idle: watched.is_some(),
        minimize: windows.is_some() && hub.desktop.minimizes(),
        ..ScreenCan::default()
    };
    if can == ScreenCan::default() {
        return Ok(());
    }
    // Twice: the first brings the windows, the second what each of them is.
    queue.roundtrip(&mut ears)?;
    queue.roundtrip(&mut ears)?;
    let screen = Wayland {
        hub,
        conn: conn.clone(),
        seat,
        known,
        can,
    };
    let _ = hub.screen.set(Box::new(screen));
    hub.set_screen(can);
    hub.tell_front();
    loop {
        if ears.finished && can.sees != Sees::Nothing {
            // The desktop stopped telling, and says so. Time away can go on.
            can = ScreenCan {
                idle: can.idle,
                ..ScreenCan::default()
            };
            let mut known = lock(&ears.known);
            known.toplevels.clear();
            known.handles.clear();
            known.stopped = true;
            drop(known);
            hub.set_screen(can);
            hub.tell_front();
        }
        queue.blocking_dispatch(&mut ears)?;
        if std::mem::take(&mut ears.changed) {
            hub.tell_front();
        }
        if std::mem::take(&mut ears.returned) {
            hub.tell(Event::Returned);
        }
    }
}

// ---------- what the desktop says ----------

struct Ears {
    known: Arc<Mutex<Known>>,
    /// Who knows where the screens are.
    places: Option<ZxdgOutputManagerV1>,
    changed: bool,
    finished: bool,
    returned: bool,
}

impl Ears {
    fn add_screen(&self, registry: &WlRegistry, name: u32, version: u32, ask: &QueueHandle<Ears>) {
        let screen: WlOutput = registry.bind(name, version.min(4), ask, name);
        if let Some(places) = &self.places {
            places.get_xdg_output(&screen, ask, name);
        }
    }
}

impl Dispatch<WlRegistry, GlobalListContents> for Ears {
    fn event(
        ears: &mut Self,
        registry: &WlRegistry,
        event: wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        ask: &QueueHandle<Self>,
    ) {
        match event {
            wl_registry::Event::Global {
                name,
                interface,
                version,
            } if interface == WlOutput::interface().name => {
                ears.add_screen(registry, name, version, ask);
            }
            wl_registry::Event::GlobalRemove { name } => {
                lock(&ears.known).screens.remove(&name);
            }
            _ => {}
        }
    }
}

impl Dispatch<ZxdgOutputV1, u32> for Ears {
    fn event(
        ears: &mut Self,
        _: &ZxdgOutputV1,
        event: zxdg_output_v1::Event,
        screen: &u32,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        let mut known = lock(&ears.known);
        let area = known.screens.entry(*screen).or_default();
        match event {
            zxdg_output_v1::Event::LogicalPosition { x, y } => (area.0, area.1) = (x, y),
            zxdg_output_v1::Event::LogicalSize { width, height } => {
                (area.2, area.3) = (width, height)
            }
            _ => {}
        }
    }
}

/// Windows are told apart by a number of ours: the ones of the protocol are used again.
static NEXT: AtomicU64 = AtomicU64::new(1);

impl Dispatch<ZwlrForeignToplevelManagerV1, ()> for Ears {
    fn event(
        ears: &mut Self,
        _: &ZwlrForeignToplevelManagerV1,
        event: zwlr_foreign_toplevel_manager_v1::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            zwlr_foreign_toplevel_manager_v1::Event::Toplevel { toplevel } => {
                if let Some(id) = toplevel.data::<u64>().copied() {
                    let mut known = lock(&ears.known);
                    known.toplevels.added(id);
                    known.handles.insert(id, toplevel);
                }
            }
            zwlr_foreign_toplevel_manager_v1::Event::Finished => ears.finished = true,
            _ => {}
        }
    }

    event_created_child!(Ears, ZwlrForeignToplevelManagerV1, [
        zwlr_foreign_toplevel_manager_v1::EVT_TOPLEVEL_OPCODE =>
            (ZwlrForeignToplevelHandleV1, NEXT.fetch_add(1, Ordering::Relaxed))
    ]);
}

impl Dispatch<ZwlrForeignToplevelHandleV1, u64> for Ears {
    fn event(
        ears: &mut Self,
        handle: &ZwlrForeignToplevelHandleV1,
        event: zwlr_foreign_toplevel_handle_v1::Event,
        id: &u64,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        use zwlr_foreign_toplevel_handle_v1::Event as Said;
        let mut known = lock(&ears.known);
        let windows = &mut known.toplevels;
        match event {
            Said::AppId { app_id } => windows.app_id(*id, app_id),
            Said::Title { title } => windows.title(*id, title),
            Said::State { state } => windows.states(*id, States::from_bytes(&state)),
            Said::OutputEnter { output } => {
                if let Some(screen) = output.data::<u32>() {
                    windows.entered(*id, *screen);
                }
            }
            Said::OutputLeave { output } => {
                if let Some(screen) = output.data::<u32>() {
                    windows.left(*id, *screen);
                }
            }
            Said::Done => {
                windows.done(*id);
                ears.changed = true;
            }
            Said::Closed => {
                windows.closed(*id);
                known.handles.remove(id);
                handle.destroy();
                ears.changed = true;
            }
            _ => {}
        }
    }
}

impl Dispatch<ExtIdleNotificationV1, ()> for Ears {
    fn event(
        ears: &mut Self,
        _: &ExtIdleNotificationV1,
        event: ext_idle_notification_v1::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        let mut known = lock(&ears.known);
        match event {
            ext_idle_notification_v1::Event::Idled => known.away = Some(Instant::now()),
            ext_idle_notification_v1::Event::Resumed => {
                known.away = None;
                ears.returned |= std::mem::take(&mut known.wants_return);
            }
            _ => {}
        }
    }
}

// These say nothing pop_OUT needs. No key and no position of the mouse is ever asked for.
delegate_noop!(Ears: ignore WlSeat);
delegate_noop!(Ears: ignore ExtIdleNotifierV1);
delegate_noop!(Ears: ignore ZxdgOutputManagerV1);

impl Dispatch<WlOutput, u32> for Ears {
    fn event(
        _: &mut Self,
        _: &WlOutput,
        _: wl_output::Event,
        _: &u32,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

// ---------- what we ask ----------

impl Wayland {
    fn with_window(&self, window: u64, ask: impl FnOnce(&ZwlrForeignToplevelHandleV1)) -> bool {
        let known = lock(&self.known);
        let Some(handle) = known.handles.get(&window) else {
            return false;
        };
        ask(handle);
        self.conn.flush().is_ok()
    }
}

impl Windows for Wayland {
    fn in_front(&self) -> Option<(u64, String)> {
        let known = lock(&self.known);
        let (id, window) = known.toplevels.front()?;
        Some((id, rule_name(&window.app_id)))
    }

    fn app_of(&self, window: u64) -> Option<String> {
        let known = lock(&self.known);
        Some(rule_name(&known.toplevels.get(window)?.app_id))
    }

    fn activate(&self, window: u64) -> bool {
        let Some(seat) = &self.seat else {
            return false;
        };
        self.with_window(window, |handle| {
            // One that is minimized would come to the front and stay hidden.
            handle.unset_minimized();
            handle.activate(seat);
        })
    }

    fn minimize(&self, window: u64) -> bool {
        self.can.minimize && self.with_window(window, |handle| handle.set_minimized())
    }

    fn close(&self, window: u64) -> bool {
        self.with_window(window, |handle| handle.close())
    }

    fn wait_for_change(&self, at_most: Duration) {
        self.hub.wait_for_change(at_most);
    }
}

impl Screen for Wayland {
    fn front(&self) -> Front {
        let known = lock(&self.known);
        let sees = if known.stopped {
            Sees::Nothing
        } else {
            self.can.sees
        };
        let window = known.toplevels.front().map(|(_, window)| window);
        let app = window
            .map(|window| rule_name(&window.app_id))
            .unwrap_or_default();
        Front {
            sees,
            is_self: app == OWN_NAME,
            title: window
                .map(|window| window.title.clone())
                .unwrap_or_default(),
            app,
            locked: false,
            idle_seconds: away_seconds(&known),
        }
    }

    fn idle_seconds(&self) -> Option<u64> {
        self.can.idle.then(|| away_seconds(&lock(&self.known)))
    }

    fn open(&self) -> Vec<OpenApp> {
        let known = lock(&self.known);
        open_list(
            known
                .toplevels
                .all()
                .map(|(_, window)| (rule_name(&window.app_id), window.title.clone())),
        )
    }

    fn watch_return(&self, on: bool) {
        let is_here = {
            let mut known = lock(&self.known);
            let is_here = on && known.away.is_none();
            known.wants_return = on && !is_here;
            is_here
        };
        if is_here {
            self.hub.tell(Event::Returned);
        }
    }

    /// Wayland has no such thing for apps: only the desktop's own settings can give one.
    fn set_shortcuts(&self, wanted: &[Shortcut]) -> Vec<usize> {
        (0..wanted.len()).collect()
    }

    fn middle(&self) -> Option<(i32, i32)> {
        let known = lock(&self.known);
        let (_, window) = known.toplevels.front()?;
        let area = window
            .screens
            .iter()
            .rev()
            .find_map(|screen| known.screens.get(screen))?;
        (area.2 > 0 && area.3 > 0).then(|| middle(*area))
    }

    fn is_full_screen(&self) -> bool {
        let known = lock(&self.known);
        known
            .toplevels
            .front()
            .is_some_and(|(_, window)| window.states.full_screen)
    }
}

fn away_seconds(known: &Known) -> u64 {
    known
        .away
        .map_or(0, |since| (AWAY_AFTER + since.elapsed()).as_secs())
}
