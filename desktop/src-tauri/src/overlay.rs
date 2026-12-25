// The window of the pet on the desktop: it stays where the user drags it, and walks across the screen
// when it has something to say. What each system does its own way is in platform/.
//
// - While the pet chills on your desktop, the transparent Tauri window stays small and tight
//   around the pet, never blocking desktop clicks.
// - A bubble opens above the pet (below it near the top edge). The page measures the bubble and
//   the window grows exactly that much, so no text is cut off in any language and no more of the
//   desktop is covered than needed.
// - In the firm tone (walkIn: true) a nudge "ambushes" you: the pet vanishes from its spot,
//   drops in from the top corner of the screen, walks to the top middle and speaks from there.
//   Once you answer, it walks back out through that top corner and pops up at home again.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position};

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

/// What the speech bubble is doing right now. Kept apart from the window code so it can be
/// unit tested.
/// - `show_id` numbers each bubble, so a late auto-hide from an older bubble can't cancel a
///   newer one (for example a nudge whose pet is still walking in).
/// - `open` / `walking` keep the overlay window visible while a bubble or walk is on screen,
///   even when the always-on desktop pet is switched off.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct BubbleGate {
    pub show_id: u64,
    pub open: bool,
    pub walking: bool,
}

impl BubbleGate {
    /// Start a new bubble (optionally preceded by a walk) and return its id.
    pub fn begin_show(&mut self, walking: bool) -> u64 {
        self.show_id += 1;
        self.open = true;
        self.walking = walking;
        self.show_id
    }

    /// Decide whether a dismiss request should act. `Some(id)` comes from the overlay and only
    /// closes the bubble it showed; `None` comes from the main window and closes whatever is
    /// open, or brings home a pet left away from its spot.
    pub fn accept_dismiss(&mut self, id: Option<u64>, away_from_home: bool) -> bool {
        if let Some(id) = id {
            if id != self.show_id || !self.open {
                return false;
            }
        } else if !self.open && !(away_from_home && !self.walking) {
            return false;
        }
        self.open = false;
        true
    }
}

/// The overlay window is shown while the desktop pet is on, or while a bubble or walk needs it.
pub fn should_show_overlay(always_visible: bool, gate: BubbleGate, force_show: bool) -> bool {
    force_show || always_visible || gate.open || gate.walking
}

/// Where apply_layout last put the overlay window, and whether it showed it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AppliedLayout {
    pub placement: WindowPlacement,
    pub shown: bool,
}

/// Window calls (size, position, show, always-on-top) are only needed when the result differs
/// from what was last applied. Anything else that moves the window (a walk, a drag, a monitor
/// change, a new bubble) clears `prev` first, so the next layout is applied in full.
pub fn needs_window_update(prev: Option<AppliedLayout>, next: AppliedLayout) -> bool {
    prev != Some(next)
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
    pub bubble: BubbleGate,
    /// What apply_layout last did to the window; None after anything else moved it.
    pub applied: Option<AppliedLayout>,
    /// Set while the pet is out on another monitor: the edge spot where it stepped onto it.
    /// The walk home goes back out through it, then the pet hops home (no gliding over bezels).
    pub door: Option<PetPosition>,
    /// Height of the bubble (or the menu) on screen, in CSS px, as the page measured it.
    pub bubble_height: u32,
    /// The pet came to the top middle of the screen: the bubble is centered under it.
    pub ambush: bool,
    /// The pet's page said that it can hear. At sign-in on a busy computer the main page is ready
    /// before it, and sometimes before the pet's window exists.
    pub page_ready: bool,
    /// The bubble that waits for that page, with the id it was given.
    pub waiting: Option<(u64, Value)>,
}

impl OverlayState {
    /// The pet was out of every screen and stands at `pos` now. Returns the place to save when that is its
    /// new home.
    fn lost_and_found(
        &mut self,
        pos: PetPosition,
        compact: (u32, u32),
        screens: &[(Rect, Rect)],
    ) -> Option<PetPosition> {
        // A nudge brings it in, and takes it out, over the top edge. It is not lost: it goes home afterwards.
        let on_screen = |home| rescue_anchor(home, compact, screens).is_none();
        if self.away_from_home && self.home_anchor.is_some_and(on_screen) {
            return None;
        }
        self.home_anchor = Some(pos);
        self.away_from_home = false;
        self.door = None;
        Some(pos)
    }

    /// Keeps a bubble that nobody would hear yet, and returns its id. None when it can be shown now.
    pub fn keep_for_page(&mut self, payload: &Value) -> Option<u64> {
        if self.page_ready {
            return None;
        }
        let show_id = self.bubble.begin_show(false);
        self.waiting = Some((show_id, payload.clone()));
        Some(show_id)
    }

    /// The page can hear now. Returns the bubble that waited, unless it was closed meanwhile.
    pub fn page_can_hear(&mut self) -> Option<Value> {
        self.page_ready = true;
        let (show_id, payload) = self.waiting.take()?;
        if !self.bubble.open || self.bubble.show_id != show_id {
            return None;
        }
        // The main window knows it by this id, so begin_show has to give it the same one again.
        self.bubble.show_id -= 1;
        Some(payload)
    }

    /// The main page has said where the pet goes, or that it may be anywhere. Until then nobody lays it out
    /// again: a place chosen now would stay, and the one that was saved is only used while there is none.
    pub fn has_a_place(&self) -> bool {
        self.anchor.is_some()
    }

    /// The process of the pet's page ended. What it was saying is lost, and nobody hears until its next
    /// page says so. The pet goes home without a walk: there is nobody to draw it.
    pub fn page_died(&mut self) {
        self.page_ready = false;
        self.waiting = None;
        self.walk_gen.fetch_add(1, Ordering::SeqCst);
        (self.bubble.open, self.bubble.walking) = (false, false);
        (self.expanded, self.ambush) = (false, false);
        if self.away_from_home {
            self.anchor = self.home_anchor;
        }
        self.away_from_home = false;
        self.door = None;
        self.applied = None;
    }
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
            bubble: BubbleGate::default(),
            applied: None,
            door: None,
            bubble_height: 0,
            ambush: false,
            page_ready: false,
            waiting: None,
        }
    }
}

