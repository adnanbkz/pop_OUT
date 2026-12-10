// Native Windows (Win32) implementation using windows-sys 0.59.
//
// Zero polling loops:
// - SetWinEventHook(EVENT_SYSTEM_FOREGROUND) notifies us the instant the user switches apps.
// - SetWinEventHook(EVENT_OBJECT_NAMECHANGE) notifies us the instant the foreground window
//   title changes (e.g. switching browser tabs in Edge, Chrome, Firefox, or Brave).
// - GetLastInputInfo queries system-wide keyboard/mouse idle duration in microseconds.
// - HKCU\Software\Microsoft\Windows\CurrentVersion\Run manages optional launch at startup.

use super::shield::is_protected_process;
use super::{basename_from_path, now_millis, ActiveWindowInfo, RunningAppInfo};
use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::ptr::{null, null_mut};
use std::sync::{
    atomic::{AtomicIsize, Ordering},
    mpsc, OnceLock,
};
use std::thread;
use windows_sys::Win32::Foundation::{BOOL, CloseHandle, ERROR_SUCCESS, HWND, LPARAM};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_SZ,
};
use windows_sys::Win32::System::SystemInformation::GetTickCount;
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    DispatchMessageW, EnumWindows, GetForegroundWindow, GetMessageW, GetWindowTextLengthW,
    GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, PostMessageW,
    SetForegroundWindow, ShowWindow, TranslateMessage, EVENT_OBJECT_NAMECHANGE,
    EVENT_SYSTEM_FOREGROUND, MSG, OBJID_WINDOW, SW_MINIMIZE, SW_RESTORE, WINEVENT_OUTOFCONTEXT,
    WM_CLOSE,
};

const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_VALUE_NAME: &str = "pop_OUT";

static EVENT_TX: OnceLock<mpsc::Sender<ActiveWindowInfo>> = OnceLock::new();
static LAST_ALLOWED_HWND: AtomicIsize = AtomicIsize::new(0);

fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn read_window_title(hwnd: HWND) -> String {
    if hwnd.is_null() {
        return String::new();
    }
    unsafe {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; (len as usize) + 1];
        let written = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if written <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..written as usize])
    }
}

fn read_process_path(pid: u32) -> String {
    if pid == 0 {
        return String::new();
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return String::new();
        }
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size);
        CloseHandle(handle);
        if ok != 0 && size > 0 {
            OsString::from_wide(&buf[..size as usize])
                .to_string_lossy()
                .into_owned()
        } else {
            String::new()
        }
    }
}

pub fn query_idle_seconds() -> u64 {
    unsafe {
        let mut lii = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut lii) == 0 {
            return 0;
        }
        let now_ticks = GetTickCount();
        let elapsed_ms = now_ticks.wrapping_sub(lii.dwTime);
        u64::from(elapsed_ms / 1000)
    }
}

fn inspect_hwnd(hwnd: HWND) -> ActiveWindowInfo {
    let ts = now_millis();
    let idle_seconds = query_idle_seconds();
    if hwnd.is_null() {
        return ActiveWindowInfo {
            process_name: String::new(),
            window_title: String::new(),
            exe_path: String::new(),
            is_self: false,
            idle_seconds,
            timestamp: ts,
        };
    }

    let mut pid: u32 = 0;
    unsafe {
        GetWindowThreadProcessId(hwnd, &mut pid);
    }
    let self_pid = std::process::id();
    let exe_path = read_process_path(pid);
    let process_name = basename_from_path(&exe_path);
    let window_title = read_window_title(hwnd);

    ActiveWindowInfo {
        process_name,
        window_title,
        exe_path,
        is_self: pid != 0 && pid == self_pid,
        idle_seconds,
        timestamp: ts,
    }
}

pub fn query_active_window() -> ActiveWindowInfo {
    let hwnd = unsafe { GetForegroundWindow() };
    inspect_hwnd(hwnd)
}

/// Remember the current foreground work window so the Focus Shield can snap the user back safely.
pub fn record_allowed_window() {
    let hwnd = unsafe { GetForegroundWindow() };
    if hwnd.is_null() {
        return;
    }
    let info = inspect_hwnd(hwnd);
    if info.is_self || info.process_name.is_empty() || is_protected_process(&info.process_name) {
        return;
    }
    LAST_ALLOWED_HWND.store(hwnd as isize, Ordering::Relaxed);
}

/// Zero-admin Focus Shield: minimizes (or gently sends WM_CLOSE to) a blocked foreground window
/// ONLY after verifying its process still matches `expected_process` and is not a system process.
pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    let fg = unsafe { GetForegroundWindow() };
    if fg.is_null() {
        return false;
    }
    let info = inspect_hwnd(fg);
    if info.is_self
        || info.process_name.is_empty()
        || is_protected_process(&info.process_name)
        || !info.process_name.eq_ignore_ascii_case(expected_process.trim())
    {
        return false;
    }

    unsafe {
        if close_app {
            PostMessageW(fg, WM_CLOSE, 0, 0);
        } else {
            ShowWindow(fg, SW_MINIMIZE);
        }

        let prev_raw = LAST_ALLOWED_HWND.load(Ordering::Relaxed);
        let prev = prev_raw as HWND;
        if !prev.is_null() && prev != fg && IsWindow(prev) != 0 {
            if IsIconic(prev) != 0 {
                ShowWindow(prev, SW_RESTORE);
            }
            SetForegroundWindow(prev);
        }
    }
    true
}

