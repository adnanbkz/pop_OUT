use super::publish;
use std::{collections::HashMap, error::Error};
use tauri::AppHandle;
use wayland_client::{
    backend::ObjectId,
    event_created_child,
    globals::{registry_queue_init, GlobalListContents},
    protocol::wl_registry::WlRegistry,
    Connection, Dispatch, Proxy, QueueHandle,
};
use wayland_protocols_wlr::foreign_toplevel::v1::client::{
    zwlr_foreign_toplevel_handle_v1::{self as handle, ZwlrForeignToplevelHandleV1},
    zwlr_foreign_toplevel_manager_v1::{self as manager, ZwlrForeignToplevelManagerV1},
};

#[derive(Default)]
struct Window {
    app_id: Option<String>,
    pending_app_id: Option<String>,
    pending_active: Option<bool>,
    activation_order: Option<u64>,
}

#[derive(Default)]
struct Monitor {
    windows: HashMap<ObjectId, Window>,
    order: u64,
    finished: bool,
}

impl Monitor {
    fn active_app(&self, own_app: &str) -> Option<String> {
        let window = self
            .windows
            .values()
            .filter_map(|window| window.activation_order.map(|order| (order, window)))
            .max_by_key(|(order, _)| *order)?
            .1;
        let id = window.app_id.as_deref()?.trim();
        if id.is_empty()
            || id.chars().any(char::is_control)
            || id == own_app
            || id == env!("CARGO_PKG_NAME")
        {
            None
        } else {
            Some(id.to_owned())
        }
    }
}

impl Dispatch<WlRegistry, GlobalListContents> for Monitor {
    fn event(
        _: &mut Self,
        _: &WlRegistry,
        _: wayland_client::protocol::wl_registry::Event,
        _: &GlobalListContents,
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
    }
}

impl Dispatch<ZwlrForeignToplevelManagerV1, ()> for Monitor {
    fn event(
        monitor: &mut Self,
        _: &ZwlrForeignToplevelManagerV1,
        event: manager::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        match event {
            manager::Event::Toplevel { toplevel } => {
                monitor.windows.entry(toplevel.id()).or_default();
            }
            manager::Event::Finished => monitor.finished = true,
            _ => {}
        }
    }

    event_created_child!(Monitor, ZwlrForeignToplevelManagerV1, [
        manager::EVT_TOPLEVEL_OPCODE => (ZwlrForeignToplevelHandleV1, ())
    ]);
}

impl Dispatch<ZwlrForeignToplevelHandleV1, ()> for Monitor {
    fn event(
        monitor: &mut Self,
        proxy: &ZwlrForeignToplevelHandleV1,
        event: handle::Event,
        _: &(),
        _: &Connection,
        _: &QueueHandle<Self>,
    ) {
        let Some(window) = monitor.windows.get_mut(&proxy.id()) else {
            return;
        };
        match event {
            handle::Event::AppId { app_id } => window.pending_app_id = Some(app_id),
            handle::Event::State { state } => {
                window.pending_active = Some(state.chunks_exact(4).any(|value| {
                    u32::from_ne_bytes(value.try_into().unwrap()) == handle::State::Activated as u32
                }));
            }
            handle::Event::Done => {
                if let Some(id) = window.pending_app_id.take() {
                    window.app_id = Some(id);
                }
                if let Some(active) = window.pending_active.take() {
                    match (active, window.activation_order) {
                        (true, None) => {
                            monitor.order += 1;
                            window.activation_order = Some(monitor.order);
                        }
                        (false, _) => window.activation_order = None,
                        _ => {}
                    }
                }
            }
            handle::Event::Closed => {
                monitor.windows.remove(&proxy.id());
                proxy.destroy();
            }
            _ => {}
        }
    }
}

pub fn watch(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    let own_app = std::env::current_exe()
        .ok()
        .and_then(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| env!("CARGO_PKG_NAME").to_owned());
    let conn = Connection::connect_to_env()?;
    let (globals, mut queue) = registry_queue_init::<Monitor>(&conn)?;
    let _manager: ZwlrForeignToplevelManagerV1 = globals.bind(&queue.handle(), 1..=1, ())?;
    let mut monitor = Monitor::default();
    queue.roundtrip(&mut monitor)?;
    while !monitor.finished {
        publish(app, Some("wayland"), monitor.active_app(&own_app));
        queue.blocking_dispatch(&mut monitor)?;
    }
    Ok(())
}
