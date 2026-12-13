// Anchor-preserving, freely draggable Windows desktop pet window manager
// with smooth walk-across-the-screen distraction animations.
//
// - While the pet chills on your desktop, the transparent Tauri window stays small and tight
//   around the pet's exact footprint (e.g. 104x118 logical px), never blocking desktop clicks.
// - Periodic motivational bubbles expand cleanly inward from the resting corner.
// - When you stray to a distraction (walkIn: true), the pet smoothly walks across the monitor
//   from its edge/corner into the center spotlight, delivers its message bubble, and walks
//   smoothly back home once you return to work.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BubbleSide {
    Left,
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VerticalAnchor {
    Bottom,
    Top,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct PetPosition {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct ExpandedLayout {
    pub side: BubbleSide,
    pub vertical: VerticalAnchor,
}

#[derive(Debug, Clone, Serialize)]
struct WalkStateEvent {
    walking: bool,
    facing: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WindowPlacement {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub side: BubbleSide,
    pub vertical: VerticalAnchor,
}

pub struct OverlayState {
    pub always_visible: bool,
    pub expanded: bool,
    pub anchor: Option<PetPosition>,
    pub home_anchor: Option<PetPosition>,
    pub away_from_home: bool,
    pub corner: String,
    pub pet_size: String,
    pub side: BubbleSide,
    pub vertical: VerticalAnchor,
    pub suppress_until: Option<Instant>,
    pub walk_gen: Arc<AtomicU64>,
}

impl Default for OverlayState {
    fn default() -> Self {
        Self {
            always_visible: true,
            expanded: false,
            anchor: None,
            home_anchor: None,
            away_from_home: false,
            corner: "bottom-right".into(),
            pet_size: "sm".into(),
            side: BubbleSide::Left,
            vertical: VerticalAnchor::Bottom,
            suppress_until: None,
            walk_gen: Arc::new(AtomicU64::new(0)),
        }
    }
}

pub fn compact_logical_size(pet_size: &str) -> (u32, u32) {
    match pet_size {
        "sm" => (104, 118),
        "lg" => (156, 170),
        _ => (132, 146),
    }
}

pub fn expanded_logical_size(pet_size: &str) -> (u32, u32) {
    let (cw, ch) = compact_logical_size(pet_size);
    (cw + 312, ch.max(184))
}

fn scaled_size((lw, lh): (u32, u32), scale: f64) -> (u32, u32) {
    (
        (f64::from(lw) * scale).round().max(1.0) as u32,
        (f64::from(lh) * scale).round().max(1.0) as u32,
    )
}

/// Default physical anchor (top-left of compact pet box) for the chosen corner.
pub fn compute_default_anchor(
    work_area: Rect,
    compact_px: (u32, u32),
    margin_px: i32,
    corner: &str,
) -> PetPosition {
    let (cw, ch) = (compact_px.0 as i32, compact_px.1 as i32);
    let wa_right = work_area.x + work_area.width as i32;
    let wa_bottom = work_area.y + work_area.height as i32;

    let x = match corner {
        "bottom-left" | "top-left" => work_area.x + margin_px,
        _ => (wa_right - cw - margin_px).max(work_area.x),
    };
    let y = match corner {
        "top-left" | "top-right" => work_area.y + margin_px,
        _ => (wa_bottom - ch - margin_px).max(work_area.y),
    };
    PetPosition { x, y }
}

/// Spotlight destination near the center of the monitor where the pet walks to
/// deliver a distraction intervention.
pub fn compute_walk_target(
    work_area: Rect,
    start_anchor: PetPosition,
    compact_px: (u32, u32),
) -> PetPosition {
    let cw = compact_px.0 as i32;
    let ch = compact_px.1 as i32;
    let wa_right = work_area.x + work_area.width as i32;
    let wa_bottom = work_area.y + work_area.height as i32;
    let mid_x = work_area.x + (work_area.width as i32) / 2;

    // Position the pet just past center so the pet + inward message bubble frame the middle of the screen.
    let target_x = if start_anchor.x + cw / 2 >= mid_x {
        mid_x + cw / 2
    } else {
        mid_x - (cw * 3) / 2
    };
    let target_y = work_area.y + ((work_area.height as i32) * 58) / 100 - ch / 2;

    PetPosition {
        x: target_x.clamp(work_area.x + 16, (wa_right - cw - 16).max(work_area.x)),
        y: target_y.clamp(work_area.y + 40, (wa_bottom - ch - 24).max(work_area.y)),
    }
}

pub fn ease_out_cubic(t: f64) -> f64 {
    let clamped = t.clamp(0.0, 1.0);
    1.0 - (1.0 - clamped).powi(3)
}

pub fn interpolate_walk_points(
    start: PetPosition,
    end: PetPosition,
    steps: usize,
) -> Vec<PetPosition> {
    let count = steps.max(1);
    let mut out = Vec::with_capacity(count);
    for i in 1..=count {
        let p = ease_out_cubic(i as f64 / count as f64);
        let x = (f64::from(start.x) + f64::from(end.x - start.x) * p).round() as i32;
        let y = (f64::from(start.y) + f64::from(end.y - start.y) * p).round() as i32;
        out.push(PetPosition { x, y });
    }
    out
}

/// Compute exact physical window rect so the pet remains glued to `anchor`
/// whether compact or expanded with an inward-opening speech bubble.
pub fn compute_window_rect(
    work_area: Rect,
    anchor: PetPosition,
    compact_px: (u32, u32),
    expanded_px: (u32, u32),
    expanded: bool,
) -> WindowPlacement {
    let (cw, ch) = (compact_px.0 as i32, compact_px.1 as i32);
    let (ew, eh) = (expanded_px.0 as i32, expanded_px.1 as i32);
    let wa_right = work_area.x + work_area.width as i32;
    let wa_bottom = work_area.y + work_area.height as i32;

    let pet_center_x = anchor.x + cw / 2;
    let monitor_mid_x = work_area.x + (work_area.width as i32) / 2;
    let side = if pet_center_x >= monitor_mid_x {
        BubbleSide::Left
    } else {
        BubbleSide::Right
    };

    let desired_y_bottom = anchor.y - (eh - ch);
    let vertical = if desired_y_bottom < work_area.y {
        VerticalAnchor::Top
    } else {
        VerticalAnchor::Bottom
    };

    if !expanded {
        return WindowPlacement {
            x: anchor.x,
            y: anchor.y,
            width: compact_px.0,
            height: compact_px.1,
            side,
            vertical,
        };
    }

    let raw_x = match side {
        BubbleSide::Left => anchor.x - (ew - cw),
        BubbleSide::Right => anchor.x,
    };
    let raw_y = match vertical {
        VerticalAnchor::Bottom => anchor.y - (eh - ch),
        VerticalAnchor::Top => anchor.y,
    };

    let clamped_x = raw_x.clamp(work_area.x, (wa_right - ew).max(work_area.x));
    let clamped_y = raw_y.clamp(work_area.y, (wa_bottom - eh).max(work_area.y));

    WindowPlacement {
        x: clamped_x,
        y: clamped_y,
        width: expanded_px.0,
        height: expanded_px.1,
        side,
        vertical,
    }
}

/// Convert a dragged window's top-left position back to the compact pet anchor.
pub fn anchor_from_window_pos(
    win_pos: PetPosition,
    compact_px: (u32, u32),
    expanded_px: (u32, u32),
    expanded: bool,
    side: BubbleSide,
    vertical: VerticalAnchor,
) -> PetPosition {
    if !expanded {
        return win_pos;
    }
    let dx = (expanded_px.0 as i32) - (compact_px.0 as i32);
    let dy = (expanded_px.1 as i32) - (compact_px.1 as i32);
    let x = match side {
        BubbleSide::Left => win_pos.x + dx,
        BubbleSide::Right => win_pos.x,
    };
    let y = match vertical {
        VerticalAnchor::Bottom => win_pos.y + dy,
        VerticalAnchor::Top => win_pos.y,
    };
    PetPosition { x, y }
}

fn current_work_area(win: &tauri::WebviewWindow) -> (Rect, f64) {
    let mon = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten());
    if let Some(monitor) = mon {
        let wa = monitor.work_area();
        let rect = Rect {
            x: wa.position.x,
            y: wa.position.y,
            width: wa.size.width,
            height: wa.size.height,
        };
        return (rect, monitor.scale_factor());
    }
    (
        Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        },
        1.0,
    )
}

fn apply_layout(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    expanded: bool,
    force_show: bool,
) -> Result<ExpandedLayout, String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "overlay window not found".to_string())?;

    let (work_area, scale) = current_work_area(&win);
    let margin = (20.0 * scale).round() as i32;

    let (placement, should_show) = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        let compact_px = scaled_size(compact_logical_size(&st.pet_size), scale);
        let expanded_px = scaled_size(expanded_logical_size(&st.pet_size), scale);
        let anchor = st
            .anchor
            .unwrap_or_else(|| compute_default_anchor(work_area, compact_px, margin, &st.corner));
        st.anchor = Some(anchor);
        if st.home_anchor.is_none() {
            st.home_anchor = Some(anchor);
        }
        st.expanded = expanded;

        let p = compute_window_rect(work_area, anchor, compact_px, expanded_px, expanded);
        st.side = p.side;
        st.vertical = p.vertical;
        st.suppress_until = Some(Instant::now() + Duration::from_millis(200));
        (p, force_show || st.always_visible)
    };

    let _ = win.set_shadow(false);
    let _ = win.set_always_on_top(true);
    let _ = win.set_size(Size::Physical(PhysicalSize {
        width: placement.width,
        height: placement.height,
    }));
    let _ = win.set_position(Position::Physical(PhysicalPosition {
        x: placement.x,
        y: placement.y,
    }));

    if should_show {
        let _ = win.show();
    } else {
        let _ = win.hide();
    }

    Ok(ExpandedLayout {
        side: placement.side,
        vertical: placement.vertical,
    })
}