/// Width of the window while a bubble shows, in CSS px (overlay.css: the bubble plus its shadow).
const BUBBLE_WIDTH: u32 = 376;
/// Room around the pet, and under its feet for the timer, in CSS px (overlay.css says the same).
const PET_SIDES: f64 = 8.0;
const TIMER_ROOM: f64 = 30.0;

/// The window around the pet alone, in screen pixels. A pet is a drawing of 48 x 48 and each of its
/// pixels takes a whole number of screen pixels, also on a screen at 125% or 150%: that keeps all
/// its squares the same size. The page rounds in the same way (petScale in shared/pixel.ts).
pub fn compact_size(pet_size: &str, scale: f64) -> (u32, u32) {
    let zoom: f64 = match pet_size {
        "sm" => 2.0,
        "lg" => 4.0,
        _ => 3.0,
    };
    let cell = 48.0 * (zoom * scale).round().max(1.0);
    (
        (cell + PET_SIDES * scale).ceil() as u32,
        (cell + TIMER_ROOM * scale).ceil() as u32,
    )
}

/// The window with a bubble of that height above (or under) the pet, in screen pixels.
pub fn expanded_size(pet_size: &str, bubble_height: u32, scale: f64) -> (u32, u32) {
    let (cw, ch) = compact_size(pet_size, scale);
    // The page is ours, but a wrong number must not cover the screen with an invisible window.
    let height = f64::from(bubble_height.min(640)) * scale;
    let width = f64::from(BUBBLE_WIDTH) * scale;
    (cw.max(width.ceil() as u32), ch + height.ceil() as u32)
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

/// The three stops of an ambush on one monitor:
/// - `hidden`: just above the top corner on the pet's side of the screen, out of sight;
/// - `peek`: the same corner, dropped in just under the top edge ("there it is!");
/// - `target`: the top middle of the screen, where it speaks.
///
/// The walk home goes back out through `hidden`, so the pet leaves the way it came.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AmbushPath {
    pub hidden: PetPosition,
    pub peek: PetPosition,
    pub target: PetPosition,
}

pub fn ambush_path(work_area: Rect, home: PetPosition, compact_px: (u32, u32)) -> AmbushPath {
    let cw = compact_px.0 as i32;
    let ch = compact_px.1 as i32;
    let wa_right = work_area.x + work_area.width as i32;
    let mid_x = work_area.x + (work_area.width as i32) / 2;
    let margin = 16;
    let top = work_area.y + 8;

    // Come in from the top corner on the same side as the pet's home.
    let corner_x = if home.x + cw / 2 >= mid_x {
        (wa_right - cw - margin).max(work_area.x)
    } else {
        work_area.x + margin
    };
    let target_x = (mid_x - cw / 2).clamp(work_area.x, (wa_right - cw).max(work_area.x));

    AmbushPath {
        hidden: PetPosition {
            x: corner_x,
            y: work_area.y - ch,
        },
        peek: PetPosition { x: corner_x, y: top },
        target: PetPosition { x: target_x, y: top },
    }
}

/// The ambush window: the pet at the top center, the bubble under it.
pub fn compute_ambush_rect(
    work_area: Rect,
    anchor: PetPosition,
    compact_px: (u32, u32),
    ambush_px: (u32, u32),
) -> WindowPlacement {
    let (cw, ew, eh) = (compact_px.0 as i32, ambush_px.0 as i32, ambush_px.1 as i32);
    let wa_right = work_area.x + work_area.width as i32;
    let wa_bottom = work_area.y + work_area.height as i32;
    let x = (anchor.x + cw / 2 - ew / 2).clamp(work_area.x, (wa_right - ew).max(work_area.x));
    let y = anchor.y.clamp(work_area.y, (wa_bottom - eh).max(work_area.y));
    WindowPlacement {
        x,
        y,
        width: ambush_px.0,
        height: ambush_px.1,
        side: BubbleSide::Left,
        vertical: VerticalAnchor::Top,
    }
}

/// One connected monitor: its full bounds, the part the taskbar leaves free, and its scale.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Screen {
    pub bounds: Rect,
    pub work: Rect,
    pub scale: f64,
}

fn rect_contains(r: &Rect, (x, y): (i32, i32)) -> bool {
    let (x, y) = (i64::from(x), i64::from(y));
    x >= i64::from(r.x)
        && x < i64::from(r.x) + i64::from(r.width)
        && y >= i64::from(r.y)
        && y < i64::from(r.y) + i64::from(r.height)
}

/// The monitor holding `point`, if any.
pub fn screen_at(screens: &[Screen], point: (i32, i32)) -> Option<Screen> {
    screens.iter().copied().find(|s| rect_contains(&s.bounds, point))
}

