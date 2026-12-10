// Positions and displays the transparent, frameless, always-on-top floating pet overlay
// inside the Windows monitor work area (cleanly avoiding the Windows taskbar).
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, Position};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Compute physical pixel (x, y) inside `work_area` for the chosen screen corner.
pub fn compute_overlay_position(
    work_area: Rect,
    overlay_width: u32,
    overlay_height: u32,
    margin_px: i32,
    corner: &str,
) -> (i32, i32) {
    let ow = overlay_width as i32;
    let oh = overlay_height as i32;
    let wa_right = work_area.x + work_area.width as i32;
    let wa_bottom = work_area.y + work_area.height as i32;

    let x = match corner {
        "bottom-left" | "top-left" => work_area.x + margin_px,
        _ => (wa_right - ow - margin_px).max(work_area.x),
    };
    let y = match corner {
        "top-left" | "top-right" => work_area.y + margin_px,
        _ => (wa_bottom - oh - margin_px).max(work_area.y),
    };
    (x, y)
}

pub fn show_overlay_window(app: &AppHandle, payload: Value) -> Result<(), String> {
    let win = app
        .get_webview_window("overlay")
        .ok_or_else(|| "overlay window not found".to_string())?;

    let corner = payload
        .get("corner")
        .and_then(|v| v.as_str())
        .unwrap_or("bottom-right");

    if let Ok(Some(monitor)) = win.primary_monitor() {
        let wa = monitor.work_area();
        let scale = monitor.scale_factor();
        let size = win.outer_size().unwrap_or(tauri::PhysicalSize {
            width: (430.0 * scale) as u32,
            height: (170.0 * scale) as u32,
        });
        let margin = (18.0 * scale).round() as i32;
        let rect = Rect {
            x: wa.position.x,
            y: wa.position.y,
            width: wa.size.width,
            height: wa.size.height,
        };
        let (x, y) = compute_overlay_position(rect, size.width, size.height, margin, corner);
        let _ = win.set_position(Position::Physical(PhysicalPosition { x, y }));
    }

    let _ = win.set_shadow(false);
    let _ = win.set_always_on_top(true);
    let _ = win.set_focusable(false);

    app.emit_to("overlay", "pop-show", payload)
        .map_err(|e| format!("emit pop-show failed: {e}"))?;

    win.show().map_err(|e| format!("show overlay failed: {e}"))?;
    Ok(())
}

pub fn hide_overlay_window(app: &AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("overlay") {
        win.hide().map_err(|e| format!("hide overlay failed: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn places_overlay_in_all_four_corners_respecting_taskbar() {
        // 1920x1080 screen with 48px Windows 11 taskbar -> work area height 1032
        let wa = Rect {
            x: 0,
            y: 0,
            width: 1920,
            height: 1032,
        };
        assert_eq!(
            compute_overlay_position(wa, 430, 170, 18, "bottom-right"),
            (1472, 844)
        );
        assert_eq!(
            compute_overlay_position(wa, 430, 170, 18, "bottom-left"),
            (18, 844)
        );
        assert_eq!(
            compute_overlay_position(wa, 430, 170, 18, "top-right"),
            (1472, 18)
        );
        assert_eq!(
            compute_overlay_position(wa, 430, 170, 18, "top-left"),
            (18, 18)
        );
    }

    #[test]
    fn handles_top_taskbar_and_secondary_offset() {
        let wa = Rect {
            x: 100,
            y: 48,
            width: 1280,
            height: 720,
        };
        assert_eq!(
            compute_overlay_position(wa, 400, 160, 20, "top-left"),
            (120, 68)
        );
        assert_eq!(
            compute_overlay_position(wa, 400, 160, 20, "bottom-right"),
            (960, 588)
        );
    }
}