pub fn sync_desktop_pet(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    pet_state: Value,
) -> Result<(), String> {
    let visible = pet_state
        .get("visible")
        .and_then(|v| v.as_bool())
        .unwrap_or(true);
    let corner = pet_state
        .get("corner")
        .and_then(|v| v.as_str())
        .unwrap_or("bottom-right")
        .to_string();
    let pet_size = pet_state
        .get("petSize")
        .and_then(|v| v.as_str())
        .unwrap_or("sm")
        .to_string();
    let saved_pos = pet_state.get("petPosition").and_then(|p| {
        Some(PetPosition {
            x: p.get("x")?.as_i64()? as i32,
            y: p.get("y")?.as_i64()? as i32,
        })
    });

    let expanded = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        st.always_visible = visible;
        st.corner = corner;
        st.pet_size = pet_size;
        if st.anchor.is_none() {
            st.anchor = saved_pos;
            st.home_anchor = saved_pos;
        }
        st.expanded
    };

    let layout = apply_layout(app, state_lock, expanded, false)?;
    let mut payload = pet_state;
    if let Some(obj) = payload.as_object_mut() {
        obj.insert(
            "bubbleSide".into(),
            serde_json::to_value(layout.side).unwrap_or(Value::String("left".into())),
        );
        obj.insert(
            "vertical".into(),
            serde_json::to_value(layout.vertical).unwrap_or(Value::String("bottom".into())),
        );
    }

    app.emit_to("overlay", "pet-sync", payload)
        .map_err(|e| format!("emit pet-sync failed: {e}"))?;
    Ok(())
}