/// Where a walking nudge should go: the monitor the user is working on (`focus_point`, the center
/// of the monitor showing the window in front) when it isn't the pet's own monitor. None means
/// "the pet's own monitor", as before.
pub fn pick_walk_screen(
    screens: &[Screen],
    focus_point: Option<(i32, i32)>,
    pet_center: (i32, i32),
) -> Option<Screen> {
    let target = screen_at(screens, focus_point?)?;
    if rect_contains(&target.bounds, pet_center) {
        return None;
    }
    Some(target)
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

/// A saved pet position can end up on no screen at all: a laptop undocked, a monitor unplugged or
/// rearranged. If the pet's center is on no monitor, move it into the nearest work area and
/// return that work area too. `screens` is (monitor bounds, work area) per monitor.
pub fn rescue_anchor(
    anchor: PetPosition,
    (cw, ch): (u32, u32),
    screens: &[(Rect, Rect)],
) -> Option<(PetPosition, Rect)> {
    let cx = anchor.x as i64 + cw as i64 / 2;
    let cy = anchor.y as i64 + ch as i64 / 2;
    let contains = |r: &Rect| {
        cx >= r.x as i64
            && cx < r.x as i64 + r.width as i64
            && cy >= r.y as i64
            && cy < r.y as i64 + r.height as i64
    };
    if screens.is_empty() || screens.iter().any(|(bounds, _)| contains(bounds)) {
        return None;
    }
    // Squared distance from the pet's center to each work area.
    let dist = |r: &Rect| {
        let dx = (r.x as i64 - cx)
            .max(cx - (r.x as i64 + r.width as i64))
            .max(0);
        let dy = (r.y as i64 - cy)
            .max(cy - (r.y as i64 + r.height as i64))
            .max(0);
        dx * dx + dy * dy
    };
    let (_, wa) = screens.iter().min_by_key(|(_, wa)| dist(wa))?;
    let wa_right = wa.x + wa.width as i32;
    let wa_bottom = wa.y + wa.height as i32;
    let pos = PetPosition {
        x: anchor.x.clamp(wa.x, (wa_right - cw as i32).max(wa.x)),
        y: anchor.y.clamp(wa.y, (wa_bottom - ch as i32).max(wa.y)),
    };
    Some((pos, *wa))
}

fn rect_of(pos: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Rect {
    Rect {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
    }
}

/// Every connected monitor.
fn all_screens(win: &tauri::WebviewWindow) -> Vec<Screen> {
    win.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let wa = m.work_area();
            Screen {
                bounds: rect_of(*m.position(), *m.size()),
                work: rect_of(wa.position, wa.size),
                scale: m.scale_factor(),
            }
        })
        .collect()
}

/// (bounds, work area) of every connected monitor.
fn screens(win: &tauri::WebviewWindow) -> Vec<(Rect, Rect)> {
    all_screens(win).iter().map(|s| (s.bounds, s.work)).collect()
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

    let (mut work_area, scale) = current_work_area(&win);
    let margin = (20.0 * scale).round() as i32;
    let screens = screens(&win);

    let (placement, should_show, rescued, changed) = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        let compact_px = compact_size(&st.pet_size, scale);
        let expanded_px = expanded_size(&st.pet_size, st.bubble_height, scale);
        let mut anchor = st
            .anchor
            .unwrap_or_else(|| compute_default_anchor(work_area, compact_px, margin, &st.corner));
        let mut rescued = None;
        if let Some((pos, wa)) = rescue_anchor(anchor, compact_px, &screens) {
            anchor = pos;
            work_area = wa;
            rescued = st.lost_and_found(pos, compact_px, &screens);
        }
        st.anchor = Some(anchor);
        if st.home_anchor.is_none() {
            st.home_anchor = Some(anchor);
        }
        st.expanded = expanded;

        let p = if expanded && st.ambush {
            compute_ambush_rect(work_area, anchor, compact_px, expanded_px)
        } else {
            compute_window_rect(work_area, anchor, compact_px, expanded_px, expanded)
        };
        st.side = p.side;
        st.vertical = p.vertical;
        let show = should_show_overlay(st.always_visible, st.bubble, force_show);
        let next = AppliedLayout {
            placement: p,
            shown: show,
        };
        let changed = needs_window_update(st.applied, next);
        if changed {
            st.applied = Some(next);
            // Ignore the Moved event our own set_position is about to cause.
            st.suppress_until = Some(Instant::now() + Duration::from_millis(200));
        }
        (p, show, rescued, changed)
    };
    if let Some(pos) = rescued {
        // Saved like a drag, so the next launch starts on screen.
        let _ = app.emit_to("main", "pet-moved", pos);
    }
    let layout = ExpandedLayout {
        side: placement.side,
        vertical: placement.vertical,
    };
    if !changed {
        // Same size, place and visibility as last time: nothing to tell the system.
        return Ok(layout);
    }

    let _ = win.set_shadow(false);
    let _ = win.set_always_on_top(true);
    let size = PhysicalSize { width: placement.width, height: placement.height };
    crate::platform::size_pet(&win, size);
    let _ = win.set_position(Position::Physical(PhysicalPosition {
        x: placement.x,
        y: placement.y,
    }));

    if should_show {
        show_pet(&win);
    } else {
        let _ = win.hide();
    }

    Ok(layout)
}

/// Shows the pet and leaves the keyboard where it is: Tauri's `show` also gives it to the window, so
/// after opening pop_OUT nobody could type a task before clicking. On the main thread, where `show`
/// has done its work when it returns.
fn show_pet(win: &tauri::WebviewWindow) {
    let pet = win.clone();
    let _ = win.run_on_main_thread(move || {
        crate::platform::keep_keyboard(|| {
            let _ = pet.show();
        });
    });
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

    let (expanded, on_its_way) = {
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
        let here = ExpandedLayout {
            side: st.side,
            vertical: st.vertical,
        };
        (st.expanded, st.bubble.walking.then_some(here))
    };

    // On a walk only its face changes: the walk moves it, and lays it out at the end.
    let layout = match on_its_way {
        Some(here) => here,
        None => apply_layout(app, state_lock, expanded, false)?,
    };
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

/// Top-left of the overlay window right now. During a walk the window is compact, so this is
/// where the pet actually is (the stored anchor only updates when a walk ends).
fn live_compact_pos(win: &tauri::WebviewWindow) -> Option<PetPosition> {
    win.outer_position()
        .ok()
        .map(|p| PetPosition { x: p.x, y: p.y })
}

fn label_bubble(payload: &mut Value, show_id: u64, ambush: bool) {
    if let Some(obj) = payload.as_object_mut() {
        obj.insert("ambush".into(), Value::Bool(ambush));
        obj.insert("showId".into(), Value::from(show_id));
    }
}

/// Show a bubble now, where the pet is. If a walk was running, stop it there first so the
/// walk thread can't keep moving an expanded window. The window only grows when the page has
/// measured the bubble (see fit_bubble); until then the pet stands there alone.
fn show_in_place(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    win: &tauri::WebviewWindow,
    mut payload: Value,
    ambush: bool,
) -> Result<u64, String> {
    let show_id = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        if st.bubble.walking {
            st.walk_gen.fetch_add(1, Ordering::SeqCst);
            if let Some(pos) = live_compact_pos(win) {
                st.anchor = Some(pos);
            }
        }
        // A new bubble always re-applies the window, which also puts it back on top.
        st.applied = None;
        st.ambush = ambush;
        st.bubble.begin_show(false)
    };
    apply_layout(app, state_lock, false, true)?;
    label_bubble(&mut payload, show_id, ambush);
    app.emit_to("overlay", "pop-show", payload)
        .map_err(|e| format!("emit pop-show failed: {e}"))?;
    Ok(show_id)
}