unsafe extern "system" fn win_event_proc(
    _hook: HWINEVENTHOOK,
    event: u32,
    hwnd: HWND,
    id_object: i32,
    id_child: i32,
    _event_thread: u32,
    _event_time: u32,
) {
    if hwnd.is_null() {
        return;
    }
    // For title changes (browser tabs), ignore non-foreground or child-element updates.
    if event == EVENT_OBJECT_NAMECHANGE {
        if id_object != OBJID_WINDOW || id_child != 0 {
            return;
        }
        let fg = GetForegroundWindow();
        if fg.is_null() || fg != hwnd {
            return;
        }
    }

    if let Some(tx) = EVENT_TX.get() {
        let info = inspect_hwnd(hwnd);
        let _ = tx.send(info);
    }
}

pub fn start_window_monitor<F>(on_change: F)
where
    F: Fn(ActiveWindowInfo) + Send + Sync + 'static,
{
    let (tx, rx) = mpsc::channel::<ActiveWindowInfo>();
    if EVENT_TX.set(tx).is_err() {
        return;
    }

    // Dispatcher thread deduplicates consecutive identical (process, title) events
    // so noisy title updates never waste CPU or flood the WebView.
    thread::Builder::new()
        .name("pop-out-win-dispatch".into())
        .spawn(move || {
            let mut last_key = (String::new(), String::new());
            while let Ok(info) = rx.recv() {
                let key = (info.process_name.clone(), info.window_title.clone());
                if key != last_key {
                    last_key = key;
                    on_change(info);
                }
            }
        })
        .ok();

    // Dedicated Win32 message-pump thread for out-of-context WinEvent hooks.
    // Sleeps inside GetMessageW at 0% CPU until Windows pushes a foreground/title event.
    thread::Builder::new()
        .name("pop-out-win-hook".into())
        .spawn(move || unsafe {
            let fg_hook = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                null_mut(),
                Some(win_event_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            );
            let title_hook = SetWinEventHook(
                EVENT_OBJECT_NAMECHANGE,
                EVENT_OBJECT_NAMECHANGE,
                null_mut(),
                Some(win_event_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            );

            // Push initial active window immediately
            if let Some(tx) = EVENT_TX.get() {
                let _ = tx.send(query_active_window());
            }

            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if !fg_hook.is_null() {
                UnhookWinEvent(fg_hook);
            }
            if !title_hook.is_null() {
                UnhookWinEvent(title_hook);
            }
        })
        .ok();
}

unsafe extern "system" fn enum_windows_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if IsWindowVisible(hwnd) == 0 {
        return 1;
    }
    let title = read_window_title(hwnd);
    if title.trim().is_empty() {
        return 1;
    }
    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == 0 || pid == std::process::id() {
        return 1;
    }
    let exe_path = read_process_path(pid);
    let process_name = basename_from_path(&exe_path);
    if process_name.is_empty() {
        return 1;
    }
    let list = &mut *(lparam as *mut Vec<RunningAppInfo>);
    list.push(RunningAppInfo {
        process_name,
        window_title: title,
        exe_path,
    });
    1
}

pub fn list_running_apps() -> Vec<RunningAppInfo> {
    let mut list: Vec<RunningAppInfo> = Vec::new();
    unsafe {
        let ptr = (&mut list as *mut Vec<RunningAppInfo>) as LPARAM;
        EnumWindows(Some(enum_windows_proc), ptr);
    }
    list
}

pub fn get_autostart() -> bool {
    let subkey = to_wide_null(RUN_SUBKEY);
    let val_name = to_wide_null(RUN_VALUE_NAME);
    unsafe {
        let mut hkey: HKEY = null_mut();
        let status = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            KEY_QUERY_VALUE,
            &mut hkey,
        );
        if status != ERROR_SUCCESS {
            return false;
        }
        let mut val_type: u32 = 0;
        let mut size: u32 = 0;
        let q = RegQueryValueExW(
            hkey,
            val_name.as_ptr(),
            null(),
            &mut val_type,
            null_mut(),
            &mut size,
        );
        RegCloseKey(hkey);
        q == ERROR_SUCCESS && size > 0
    }
}

pub fn set_autostart(enabled: bool) -> bool {
    let subkey = to_wide_null(RUN_SUBKEY);
    let val_name = to_wide_null(RUN_VALUE_NAME);
    unsafe {
        let mut hkey: HKEY = null_mut();
        let status = RegOpenKeyExW(
            HKEY_CURRENT_USER,
            subkey.as_ptr(),
            0,
            KEY_SET_VALUE,
            &mut hkey,
        );
        if status != ERROR_SUCCESS {
            return false;
        }

        if enabled {
            if let Ok(exe) = std::env::current_exe() {
                let quoted = format!("\"{}\"", exe.to_string_lossy());
                let wide = to_wide_null(&quoted);
                let byte_len = (wide.len() * std::mem::size_of::<u16>()) as u32;
                let _ = RegSetValueExW(
                    hkey,
                    val_name.as_ptr(),
                    0,
                    REG_SZ,
                    wide.as_ptr() as *const u8,
                    byte_len,
                );
            }
        } else {
            let _ = RegDeleteValueW(hkey, val_name.as_ptr());
        }

        RegCloseKey(hkey);
        get_autostart()
    }
}