pub fn show_overlay_bubble(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    mut payload: Value,
) -> Result<(), String> {
    let walk_in = payload
        .get("walkIn")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    if let Ok(mut st) = state_lock.lock() {
        if let Some(corner) = payload.get("corner").and_then(|v| v.as_str()) {
            st.corner = corner.to_string();
        }
        if let Some(size) = payload.get("petSize").and_then(|v| v.as_str()) {
            st.pet_size = size.to_string();
        }
    }

    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "overlay window not found".to_string())?;
    let (work_area, scale) = current_work_area(&win);
    let margin = (20.0 * scale).round() as i32;

    if !walk_in {
        let layout = apply_layout(app, state_lock, true, true)?;
        if let Some(obj) = payload.as_object_mut() {
            obj.insert(
                "bubbleSide".into(),
                serde_json::to_value(layout.side).unwrap_or(Value::String("left".into())),
            );
            obj.insert(
                "vertical".into(),
                serde_json::to_value(layout.vertical).unwrap_or(Value::String("bottom".into())),
            );
        }
        app.emit_to("overlay", "pop-show", payload)
            .map_err(|e| format!("emit pop-show failed: {e}"))?;
        return Ok(());
    }

    // Compute smooth walk path from resting corner/edge into the center spotlight.
    let (start_anchor, target_anchor, compact_px, walk_gen, my_gen) = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        let compact_px = scaled_size(compact_logical_size(&st.pet_size), scale);
        let cur = st
            .anchor
            .unwrap_or_else(|| compute_default_anchor(work_area, compact_px, margin, &st.corner));
        if !st.away_from_home {
            st.home_anchor = Some(cur);
        }
        let home = st.home_anchor.unwrap_or(cur);
        let target = compute_walk_target(work_area, home, compact_px);
        st.anchor = Some(cur);
        st.away_from_home = true;
        st.expanded = false;
        st.suppress_until = Some(Instant::now() + Duration::from_millis(900));
        let next_gen = st.walk_gen.fetch_add(1, Ordering::SeqCst) + 1;
        (cur, target, compact_px, Arc::clone(&st.walk_gen), next_gen)
    };

    let distance = (target_anchor.x - start_anchor.x)
        .abs()
        .max((target_anchor.y - start_anchor.y).abs());
    if distance < 24 {
        let layout = apply_layout(app, state_lock, true, true)?;
        if let Some(obj) = payload.as_object_mut() {
            obj.insert(
                "bubbleSide".into(),
                serde_json::to_value(layout.side).unwrap_or(Value::String("left".into())),
            );
            obj.insert(
                "vertical".into(),
                serde_json::to_value(layout.vertical).unwrap_or(Value::String("bottom".into())),
            );
        }
        app.emit_to("overlay", "pop-show", payload)
            .map_err(|e| format!("emit pop-show failed: {e}"))?;
        return Ok(());
    }

    let _ = win.set_shadow(false);
    let _ = win.set_always_on_top(true);
    let _ = win.set_size(Size::Physical(PhysicalSize {
        width: compact_px.0,
        height: compact_px.1,
    }));
    let _ = win.set_position(Position::Physical(PhysicalPosition {
        x: start_anchor.x,
        y: start_anchor.y,
    }));
    let _ = win.show();

    let facing = if target_anchor.x < start_anchor.x {
        "left".to_string()
    } else {
        "right".to_string()
    };
    let _ = app.emit_to(
        "overlay",
        "pet-walk-state",
        WalkStateEvent {
            walking: true,
            facing,
        },
    );

    let points = interpolate_walk_points(start_anchor, target_anchor, 36);
    let app_handle = app.clone();
    std::thread::spawn(move || {
        for pt in points {
            if walk_gen.load(Ordering::SeqCst) != my_gen {
                return;
            }
            if let Some(w) = app_handle.get_webview_window("overlay") {
                if let Ok(mut st) = app_handle.state::<Mutex<OverlayState>>().lock() {
                    st.suppress_until = Some(Instant::now() + Duration::from_millis(250));
                }
                let _ = w.set_position(Position::Physical(PhysicalPosition { x: pt.x, y: pt.y }));
            }
            std::thread::sleep(Duration::from_millis(16));
        }

        if walk_gen.load(Ordering::SeqCst) != my_gen {
            return;
        }

        let state_ref = app_handle.state::<Mutex<OverlayState>>();
        if let Ok(mut st) = state_ref.lock() {
            st.anchor = Some(target_anchor);
        }
        let _ = app_handle.emit_to(
            "overlay",
            "pet-walk-state",
            WalkStateEvent {
                walking: false,
                facing: "center".into(),
            },
        );
        if let Ok(layout) = apply_layout(&app_handle, &state_ref, true, true) {
            if let Some(obj) = payload.as_object_mut() {
                obj.insert(
                    "bubbleSide".into(),
                    serde_json::to_value(layout.side).unwrap_or(Value::String("left".into())),
                );
                obj.insert(
                    "vertical".into(),
                    serde_json::to_value(layout.vertical).unwrap_or(Value::String("bottom".into())),
                );
            }
            let _ = app_handle.emit_to("overlay", "pop-show", payload);
        }
    });

    Ok(())
}