/// The page drew bubble `show_id` and it is `height` CSS px high: make room for it and say on
/// which side of the pet it goes. None when that bubble is no longer the one on screen.
pub fn fit_bubble(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    show_id: u64,
    height: u32,
) -> Result<Option<ExpandedLayout>, String> {
    {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        if !st.bubble.open || st.bubble.walking || st.bubble.show_id != show_id {
            return Ok(None);
        }
        st.bubble_height = height;
    }
    apply_layout(app, state_lock, true, true).map(Some)
}

/// Show a speech bubble and return its id (the overlay passes it back when it closes the
/// bubble, so a stale close can be told apart from a current one). Before the pet's page is ready
/// it waits: an event sent to a page that is not listening is lost without an error.
pub fn show_overlay_bubble(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    mut payload: Value,
) -> Result<u64, String> {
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
        if let Some(show_id) = st.keep_for_page(&payload) {
            return Ok(show_id);
        }
    }

    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "overlay window not found".to_string())?;
    let (work_area, scale) = current_work_area(&win);
    let margin = (20.0 * scale).round() as i32;

    if !walk_in {
        return show_in_place(app, state_lock, &win, payload, false);
    }

    // On several monitors, walk onto the one the user is working on (the window in front), not
    // the pet's own monitor, which may be a screen nobody is looking at. Asked only now.
    let screens = all_screens(&win);
    let focus_point = crate::platform::foreground_monitor_center();

    // The ambush, on the monitor the user is working on (or the pet's own).
    let (path, compact_px, home, already_there) = {
        let st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        let compact_here = compact_size(&st.pet_size, scale);
        let cur = if st.bubble.walking {
            live_compact_pos(&win)
        } else {
            st.anchor
        }
        .unwrap_or_else(|| compute_default_anchor(work_area, compact_here, margin, &st.corner));
        let home = if st.away_from_home {
            st.home_anchor.unwrap_or(cur)
        } else {
            cur
        };
        let pet_center = (
            cur.x + compact_here.0 as i32 / 2,
            cur.y + compact_here.1 as i32 / 2,
        );
        let (work, compact) = match pick_walk_screen(&screens, focus_point, pet_center) {
            // That monitor may use another scale (125% laptop next to a 100% screen).
            Some(there) => (
                there.work,
                compact_size(&st.pet_size, there.scale),
            ),
            None => (work_area, compact_here),
        };
        let path = ambush_path(work, home, compact);
        let distance = (path.target.x - cur.x)
            .abs()
            .max((path.target.y - cur.y).abs());
        (path, compact, home, st.away_from_home && distance < 24)
    };

    if already_there {
        // Still up there from the last nudge: just say it again.
        return show_in_place(app, state_lock, &win, payload, true);
    }

    let (walk_gen, my_gen, show_id) = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        if !st.away_from_home {
            st.home_anchor = Some(home);
        }
        st.anchor = Some(path.hidden);
        // The way out is the way in: back up through the top corner, then pop up at home.
        st.door = Some(path.hidden);
        st.away_from_home = true;
        st.expanded = false;
        st.ambush = true;
        st.applied = None;
        st.suppress_until = Some(Instant::now() + Duration::from_millis(1500));
        let next_gen = st.walk_gen.fetch_add(1, Ordering::SeqCst) + 1;
        let show_id = st.bubble.begin_show(true);
        (Arc::clone(&st.walk_gen), next_gen, show_id)
    };

    // Vanish from home, then wait out of sight above the top corner. Move first, then size:
    // moving onto a monitor with another scale makes Windows rescale the window, and the size
    // set afterwards is the one that sticks.
    let _ = win.hide();
    let _ = win.set_shadow(false);
    let _ = win.set_always_on_top(true);
    let _ = win.set_position(Position::Physical(PhysicalPosition {
        x: path.hidden.x,
        y: path.hidden.y,
    }));
    let size = PhysicalSize { width: compact_px.0, height: compact_px.1 };
    crate::platform::size_pet(&win, size);
    show_pet(&win);

    let facing = if path.target.x < path.peek.x {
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

    // A quick drop from above (all of a sudden), a beat to look around, then the walk.
    let drop_in = interpolate_walk_points(path.hidden, path.peek, 8);
    let walk = interpolate_walk_points(path.peek, path.target, 44);
    let target_anchor = path.target;
    let app_handle = app.clone();
    std::thread::spawn(move || {
        let step = |pt: PetPosition| -> bool {
            if walk_gen.load(Ordering::SeqCst) != my_gen {
                return false;
            }
            if let Some(w) = app_handle.get_webview_window("overlay") {
                if let Ok(mut st) = app_handle.state::<Mutex<OverlayState>>().lock() {
                    st.suppress_until = Some(Instant::now() + Duration::from_millis(400));
                }
                let _ = w.set_position(Position::Physical(PhysicalPosition { x: pt.x, y: pt.y }));
            }
            std::thread::sleep(Duration::from_millis(16));
            true
        };
        for pt in drop_in {
            if !step(pt) {
                return;
            }
        }
        std::thread::sleep(Duration::from_millis(220));
        for pt in walk {
            if !step(pt) {
                return;
            }
        }

        let state_ref = app_handle.state::<Mutex<OverlayState>>();
        {
            let Ok(mut st) = state_ref.lock() else {
                return;
            };
            // Checked under the lock: a dismiss or a newer bubble may have taken over the pet.
            if walk_gen.load(Ordering::SeqCst) != my_gen {
                return;
            }
            st.anchor = Some(target_anchor);
            st.bubble.walking = false;
            st.applied = None;
        }
        let _ = app_handle.emit_to(
            "overlay",
            "pet-walk-state",
            WalkStateEvent {
                walking: false,
                facing: "center".into(),
            },
        );
        if apply_layout(&app_handle, &state_ref, false, true).is_ok() {
            label_bubble(&mut payload, show_id, true);
            let _ = app_handle.emit_to("overlay", "pop-show", payload);
        }
    });

    Ok(show_id)
}

/// The pet's page can hear from now on: say what it missed, if it is still worth saying.
pub fn page_ready(app: &AppHandle, state_lock: &Mutex<OverlayState>) -> Result<(), String> {
    let waiting = state_lock
        .lock()
        .map_err(|_| "overlay state poisoned".to_string())?
        .page_can_hear();
    match waiting {
        Some(payload) => show_overlay_bubble(app, state_lock, payload).map(|_| ()),
        None => Ok(()),
    }
}

/// The process of the pet's page ended. `for_good`: it is not loaded again (see revive.rs).
pub fn page_died(app: &AppHandle, state_lock: &Mutex<OverlayState>, for_good: bool) {
    let has_a_place = state_lock.lock().is_ok_and(|mut st| {
        st.page_died();
        if for_good {
            st.always_visible = false;
        }
        st.has_a_place()
    });
    if has_a_place {
        let _ = apply_layout(app, state_lock, false, false);
    }
}

/// The pet has another window, hidden and in the place of the last one. It is shown before it is laid out:
/// the numbers of a screen are only sure for a window that is on it.
pub fn window_opened(app: &AppHandle, state_lock: &Mutex<OverlayState>) {
    let is_shown = match state_lock.lock() {
        Ok(mut st) if st.has_a_place() => {
            st.applied = None;
            should_show_overlay(st.always_visible, st.bubble, false)
        }
        _ => return,
    };
    if let Some(win) = app.get_webview_window("overlay").filter(|_| is_shown) {
        show_pet(&win);
    }
    let _ = apply_layout(app, state_lock, false, false);
}

pub fn set_expanded(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    expanded: bool,
    height: Option<u32>,
) -> Result<ExpandedLayout, String> {
    // Only bubbles use the ambush layout; the quick menu opens above the pet as usual.
    if let Ok(mut st) = state_lock.lock() {
        st.ambush = false;
        if let Some(height) = height {
            st.bubble_height = height;
        }
    }
    apply_layout(app, state_lock, expanded, false)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BubbleClosedEvent {
    show_id: u64,
}

/// Close the speech bubble and walk the pet home if it is away. `show_id` is the id the
/// overlay got with pop-show; stale ids (an older bubble's auto-hide) are ignored. The main
/// window passes `None` to close whatever is open (for example a nudge left behind when the
/// user went back to work through Alt-Tab).
pub fn dismiss_bubble(
    app: &AppHandle,
    state_lock: &Mutex<OverlayState>,
    show_id: Option<u64>,
) -> Result<(), String> {
    let win = app.get_webview_window("overlay");
    // Asked before the lock is taken. Outside the main thread the answer comes from that one, and it may be
    // waiting for this same lock (handle_overlay_moved).
    let here = win.as_ref().and_then(live_compact_pos);
    let (closed_id, should_walk_back) = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        let away = st.away_from_home;
        if !st.bubble.accept_dismiss(show_id, away) {
            return Ok(());
        }
        st.waiting = None;
        st.ambush = false;
        if st.bubble.walking {
            // Dismissed while still walking in: stop that walk where the pet is now.
            st.walk_gen.fetch_add(1, Ordering::SeqCst);
            st.bubble.walking = false;
            if let Some(pos) = here {
                st.anchor = Some(pos);
            }
        }
        (st.bubble.show_id, away && st.home_anchor.is_some())
    };
    // Tell the overlay page too, in case the close came from the main window.
    let _ = app.emit_to(
        "overlay",
        "bubble-closed",
        BubbleClosedEvent { show_id: closed_id },
    );
    let _ = apply_layout(app, state_lock, false, should_walk_back)?;

    let walk_back = {
        let mut st = state_lock
            .lock()
            .map_err(|_| "overlay state poisoned".to_string())?;
        if st.away_from_home {
            if let (Some(cur), Some(home)) = (st.anchor, st.home_anchor) {
                let next_gen = st.walk_gen.fetch_add(1, Ordering::SeqCst) + 1;
                st.suppress_until = Some(Instant::now() + Duration::from_millis(850));
                st.bubble.walking = true;
                st.applied = None;
                Some((cur, home, st.door, Arc::clone(&st.walk_gen), next_gen))
            } else {
                st.away_from_home = false;
                st.door = None;
                None
            }
        } else {
            None
        }
    };

    if let Some((cur, home, door, walk_gen, my_gen)) = walk_back {
        // Out on another monitor: walk back out through the edge it came in by, then hop home.
        let dest = door.unwrap_or(home);
        let facing = if dest.x < cur.x {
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
        let points = interpolate_walk_points(cur, dest, 32);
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

            let state_ref = app_handle.state::<Mutex<OverlayState>>();
            let keep_visible = {
                let Ok(mut st) = state_ref.lock() else {
                    return;
                };
                if walk_gen.load(Ordering::SeqCst) != my_gen {
                    return;
                }
                st.anchor = Some(home);
                st.away_from_home = false;
                st.door = None;
                st.bubble.walking = false;
                st.applied = None;
                st.suppress_until = Some(Instant::now() + Duration::from_millis(200));
                // Read now, not when the walk began: the user may have toggled the pet meanwhile.
                should_show_overlay(st.always_visible, st.bubble, false)
            };
            let _ = app_handle.emit_to(
                "overlay",
                "pet-walk-state",
                WalkStateEvent {
                    walking: false,
                    facing: "center".into(),
                },
            );
            if door.is_some() {
                // The hop home. Moved first so Windows rescales it for that monitor, then laid out
                // (size, place, shown or hidden) with that monitor's numbers.
                if let Some(w) = app_handle.get_webview_window("overlay") {
                    let _ = w.set_position(Position::Physical(PhysicalPosition {
                        x: home.x,
                        y: home.y,
                    }));
                }
                let _ = apply_layout(&app_handle, &state_ref, false, false);
            } else if !keep_visible {
                if let Some(w) = app_handle.get_webview_window("overlay") {
                    let _ = w.hide();
                }
            }
        });
    }

    Ok(())
}