pub fn set_expanded(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    expanded: bool,
) -> Result<ExpandedLayout, String> {
    apply_layout(app, state_lock, expanded, false)
}

pub fn dismiss_bubble(app: &AppHandle, state_lock: &Mutex<OverlayState>) -> Result<(), String> {
    let should_walk_back = state_lock
        .lock()
        .map(|st| st.away_from_home && st.home_anchor.is_some())
        .unwrap_or(false);
    let _ = apply_layout(app, state_lock, false, should_walk_back)?;

    let walk_back = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        if st.away_from_home {
            if let (Some(cur), Some(home)) = (st.anchor, st.home_anchor) {
                let next_gen = st.walk_gen.fetch_add(1, Ordering::SeqCst) + 1;
                let keep_visible = st.always_visible;
                st.suppress_until = Some(Instant::now() + Duration::from_millis(850));
                Some((cur, home, Arc::clone(&st.walk_gen), next_gen, keep_visible))
            } else {
                st.away_from_home = false;
                None
            }
        } else {
            None
        }
    };

    if let Some((cur, home, walk_gen, my_gen, keep_visible)) = walk_back {
        let facing = if home.x < cur.x {
            "left".to_string()
        } else {
            "right".to_string()
        };
        let _ = app.emit_to(
            "overlay",
            "pet-walk-state",
            WalkStateEvent {
                walking: true,
                facing,
            },
        );
        let points = interpolate_walk_points(cur, home, 32);
        let app_handle = app.clone();
        std::thread::spawn(move || {
            for pt in points {
                if walk_gen.load(Ordering::SeqCst) != my_gen {
                    return;
                }
                if let Some(w) = app_handle.get_webview_window("overlay") {
                    if let Ok(mut st) = app_handle.state::<Mutex<OverlayState>>().lock() {
                        st.suppress_until = Some(Instant::now() + Duration::from_millis(250));
                    }
                    let _ =
                        w.set_position(Position::Physical(PhysicalPosition { x: pt.x, y: pt.y }));
                }
                std::thread::sleep(Duration::from_millis(16));
            }

            if walk_gen.load(Ordering::SeqCst) != my_gen {
                return;
            }
            let state_ref = app_handle.state::<Mutex<OverlayState>>();
            if let Ok(mut st) = state_ref.lock() {
                st.anchor = Some(home);
                st.away_from_home = false;
                st.suppress_until = Some(Instant::now() + Duration::from_millis(200));
            }
            let _ = app_handle.emit_to(
                "overlay",
                "pet-walk-state",
                WalkStateEvent {
                    walking: false,
                    facing: "center".into(),
                },
            );
            if !keep_visible {
                if let Some(w) = app_handle.get_webview_window("overlay") {
                    let _ = w.hide();
                }
            }
        });
    }

    Ok(())
}

pub fn hide_overlay_window(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
) -> Result<(), String> {
    if let Ok(mut st) = state_lock.lock() {
        st.walk_gen.fetch_add(1, Ordering::SeqCst);
        st.expanded = false;
        st.always_visible = false;
        st.away_from_home = false;
    }
    if let Some(win) = app.get_webview_window("overlay") {
        win.hide().map_err(|e| format!("hide overlay failed: {e}"))?;
    }
    Ok(())
}

pub fn reset_pet_position(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    corner: String,
    pet_size: String,
) -> Result<Option<PetPosition>, String> {
    let expanded = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        st.walk_gen.fetch_add(1, Ordering::SeqCst);
        st.corner = corner;
        st.pet_size = pet_size;
        st.anchor = None;
        st.home_anchor = None;
        st.away_from_home = false;
        st.expanded
    };
    let _ = apply_layout(app, state_lock, expanded, false)?;
    let anchor = state_lock.lock().ok().and_then(|st| st.anchor);
    if let Some(pos) = anchor {
        let _ = app.emit_to("main", "pet-moved", pos);
    }
    Ok(anchor)
}

pub fn handle_overlay_moved(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    pos: PhysicalPosition<i32>,
) {
    let Some(win) = app.get_webview_window("overlay") else {
        return;
    };
    let (_, scale) = current_work_area(&win);
    let maybe_anchor = {
        let Ok(mut st) = state_lock.lock() else {
            return;
        };
        if let Some(until) = st.suppress_until {
            if Instant::now() < until {
                return;
            }
        }
        let compact_px = scaled_size(compact_logical_size(&st.pet_size), scale);
        let expanded_px = scaled_size(expanded_logical_size(&st.pet_size), scale);
        let anchor = anchor_from_window_pos(
            PetPosition { x: pos.x, y: pos.y },
            compact_px,
            expanded_px,
            st.expanded,
            st.side,
            st.vertical,
        );
        st.walk_gen.fetch_add(1, Ordering::SeqCst);
        st.anchor = Some(anchor);
        st.home_anchor = Some(anchor);
        st.away_from_home = false;
        Some(anchor)
    };

    if let Some(anchor) = maybe_anchor {
        let _ = app.emit_to("main", "pet-moved", anchor);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_pet_glued_to_same_pixel_when_expanding_on_right_or_left_half() {
        let wa = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        };
        let compact = (132, 146);
        let expanded = (444, 184);

        let right_anchor = PetPosition { x: 1700, y: 820 };
        let p_right = compute_window_rect(wa, right_anchor, compact, expanded, true);
        assert_eq!(p_right.side, BubbleSide::Left);
        assert_eq!(p_right.vertical, VerticalAnchor::Bottom);
        assert_eq!(p_right.x + p_right.width as i32, right_anchor.x + compact.0 as i32);
        assert_eq!(p_right.y + p_right.height as i32, right_anchor.y + compact.1 as i32);

        let back = anchor_from_window_pos(
            PetPosition { x: p_right.x, y: p_right.y },
            compact,
            expanded,
            true,
            p_right.side,
            p_right.vertical,
        );
        assert_eq!(back, right_anchor);

        let left_anchor = PetPosition { x: 80, y: 820 };
        let p_left = compute_window_rect(wa, left_anchor, compact, expanded, true);
        assert_eq!(p_left.side, BubbleSide::Right);
        assert_eq!(p_left.x, left_anchor.x);
        assert_eq!(p_left.y + p_left.height as i32, left_anchor.y + compact.1 as i32);
    }

    #[test]
    fn flips_vertical_alignment_when_pet_is_dragged_near_top_edge() {
        let wa = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        };
        let top_anchor = PetPosition { x: 1600, y: 12 };
        let p = compute_window_rect(wa, top_anchor, (104, 118), (416, 184), true);
        assert_eq!(p.vertical, VerticalAnchor::Top);
        assert_eq!(p.y, 12);
    }

    #[test]
    fn walks_from_corner_toward_screen_center_with_smooth_eased_waypoints() {
        let wa = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        };
        let compact = (104, 118);
        let corner = compute_default_anchor(wa, compact, 20, "bottom-right");
        let target = compute_walk_target(wa, corner, compact);

        assert!(target.x < corner.x, "should walk left from right corner toward center");
        assert!(target.x >= wa.x + 16 && target.x <= wa.width as i32 - compact.0 as i32);
        assert!(target.y < corner.y, "should walk up from bottom corner into mid focal band");

        let pts = interpolate_walk_points(corner, target, 20);
        assert_eq!(pts.len(), 20);
        assert_eq!(*pts.last().unwrap(), target);
        // Ease-out cubic covers > 50% of distance by halfway point
        let mid_progress =
            f64::from(corner.x - pts[9].x) / f64::from(corner.x - target.x);
        assert!(mid_progress > 0.75);
    }
}