/// Monitors were added, removed or rearranged: put the pet back on a screen if it was left off
/// one. A walk in progress is left alone (it ends by re-laying out anyway).
pub fn relayout_after_display_change(app: &AppHandle, state_lock: &Mutex<OverlayState>) {
    let expanded = match state_lock.lock() {
        Ok(mut st) if !st.bubble.walking && st.has_a_place() => {
            // Windows may have moved or rescaled the window itself.
            st.applied = None;
            st.expanded
        }
        _ => return,
    };
    let _ = apply_layout(app, state_lock, expanded, false);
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
        st.door = None;
        st.bubble.walking = false;
        st.applied = None;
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
        if !st.has_a_place() {
            // It has not come out yet, so nobody has dragged it: this is only where the system made it.
            return;
        }
        if let Some(until) = st.suppress_until {
            if Instant::now() < until {
                return;
            }
        }
        let compact_px = compact_size(&st.pet_size, scale);
        let expanded_px = expanded_size(&st.pet_size, st.bubble_height, scale);
        let anchor = if st.expanded && st.ambush {
            // The pet sits at the top center of the ambush window.
            PetPosition {
                x: pos.x + expanded_px.0 as i32 / 2 - compact_px.0 as i32 / 2,
                y: pos.y,
            }
        } else {
            anchor_from_window_pos(
                PetPosition { x: pos.x, y: pos.y },
                compact_px,
                expanded_px,
                st.expanded,
                st.side,
                st.vertical,
            )
        };
        // A drag cancels any walk: the user just picked the pet's new home.
        st.walk_gen.fetch_add(1, Ordering::SeqCst);
        st.bubble.walking = false;
        st.applied = None;
        st.anchor = Some(anchor);
        st.home_anchor = Some(anchor);
        st.away_from_home = false;
        st.door = None;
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
    fn every_pixel_of_the_pet_takes_whole_screen_pixels() {
        // 48 pixels of 2, 3 or 4 each, plus the room around.
        assert_eq!(compact_size("sm", 1.0), (96 + 8, 96 + 30));
        assert_eq!(compact_size("md", 1.0), (144 + 8, 144 + 30));
        assert_eq!(compact_size("lg", 1.0), (192 + 8, 192 + 30));
        // At 125% a small pet would need 2.5 pixels: it gets 3.
        assert_eq!(compact_size("sm", 1.25), (48 * 3 + 10, 48 * 3 + 38));
        assert_eq!(compact_size("md", 1.5), (48 * 5 + 12, 48 * 5 + 45));
        assert_eq!(compact_size("anything else", 1.0), compact_size("md", 1.0));
    }

    #[test]
    fn the_window_grows_as_much_as_the_bubble_needs() {
        assert_eq!(expanded_size("sm", 120, 1.0), (376, 126 + 120));
        assert_eq!(expanded_size("sm", 300, 1.0), (376, 126 + 300));
        assert_eq!(expanded_size("sm", 120, 1.25), (470, 182 + 150));
        // A nonsense height can't cover the whole screen.
        assert_eq!(expanded_size("sm", 99_999, 1.0).1, 126 + 640);
    }

    #[test]
    fn the_pet_stands_in_its_corner_with_no_room_for_a_bigger_window() {
        // GitHub's Linux, 1280 x 800. The smoke tests look for the pet in this place (isAtHome). With the
        // 200 by 200 that GTK gives by itself it is not all on the screen: see insist_on_size in linux.rs.
        let screen = Rect { x: 0, y: 0, width: 1280, height: 800 };
        let (width, height) = compact_size("sm", 1.0);
        let place = compute_default_anchor(screen, (width, height), 20, "bottom-right");
        assert_eq!((place.x, place.y), (1156, 654));
        assert_eq!((place.x + width as i32, place.y + height as i32), (1280 - 20, 800 - 20));
        assert!(place.x + 200 > 1280 && place.y + 200 > 800);
    }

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
    fn a_pet_left_on_an_unplugged_monitor_comes_back_on_screen() {
        let laptop = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        let laptop_wa = Rect {
            height: 1032,
            ..laptop
        };
        let compact = (120, 140);
        let screens = [(laptop, laptop_wa)];

        // Saved on the external monitor that is gone now.
        let (pos, wa) =
            rescue_anchor(PetPosition { x: 5000, y: 5000 }, compact, &screens).expect("rescued");
        assert_eq!(wa, laptop_wa);
        assert_eq!(pos, PetPosition { x: 1800, y: 892 });

        // Left of the main screen (a monitor that used to be on the left).
        let (pos, _) =
            rescue_anchor(PetPosition { x: -1500, y: 300 }, compact, &screens).expect("rescued");
        assert_eq!(pos, PetPosition { x: 0, y: 300 });

        // On screen, or half over an edge by choice: left where the user put it.
        assert_eq!(
            rescue_anchor(PetPosition { x: 1700, y: 800 }, compact, &screens),
            None
        );
        assert_eq!(
            rescue_anchor(PetPosition { x: 1850, y: 800 }, compact, &screens),
            None
        );
        // A second monitor on the right keeps a pet there.
        let right = Rect {
            x: 1920,
            y: 0,
            width: 2560,
            height: 1440,
        };
        let two = [(laptop, laptop_wa), (right, right)];
        assert_eq!(
            rescue_anchor(PetPosition { x: 3000, y: 700 }, compact, &two),
            None
        );
        // No monitor info at all: don't guess.
        assert_eq!(
            rescue_anchor(PetPosition { x: 5000, y: 5000 }, compact, &[]),
            None
        );
    }

    #[test]
    fn a_pet_that_is_out_for_a_nudge_keeps_its_home() {
        let screen = Rect { x: 0, y: 0, width: 1920, height: 1080 };
        let work = Rect { height: 1032, ..screen };
        let (compact, screens) = ((104, 126), [(screen, work)]);
        let home = PetPosition { x: 900, y: 700 };
        // On its way back it goes up over the edge, as it came, and there it is asked to say something.
        let over_the_edge = PetPosition { x: 1800, y: -120 };
        let mut st = OverlayState {
            home_anchor: Some(home),
            away_from_home: true,
            door: Some(over_the_edge),
            ..OverlayState::default()
        };
        let (pos, _) = rescue_anchor(over_the_edge, compact, &screens).expect("out of the screen");
        assert_eq!(st.lost_and_found(pos, compact, &screens), None, "nothing to save");
        assert_eq!((st.home_anchor, st.away_from_home), (Some(home), true));
        assert_eq!(st.door, Some(over_the_edge), "and it leaves the way it came");

        // Its home was on a monitor that is gone: this is the new one.
        st.home_anchor = Some(PetPosition { x: 5000, y: 5000 });
        assert_eq!(st.lost_and_found(pos, compact, &screens), Some(pos));
        assert_eq!((st.home_anchor, st.away_from_home, st.door), (Some(pos), false, None));

        // At home when the monitor went: the same.
        st.home_anchor = Some(home);
        assert_eq!(st.lost_and_found(pos, compact, &screens), Some(pos));
        assert_eq!(st.home_anchor, Some(pos));
    }

    #[test]
    fn a_nudge_walks_onto_the_monitor_the_user_is_working_on() {
        let left = Screen {
            bounds: Rect { x: 0, y: 0, width: 1920, height: 1080 },
            work: Rect { x: 0, y: 0, width: 1920, height: 1032 },
            scale: 1.0,
        };
        let right = Screen {
            bounds: Rect { x: 1920, y: 0, width: 2560, height: 1440 },
            work: Rect { x: 1920, y: 0, width: 2560, height: 1392 },
            scale: 1.25,
        };
        let screens = [left, right];
        let pet_on_right = (4300, 1300);

        // The user works on the left screen: the pet goes there.
        let there = pick_walk_screen(&screens, Some((960, 540)), pet_on_right).expect("left");
        assert_eq!(there, left);
        // Same monitor as the pet, or the system can't tell: the pet's own monitor, as before.
        assert_eq!(pick_walk_screen(&screens, Some((3200, 720)), pet_on_right), None);
        assert_eq!(pick_walk_screen(&screens, None, pet_on_right), None);
        assert_eq!(pick_walk_screen(&screens, Some((-5000, 0)), pet_on_right), None);

        // It ambushes from the top corner facing home (the right one: home is off to the right)...
        let home = PetPosition { x: 4300, y: 1300 };
        let compact = (104, 118);
        let path = ambush_path(left.work, home, compact);
        assert_eq!(path.peek, PetPosition { x: 1920 - 104 - 16, y: 8 });
        // ...and shouts from the top middle of that screen.
        assert_eq!(path.target, PetPosition { x: 960 - 52, y: 8 });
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
    fn bubble_keeps_overlay_visible_when_desktop_pet_is_off() {
        let mut gate = BubbleGate::default();
        assert!(!should_show_overlay(false, gate, false));
        gate.begin_show(false);
        assert!(
            should_show_overlay(false, gate, false),
            "open bubble must stay visible"
        );
        assert!(gate.accept_dismiss(Some(gate.show_id), false));
        assert!(
            !should_show_overlay(false, gate, false),
            "hidden again once dismissed"
        );

        let walking = BubbleGate {
            show_id: 3,
            open: false,
            walking: true,
        };
        assert!(
            should_show_overlay(false, walking, false),
            "visible during the walk home"
        );
        assert!(should_show_overlay(true, BubbleGate::default(), false));
        assert!(should_show_overlay(false, BubbleGate::default(), true));
    }

    #[test]
    fn stale_auto_hide_cannot_cancel_a_newer_walking_nudge() {
        let mut gate = BubbleGate::default();
        let old = gate.begin_show(false); // milestone bubble, 5 s auto-hide armed in the overlay
        let nudge = gate.begin_show(true); // nudge starts walking in before that timer fires
        assert_ne!(old, nudge);
        let before = gate;
        assert!(
            !gate.accept_dismiss(Some(old), true),
            "old timer must be ignored"
        );
        assert_eq!(gate, before, "ignored dismiss leaves the walk untouched");
        assert!(gate.open && gate.walking);

        // The current bubble's own close, or a close from the main window, still works.
        assert!(gate.accept_dismiss(Some(nudge), true));
        assert!(
            !gate.accept_dismiss(Some(nudge), true),
            "second close is a no-op"
        );
    }

    #[test]
    fn a_bubble_waits_for_the_pets_page_and_keeps_its_id() {
        let mut st = OverlayState::default();
        let (hello, nudge) = (Value::from("hello"), Value::from("nudge"));
        let first = st.keep_for_page(&hello).expect("nobody can hear yet");
        let second = st.keep_for_page(&nudge).expect("nor now");
        assert_ne!(first, second);
        // As always, a new bubble takes the place of the one before.
        assert_eq!(st.page_can_hear(), Some(nudge));
        // The main window closes it by the id it got when it asked for it.
        assert_eq!(st.bubble.begin_show(false), second);
        assert_eq!(st.page_can_hear(), None, "a page that loads again does not say it twice");
        assert_eq!(st.keep_for_page(&hello), None, "from now on, at once");
    }

    #[test]
    fn a_bubble_closed_while_it_waited_is_not_shown() {
        for by_id in [true, false] {
            let mut st = OverlayState::default();
            let id = st.keep_for_page(&Value::from("nudge")).expect("nobody can hear yet");
            assert!(st.bubble.accept_dismiss(by_id.then_some(id), false));
            assert_eq!(st.page_can_hear(), None);
            assert_eq!(st.waiting, None, "what it said is not kept");
            assert_eq!(st.keep_for_page(&Value::from("news")), None);
        }
    }

    #[test]
    fn a_pet_whose_page_died_stands_at_home_and_says_only_what_comes_later() {
        let home = PetPosition { x: 1700, y: 820 };
        let walking = |st: &OverlayState| st.walk_gen.load(Ordering::SeqCst);
        for on_its_way in [true, false] {
            let mut st = OverlayState::default();
            st.page_can_hear();
            st.home_anchor = Some(home);
            st.anchor = Some(PetPosition { x: 900, y: 8 });
            st.door = Some(PetPosition { x: 1700, y: -126 });
            (st.away_from_home, st.ambush, st.expanded, st.bubble_height) = (true, true, true, 300);
            let old = st.bubble.begin_show(on_its_way);
            let walk = walking(&st);

            st.page_died();
            assert_eq!((st.anchor, st.home_anchor, st.door), (Some(home), Some(home), None));
            assert!(!st.away_from_home && !st.ambush && !st.expanded, "small, and at home");
            assert!(!st.bubble.open && !st.bubble.walking, "hidden, if the person keeps it hidden");
            assert_ne!(walking(&st), walk, "a walk under way stops");
            assert_eq!(st.applied, None, "and the window is laid out again");
            // The main window may still close the bubble it knew.
            assert!(!st.bubble.accept_dismiss(Some(old), st.away_from_home));

            let next = st.keep_for_page(&Value::from("nudge")).expect("nobody can hear until the page is back");
            assert_ne!(next, old);
            assert_eq!(st.page_can_hear(), Some(Value::from("nudge")));
        }
    }

    #[test]
    fn a_crash_while_pop_out_starts_does_not_choose_a_place_for_the_pet() {
        let mut st = OverlayState::default();
        st.page_died();
        assert!(!st.has_a_place(), "the saved one is still to come");
        st.anchor = Some(PetPosition { x: 40, y: 60 });
        st.page_died();
        assert!(st.has_a_place());
    }

    #[test]
    fn main_window_dismiss_brings_a_stray_pet_home_but_ignores_a_settled_one() {
        let mut gate = BubbleGate::default();
        assert!(
            !gate.accept_dismiss(None, false),
            "nothing open, pet at home"
        );
        assert!(
            gate.accept_dismiss(None, true),
            "nothing open but pet left away"
        );
        gate.walking = true;
        assert!(!gate.accept_dismiss(None, true), "already walking home");
    }

    #[test]
    fn an_unchanged_layout_makes_no_window_calls() {
        let placement = WindowPlacement {
            x: 1800,
            y: 900,
            width: 104,
            height: 118,
            side: BubbleSide::Left,
            vertical: VerticalAnchor::Bottom,
        };
        let shown = AppliedLayout {
            placement,
            shown: true,
        };
        assert!(needs_window_update(None, shown), "first layout is applied");
        assert!(
            !needs_window_update(Some(shown), shown),
            "the same layout again (a timer or mood sync) touches nothing"
        );
        assert!(needs_window_update(
            Some(shown),
            AppliedLayout {
                shown: false,
                ..shown
            }
        ));
        assert!(needs_window_update(
            Some(shown),
            AppliedLayout {
                placement: WindowPlacement {
                    width: 416,
                    height: 184,
                    ..placement
                },
                shown: true,
            }
        ));
    }

    #[test]
    fn ambush_drops_in_from_the_top_corner_and_walks_to_the_top_middle() {
        let wa = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        };
        let compact = (104, 118);
        let home = compute_default_anchor(wa, compact, 20, "bottom-right");
        let path = ambush_path(wa, home, compact);

        // Hidden above the top-right corner (home is on the right), then just under the top edge.
        assert_eq!(path.hidden, PetPosition { x: 1920 - 104 - 16, y: -118 });
        assert_eq!(path.peek, PetPosition { x: 1920 - 104 - 16, y: 8 });
        // The top middle of the screen.
        assert_eq!(path.target, PetPosition { x: 960 - 52, y: 8 });

        // A pet living on the left comes in from the top-left corner.
        let left_home = compute_default_anchor(wa, compact, 20, "bottom-left");
        assert_eq!(ambush_path(wa, left_home, compact).peek.x, 16);

        // A second monitor further right: same rules, its own coordinates.
        let right = Rect {
            x: 1920,
            y: -200,
            width: 2560,
            height: 1392,
        };
        let p2 = ambush_path(right, PetPosition { x: 4300, y: 900 }, compact);
        assert_eq!(p2.hidden.y, -200 - 118);
        assert_eq!(p2.target, PetPosition { x: 1920 + 1280 - 52, y: -192 });

        let pts = interpolate_walk_points(path.peek, path.target, 20);
        assert_eq!(pts.len(), 20);
        assert_eq!(*pts.last().unwrap(), path.target);
        // Ease-out cubic covers > 50% of distance by halfway point
        let mid_progress =
            f64::from(path.peek.x - pts[9].x) / f64::from(path.peek.x - path.target.x);
        assert!(mid_progress > 0.75);
    }

    #[test]
    fn ambush_window_hangs_the_bubble_under_the_pet() {
        let wa = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        };
        let compact = (104, 118);
        let size = expanded_size("sm", 280, 1.0);

        let anchor = PetPosition { x: 908, y: 8 };
        let p = compute_ambush_rect(wa, anchor, compact, size);
        // Pet centered at the top of the window.
        assert_eq!(p.x + 376 / 2, anchor.x + 104 / 2);
        assert_eq!(p.y, anchor.y);
        assert_eq!(p.vertical, VerticalAnchor::Top);
        // Kept on screen near an edge.
        let edge = compute_ambush_rect(wa, PetPosition { x: 10, y: 8 }, compact, size);
        assert_eq!(edge.x, 0);
    }
}
