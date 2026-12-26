// Native Windows (Win32) implementation using windows-sys 0.59.
//
// Zero polling loops:
// - SetWinEventHook(EVENT_SYSTEM_FOREGROUND) notifies us the instant the user switches apps.
// - SetWinEventHook(EVENT_OBJECT_REORDER) tells the same when Windows forgets to: when one window goes on
//   top of the others, which is a few times a minute at most.
// - SetWinEventHook(EVENT_OBJECT_NAMECHANGE) notifies us the instant the foreground window
//   title changes (e.g. switching browser tabs in Edge, Chrome, Firefox, or Brave). This hook
//   only listens to the app in front: it is moved to the new app on every switch, so title
//   changes elsewhere (busy apps update theirs all the time) never wake pop_OUT up.
// - GetLastInputInfo queries system-wide keyboard/mouse idle duration in microseconds.
// - HKCU\Software\Microsoft\Windows\CurrentVersion\Run manages optional launch at startup.
// - A hidden window receives sleep/wake, sign-out/shutdown and unlock notifications, and,
//   only while a session is idle, a one-shot hook reports the first real mouse move.
// - Opt-in global shortcuts use RegisterHotKey on that same thread: Windows posts WM_HOTKEY only
//   when one of those exact combinations is pressed (no keyboard hook, nothing else is read).

use super::shield::is_protected_process;
use super::{
    basename_from_path, notification_state_is_busy, now_millis, title_watch_pid, window_in_front,
    ActiveWindowInfo, RunningAppInfo, Sees, SystemEvent,
};
use std::cell::Cell;
use std::ffi::OsString;
use std::os::windows::ffi::OsStringExt;
use std::ptr::{null, null_mut};
use std::sync::{
    atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering},
    mpsc, Mutex, OnceLock,
};
use std::thread;
use std::time::Duration;
use windows_sys::Win32::Foundation::{
    CloseHandle, BOOL, ERROR_SUCCESS, HWND, LPARAM, LRESULT, RECT, WPARAM,
};
use windows_sys::Win32::Graphics::Gdi::{
    GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL,
};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW,
    HKEY, HKEY_CURRENT_USER, KEY_QUERY_VALUE, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows_sys::Win32::System::RemoteDesktop::{
    WTSRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION,
};
use windows_sys::Win32::System::SystemInformation::GetTickCount;
use windows_sys::Win32::System::Threading::{
    GetCurrentProcessId, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetLastInputInfo, RegisterHotKey, UnregisterHotKey, LASTINPUTINFO,
};
use windows_sys::Win32::UI::Shell::{
    SHQueryUserNotificationState, ShellExecuteW, QUERY_USER_NOTIFICATION_STATE,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, EnumWindows, GetDesktopWindow, GetForegroundWindow,
    GetSystemMetrics, GetMessageW, GetWindowPlacement, GetWindowTextLengthW, GetWindowTextW,
    GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, KillTimer, PostMessageW,
    PostThreadMessageW, RegisterClassW, SetForegroundWindow, SetTimer, SetWindowPlacement, ShowWindow,
    ShowWindowAsync, TranslateMessage, EVENT_OBJECT_LOCATIONCHANGE, EVENT_OBJECT_NAMECHANGE,
    EVENT_OBJECT_REORDER, EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MOVESIZEEND, MSG, OBJID_CLIENT, OBJID_CURSOR,
    OBJID_WINDOW, PBT_APMRESUMEAUTOMATIC, PBT_APMSUSPEND, SM_SHUTTINGDOWN, SW_HIDE, SW_MINIMIZE, SW_RESTORE,
    SW_SHOWNORMAL,
    WINDOWPLACEMENT, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS, WM_APP, WM_CLOSE, WM_DISPLAYCHANGE,
    WM_HOTKEY, WM_POWERBROADCAST, WM_QUERYENDSESSION, WM_TIMER, WM_WTSSESSION_CHANGE, WNDCLASSW,
    WS_OVERLAPPED, WTS_SESSION_UNLOCK,
};

const RUN_SUBKEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_VALUE_NAME: &str = "pop_OUT";
/// Where Task Manager and the settings of Windows write down that somebody switched an app off there. They
/// leave the other value as it was.
const RUN_APPROVED_SUBKEY: &str =
    "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";

static EVENT_TX: OnceLock<mpsc::Sender<ActiveWindowInfo>> = OnceLock::new();
/// The last window the user was working in, and its process: Windows gives the number of a closed
/// window to a new one sooner or later, and that one may belong to anything.
static LAST_ALLOWED_HWND: AtomicIsize = AtomicIsize::new(0);
static LAST_ALLOWED_PID: AtomicU32 = AtomicU32::new(0);
/// The window in front as the main window knows it (see is_news).
static HEARD: Mutex<(String, String)> = Mutex::new((String::new(), String::new()));
/// The pet's window, and the last other window that was in front: the one somebody is using.
static PET_HWND: AtomicIsize = AtomicIsize::new(0);
static IN_USE_HWND: AtomicIsize = AtomicIsize::new(0);
static IN_USE_PID: AtomicU32 = AtomicU32::new(0);
/// Posted to the window-hook thread with the new foreground app's process id.
const WM_APP_FOLLOW_TITLES: u32 = WM_APP + 2;
/// After a change of window, look once more. When the front jumps back and forth, Windows can name a
/// window well before it is really there (0.6 s, measured) and say nothing when it finally is.
const LOOK_AGAIN_MS: u32 = 1000;

thread_local! {
    // Live on the window-hook thread, which installs and moves the title hook.
    static TITLE_HOOK: Cell<HWINEVENTHOOK> = const { Cell::new(null_mut()) };
    static TITLE_PID: Cell<u32> = const { Cell::new(0) };
    /// The window in front the last time this thread looked.
    static FRONT: Cell<isize> = const { Cell::new(0) };
}

/// Windows gives the address to the browser the person chose.
pub fn open_page(address: &str) -> Result<(), String> {
    let (open, address) = (to_wide_null("open"), to_wide_null(address));
    let answer = unsafe {
        ShellExecuteW(
            null_mut(),
            open.as_ptr(),
            address.as_ptr(),
            null(),
            null(),
            SW_SHOWNORMAL,
        )
    } as isize;
    // More than 32 means that it worked; the rest are its errors.
    if answer > 32 {
        Ok(())
    } else {
        Err(format!("could not open the page (code {answer})"))
    }
}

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
            sees: Sees::Titles,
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
        sees: Sees::Titles,
    }
}

/// Full-screen app, game, presentation or lock screen (see notification_state_is_busy).
pub fn user_is_busy() -> bool {
    let mut state: QUERY_USER_NOTIFICATION_STATE = 0;
    // SAFETY: `state` is a valid out pointer for the duration of the call.
    let hr = unsafe { SHQueryUserNotificationState(&mut state) };
    hr >= 0 && notification_state_is_busy(state)
}

/// Center of the monitor that shows the foreground window (physical pixels, like Tauri's
/// monitor positions: the app is per-monitor DPI aware).
pub fn foreground_monitor_center() -> Option<(i32, i32)> {
    // SAFETY: plain Win32 queries; `info` is a valid, sized out struct for GetMonitorInfoW.
    unsafe {
        let fg = window_in_use(GetForegroundWindow());
        if fg.is_null() {
            return None;
        }
        let monitor = MonitorFromWindow(fg, MONITOR_DEFAULTTONULL);
        if monitor.is_null() {
            return None;
        }
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(monitor, &mut info) == 0 {
            return None;
        }
        let r = info.rcMonitor;
        Some(((r.left + r.right) / 2, (r.top + r.bottom) / 2))
    }
}

/// The main window asks.
pub fn query_active_window() -> ActiveWindowInfo {
    let info = inspect_hwnd(window_in_use(unsafe { GetForegroundWindow() }));
    is_news(&info);
    info
}

fn is_news(info: &ActiveWindowInfo) -> bool {
    let mut heard = HEARD.lock().unwrap_or_else(|e| e.into_inner());
    super::is_news(&mut heard, info)
}

/// Remember the current foreground work window so the Focus Shield can snap the user back safely.
pub fn record_allowed_window() {
    let hwnd = window_in_use(unsafe { GetForegroundWindow() });
    if hwnd.is_null() {
        return;
    }
    let info = inspect_hwnd(hwnd);
    if info.is_self || info.process_name.is_empty() || is_protected_process(&info.process_name) {
        return;
    }
    LAST_ALLOWED_HWND.store(hwnd as isize, Ordering::Relaxed);
    LAST_ALLOWED_PID.store(window_pid(hwnd), Ordering::Relaxed);
}

fn window_pid(hwnd: HWND) -> u32 {
    let mut pid: u32 = 0;
    unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
    pid
}

/// The last work window, while it is still open.
fn last_work_window() -> Option<HWND> {
    let hwnd = LAST_ALLOWED_HWND.load(Ordering::Relaxed) as HWND;
    let open = !hwnd.is_null() && unsafe { IsWindow(hwnd) } != 0;
    (open && window_pid(hwnd) == LAST_ALLOWED_PID.load(Ordering::Relaxed)).then_some(hwnd)
}

/// False when Windows did not allow it (it decides who may change the window in front); it flashes
/// the window's button in the taskbar then.
fn bring_to_front(hwnd: HWND) -> bool {
    unsafe {
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }
        SetForegroundWindow(hwnd) != 0 || GetForegroundWindow() == hwnd
    }
}

/// Does `work`; if one of our windows took the keyboard meanwhile, the window that had it gets it back.
pub fn keep_keyboard(work: impl FnOnce()) {
    unsafe {
        let before = GetForegroundWindow();
        work();
        let now = GetForegroundWindow();
        if !before.is_null() && now != before && window_pid(now) == std::process::id() {
            SetForegroundWindow(before);
        }
    }
}

/// Where a window that is minimized or maximized goes when it is not any more. Windows counts it in a way
/// of its own (from the edge of the taskbar), so only `put_behind` understands the numbers.
pub fn place_behind(hwnd: HWND) -> Option<[i32; 4]> {
    unsafe {
        let mut place: WINDOWPLACEMENT = std::mem::zeroed();
        place.length = std::mem::size_of::<WINDOWPLACEMENT>() as u32;
        let known = GetWindowPlacement(hwnd, &mut place) != 0;
        let RECT { left, top, right, bottom } = place.rcNormalPosition;
        known.then_some([left, top, right, bottom])
    }
}

/// The window has to be hidden, and stays so.
pub fn put_behind(hwnd: HWND, [left, top, right, bottom]: [i32; 4]) {
    unsafe {
        let mut place: WINDOWPLACEMENT = std::mem::zeroed();
        place.length = std::mem::size_of::<WINDOWPLACEMENT>() as u32;
        place.showCmd = SW_HIDE as u32;
        place.rcNormalPosition = RECT { left, top, right, bottom };
        // Twice: a screen with another scale changes the size of what is moved there.
        SetWindowPlacement(hwnd, &place);
        SetWindowPlacement(hwnd, &place);
    }
}

/// True from the moment Windows starts to shut down or sign out.
pub fn computer_is_closing() -> bool {
    unsafe { GetSystemMetrics(SM_SHUTTINGDOWN) != 0 }
}

pub fn set_pet_window(hwnd: isize) {
    PET_HWND.store(hwnd, Ordering::Relaxed);
}

fn is_pet(hwnd: HWND) -> bool {
    !hwnd.is_null() && hwnd as isize == PET_HWND.load(Ordering::Relaxed)
}

/// Windows reports a change of the window in front.
fn remember_window_in_use(reported: HWND, now: HWND) {
    let pet = PET_HWND.load(Ordering::Relaxed);
    if let Some(window) = super::window_to_remember(reported as isize, now as isize, pet) {
        IN_USE_HWND.store(window, Ordering::Relaxed);
        IN_USE_PID.store(window_pid(window as HWND), Ordering::Relaxed);
    }
}

/// The window somebody was using when they pressed the pet, while it is still there to go back to.
fn window_behind_pet() -> Option<HWND> {
    let hwnd = IN_USE_HWND.load(Ordering::Relaxed) as HWND;
    let there = unsafe { IsWindowVisible(hwnd) != 0 && IsIconic(hwnd) == 0 };
    (there && window_pid(hwnd) == IN_USE_PID.load(Ordering::Relaxed)).then_some(hwnd)
}

/// Whoever presses the pet is still using the window behind it: the pet in front does not count.
fn window_in_use(front: HWND) -> HWND {
    if is_pet(front) {
        window_behind_pet().unwrap_or(front)
    } else {
        front
    }
}

/// A press on the pet puts its window in front, and the keyboard goes with it. (A window that refuses
/// that would not do: the page inside is of another program, and then Windows would not have to let
/// "Take me back" bring the work window.) So when the press is over, the window behind gets both back.
/// Windows lets the program in front do it; if the pet is not in front, there is nothing to give.
pub fn give_back_keyboard() {
    unsafe {
        if is_pet(GetForegroundWindow()) {
            if let Some(behind) = window_behind_pet() {
                SetForegroundWindow(behind);
            }
        }
    }
}

/// "Take me back": the last work window comes to the front. The other window is left as it is.
pub fn return_to_work() -> &'static str {
    let went = match last_work_window() {
        None => "gone",
        // The distraction is another tab of the same browser window: only the user can change it.
        Some(work) if work == window_in_use(unsafe { GetForegroundWindow() }) => "same",
        Some(work) if bring_to_front(work) => "done",
        Some(_) => "refused",
    };
    if went != "done" {
        give_back_keyboard();
    }
    went
}

/// Puts a window away. It is asked in the window's own queue, and not done over its head: one that is on
/// its way up (somebody has just pressed its button in the taskbar) finishes that first. Minimized in the
/// middle, a browser stayed open but far off the screen, and Windows kept that as its place for good.
/// Then it is looked at three times, in half a second, too soon for anybody to have opened it again: what
/// is still up, and still shows the same, is asked once more.
fn put_away(hwnd: HWND) {
    unsafe { ShowWindowAsync(hwnd, SW_MINIMIZE) };
    let (window, pid, title) = (hwnd as isize, window_pid(hwnd), read_window_title(hwnd));
    thread::Builder::new()
        .name("pop-out-put-away".into())
        .spawn(move || {
            for wait in [60, 140, 280] {
                thread::sleep(Duration::from_millis(wait));
                let hwnd = window as HWND;
                if window_pid(hwnd) != pid {
                    return;
                }
                unsafe {
                    if IsIconic(hwnd) == 0 && read_window_title(hwnd) == title {
                        ShowWindowAsync(hwnd, SW_MINIMIZE);
                    }
                }
            }
        })
        .ok();
}

/// Zero-admin Focus Shield: minimizes (or gently sends WM_CLOSE to) a blocked foreground window
/// ONLY after verifying its process still matches `expected_process` and is not a system process.
pub fn enforce_window_shield(expected_process: &str, close_app: bool) -> bool {
    let fg = window_in_use(unsafe { GetForegroundWindow() });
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
            put_away(fg);
        }
    }
    if let Some(work) = last_work_window().filter(|work| *work != fg) {
        bring_to_front(work);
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
    let mut hwnd = hwnd;
    // Windows does not always tell that a window came to the front. If it had to give the front back at once
    // some time before (another window went down to the taskbar and up again), its program still thinks that
    // it is in front, and the next time nothing is told. That it goes on top of the others always is.
    if event == EVENT_OBJECT_REORDER {
        let now = GetForegroundWindow();
        if id_object != OBJID_CLIENT || hwnd != GetDesktopWindow() || now.is_null() || FRONT.get() == now as isize {
            return;
        }
        hwnd = now;
    }
    if event != EVENT_OBJECT_NAMECHANGE {
        let now = GetForegroundWindow();
        FRONT.set(now as isize);
        remember_window_in_use(hwnd, now);
        hwnd = window_in_use(window_in_front(hwnd as isize, now as isize) as HWND);
        // Move the title hook to the app now in front. Done from the message loop, not here,
        // so a hook is never removed from inside a callback.
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        PostThreadMessageW(GetCurrentThreadId(), WM_APP_FOLLOW_TITLES, pid as usize, 0);
    }
    // For title changes (browser tabs), ignore non-foreground or child-element updates
    // (the app in front may have other windows, and its controls have names too).
    if event == EVENT_OBJECT_NAMECHANGE {
        if id_object != OBJID_WINDOW || id_child != 0 {
            return;
        }
        let fg = window_in_use(GetForegroundWindow());
        if fg.is_null() || fg != hwnd {
            return;
        }
    }

    if let Some(tx) = EVENT_TX.get() {
        let info = inspect_hwnd(hwnd);
        let _ = tx.send(info);
    }
}

/// A drag of one of our windows ended. Windows moves the pet by itself, so its page never hears that the
/// button came up.
unsafe extern "system" fn drag_end_proc(
    _hook: HWINEVENTHOOK,
    _event: u32,
    hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _event_time: u32,
) {
    if is_pet(hwnd) {
        give_back_keyboard();
    }
}

/// Listen to title changes of process `pid` only (none for pop_OUT itself or no window).
/// Runs on the window-hook thread.
unsafe fn follow_titles(foreground_pid: u32) {
    let want = title_watch_pid(foreground_pid, GetCurrentProcessId());
    TITLE_HOOK.with(|hook| {
        TITLE_PID.with(|followed| {
            if !hook.get().is_null() && Some(followed.get()) == want {
                return;
            }
            if !hook.get().is_null() {
                UnhookWinEvent(hook.get());
                hook.set(null_mut());
            }
            followed.set(0);
            if let Some(pid) = want {
                hook.set(SetWinEventHook(
                    EVENT_OBJECT_NAMECHANGE,
                    EVENT_OBJECT_NAMECHANGE,
                    null_mut(),
                    Some(win_event_proc),
                    pid,
                    0,
                    WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
                ));
                followed.set(pid);
            }
        });
    });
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
            while let Ok(info) = rx.recv() {
                if is_news(&info) {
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
            let order_hook = SetWinEventHook(
                EVENT_OBJECT_REORDER,
                EVENT_OBJECT_REORDER,
                null_mut(),
                Some(win_event_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT,
            );
            let drag_hook = SetWinEventHook(
                EVENT_SYSTEM_MOVESIZEEND,
                EVENT_SYSTEM_MOVESIZEEND,
                null_mut(),
                Some(drag_end_proc),
                GetCurrentProcessId(),
                0,
                WINEVENT_OUTOFCONTEXT,
            );
            let fg = GetForegroundWindow();
            FRONT.set(fg as isize);
            remember_window_in_use(fg, fg);
            if !fg.is_null() {
                let mut pid: u32 = 0;
                GetWindowThreadProcessId(fg, &mut pid);
                follow_titles(pid);
            }

            // Push initial active window immediately
            if let Some(tx) = EVENT_TX.get() {
                let _ = tx.send(inspect_hwnd(GetForegroundWindow()));
            }

            let mut msg: MSG = std::mem::zeroed();
            let mut look_again = 0;
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                if msg.hwnd.is_null() && msg.message == WM_APP_FOLLOW_TITLES {
                    follow_titles(msg.wParam as u32);
                    look_again = SetTimer(null_mut(), look_again, LOOK_AGAIN_MS, None);
                    continue;
                }
                if msg.message == WM_TIMER && look_again != 0 && msg.wParam == look_again {
                    KillTimer(null_mut(), look_again);
                    look_again = 0;
                    let now = GetForegroundWindow();
                    FRONT.set(now as isize);
                    remember_window_in_use(now, now);
                    let fg = window_in_use(now);
                    if !fg.is_null() {
                        follow_titles(window_pid(fg));
                        if let Some(tx) = EVENT_TX.get() {
                            let _ = tx.send(inspect_hwnd(fg));
                        }
                    }
                    continue;
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            for hook in [fg_hook, order_hook, drag_hook] {
                if !hook.is_null() {
                    UnhookWinEvent(hook);
                }
            }
            follow_titles(0);
        })
        .ok();
}

// ==================== SYSTEM NOTIFICATIONS ====================

type SystemCallback = Box<dyn Fn(SystemEvent) + Send + Sync>;
static SYSTEM_CB: OnceLock<SystemCallback> = OnceLock::new();
static SYSTEM_THREAD_ID: AtomicU32 = AtomicU32::new(0);
/// Set while the one-shot mouse hook is armed, so only the first real move reports a return.
static RETURN_ARMED: AtomicBool = AtomicBool::new(false);
const WM_APP_WATCH_RETURN: u32 = WM_APP + 1;
/// Posted to the system thread to (re)register the global shortcuts; wParam = MOD_* flags or 0.
const WM_APP_HOTKEYS: u32 = WM_APP + 3;
/// Where the system thread answers a shortcut change: a bit per hotkey Windows refused.
static HOTKEY_REPLY: Mutex<Option<mpsc::Sender<u32>>> = Mutex::new(None);

thread_local! {
    // Lives on the system-monitor thread, which installs and removes the hook.
    static RETURN_HOOK: Cell<HWINEVENTHOOK> = const { Cell::new(null_mut()) };
}

fn emit_system(ev: SystemEvent) {
    if let Some(cb) = SYSTEM_CB.get() {
        cb(ev);
    }
}

unsafe extern "system" fn system_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_QUERYENDSESSION => {
            // Shutdown or sign-out: the callback waits (briefly) for the UI to save the session.
            emit_system(SystemEvent::EndSession);
            return 1;
        }
        WM_POWERBROADCAST => {
            match wparam as u32 {
                PBT_APMSUSPEND => emit_system(SystemEvent::Suspend(now_millis())),
                PBT_APMRESUMEAUTOMATIC => emit_system(SystemEvent::Resume(now_millis())),
                _ => {}
            }
            return 1;
        }
        WM_DISPLAYCHANGE => {
            emit_system(SystemEvent::DisplayChanged);
            return 0;
        }
        WM_WTSSESSION_CHANGE => {
            if wparam as u32 == WTS_SESSION_UNLOCK {
                emit_system(SystemEvent::UserReturned);
            }
            return 0;
        }
        _ => {}
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

/// Install (or remove) the one-shot "mouse moved" hook. Runs on the system-monitor thread.
unsafe fn set_return_hook(on: bool) {
    RETURN_HOOK.with(|slot| {
        let cur = slot.get();
        if on {
            if cur.is_null() {
                slot.set(SetWinEventHook(
                    EVENT_OBJECT_LOCATIONCHANGE,
                    EVENT_OBJECT_LOCATIONCHANGE,
                    null_mut(),
                    Some(return_event_proc),
                    0,
                    0,
                    WINEVENT_OUTOFCONTEXT,
                ));
            }
            RETURN_ARMED.store(true, Ordering::SeqCst);
        } else {
            RETURN_ARMED.store(false, Ordering::SeqCst);
            if !cur.is_null() {
                UnhookWinEvent(cur);
                slot.set(null_mut());
            }
        }
    });
}

unsafe extern "system" fn return_event_proc(
    _hook: HWINEVENTHOOK,
    _event: u32,
    _hwnd: HWND,
    id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _event_time: u32,
) {
    // Only the mouse pointer: other objects move all the time (animations, video players).
    if id_object != OBJID_CURSOR {
        return;
    }
    // Programs can move the pointer too; only real input resets Windows' idle clock.
    if query_idle_seconds() > 1 {
        return;
    }
    if !RETURN_ARMED.swap(false, Ordering::SeqCst) {
        return;
    }
    // One-shot: remove the hook from the message loop rather than from inside its own callback.
    PostThreadMessageW(GetCurrentThreadId(), WM_APP_WATCH_RETURN, 0, 0);
    emit_system(SystemEvent::UserReturned);
}

/// Runs on the system thread: hotkeys belong to the thread that registers them, and WM_HOTKEY
/// arrives in its message queue. Returns a bit per hotkey that couldn't be registered.
unsafe fn apply_hotkeys(modifiers: u32) -> u32 {
    let mut failed = 0;
    for (i, (id, vk, _)) in crate::hotkeys::HOTKEYS.iter().enumerate() {
        UnregisterHotKey(null_mut(), *id);
        if modifiers != 0 && RegisterHotKey(null_mut(), *id, modifiers, *vk) == 0 {
            failed |= 1 << i;
        }
    }
    failed
}

/// Register the global shortcuts with these MOD_* flags (0 removes them). Returns a bit per
/// shortcut Windows refused, usually because another app already uses that combination.
pub fn set_hotkeys(modifiers: u32) -> u32 {
    let all = (1u32 << crate::hotkeys::HOTKEYS.len()) - 1;
    // Called once at startup, maybe before the system thread is up: give it a moment.
    let mut tid = SYSTEM_THREAD_ID.load(Ordering::SeqCst);
    for _ in 0..50 {
        if tid != 0 {
            break;
        }
        thread::sleep(Duration::from_millis(20));
        tid = SYSTEM_THREAD_ID.load(Ordering::SeqCst);
    }
    if tid == 0 {
        return if modifiers == 0 { 0 } else { all };
    }
    let (tx, rx) = mpsc::channel();
    if let Ok(mut reply) = HOTKEY_REPLY.lock() {
        *reply = Some(tx);
    }
    unsafe {
        PostThreadMessageW(tid, WM_APP_HOTKEYS, modifiers as usize, 0);
    }
    rx.recv_timeout(Duration::from_secs(2))
        .unwrap_or(if modifiers == 0 { 0 } else { all })
}

/// Start the hidden window that receives sleep/wake, shutdown and unlock notifications.
pub fn start_system_monitor<F>(on_event: F)
where
    F: Fn(SystemEvent) + Send + Sync + 'static,
{
    if SYSTEM_CB.set(Box::new(on_event)).is_err() {
        return;
    }
    thread::Builder::new()
        .name("pop-out-win-system".into())
        .spawn(|| unsafe {
            let class_name = to_wide_null("popOUTSystemMonitor");
            let instance = GetModuleHandleW(null());
            let wc = WNDCLASSW {
                lpfnWndProc: Some(system_wnd_proc),
                hInstance: instance,
                lpszClassName: class_name.as_ptr(),
                ..std::mem::zeroed()
            };
            RegisterClassW(&wc);
            // Never shown. A hidden top-level window (unlike a message-only one) receives the
            // broadcasts we need: sleep/wake and end-of-session.
            let hwnd = CreateWindowExW(
                0,
                class_name.as_ptr(),
                class_name.as_ptr(),
                WS_OVERLAPPED,
                0,
                0,
                0,
                0,
                null_mut(),
                null_mut(),
                instance,
                null(),
            );
            if !hwnd.is_null() {
                WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);
            }
            SYSTEM_THREAD_ID.store(GetCurrentThreadId(), Ordering::SeqCst);

            // Sleeps inside GetMessageW at 0% CPU until Windows sends something.
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
                if msg.hwnd.is_null() && msg.message == WM_APP_WATCH_RETURN {
                    set_return_hook(msg.wParam != 0);
                    continue;
                }
                if msg.hwnd.is_null() && msg.message == WM_APP_HOTKEYS {
                    let failed = apply_hotkeys(msg.wParam as u32);
                    if let Some(tx) = HOTKEY_REPLY.lock().ok().and_then(|mut r| r.take()) {
                        let _ = tx.send(failed);
                    }
                    continue;
                }
                if msg.message == WM_HOTKEY {
                    if let Some(action) = crate::hotkeys::action_for(msg.wParam as i32) {
                        emit_system(SystemEvent::Hotkey(action));
                    }
                    continue;
                }
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        })
        .ok();
}

/// Arm or disarm the one-shot "user is back" mouse hook (only wanted while a session is idle,
/// so nothing listens to mouse moves the rest of the time).
pub fn watch_user_return(enabled: bool) {
    let tid = SYSTEM_THREAD_ID.load(Ordering::SeqCst);
    if tid != 0 {
        unsafe {
            PostThreadMessageW(tid, WM_APP_WATCH_RETURN, usize::from(enabled), 0);
        }
    }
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

/// Twelve bytes, and an odd first one means off.
fn says_off(approved: &[u8]) -> bool {
    approved.first().is_some_and(|first| first & 1 == 1)
}

fn switched_off_in_windows() -> bool {
    let subkey = to_wide_null(RUN_APPROVED_SUBKEY);
    let val_name = to_wide_null(RUN_VALUE_NAME);
    let mut value = [0u8; 64];
    let mut size = value.len() as u32;
    unsafe {
        let mut hkey: HKEY = null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_QUERY_VALUE, &mut hkey)
            != ERROR_SUCCESS
        {
            return false;
        }
        let read = RegQueryValueExW(
            hkey,
            val_name.as_ptr(),
            null(),
            null_mut(),
            value.as_mut_ptr(),
            &mut size,
        );
        RegCloseKey(hkey);
        read == ERROR_SUCCESS && says_off(&value[..(size as usize).min(value.len())])
    }
}

/// The person wants it on again, here: what they said there no longer counts.
fn forget_switched_off() {
    let subkey = to_wide_null(RUN_APPROVED_SUBKEY);
    let val_name = to_wide_null(RUN_VALUE_NAME);
    unsafe {
        let mut hkey: HKEY = null_mut();
        if RegOpenKeyExW(HKEY_CURRENT_USER, subkey.as_ptr(), 0, KEY_SET_VALUE, &mut hkey)
            == ERROR_SUCCESS
        {
            let _ = RegDeleteValueW(hkey, val_name.as_ptr());
            RegCloseKey(hkey);
        }
    }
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
        q == ERROR_SUCCESS && size > 0 && !switched_off_in_windows()
    }
}

pub fn set_autostart(enabled: bool) -> bool {
    let subkey = to_wide_null(RUN_SUBKEY);
    let val_name = to_wide_null(RUN_VALUE_NAME);
    unsafe {
        let mut hkey: HKEY = null_mut();
        // Somebody new to this computer can have no such key yet: it is made when there is something
        // to write in it. If it is there, this only opens it.
        let status = if enabled {
            RegCreateKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                null(),
                REG_OPTION_NON_VOLATILE,
                KEY_SET_VALUE,
                null(),
                &mut hkey,
                null_mut(),
            )
        } else {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                0,
                KEY_SET_VALUE,
                &mut hkey,
            )
        };
        if status != ERROR_SUCCESS {
            return false;
        }

        if enabled {
            if let Ok(exe) = std::env::current_exe() {
                let command = super::autostart_command(&exe.to_string_lossy());
                let wide = to_wide_null(&command);
                let byte_len = (wide.len() * std::mem::size_of::<u16>()) as u32;
                let _ = RegSetValueExW(
                    hkey,
                    val_name.as_ptr(),
                    0,
                    REG_SZ,
                    wide.as_ptr() as *const u8,
                    byte_len,
                );
                forget_switched_off();
            }
        } else {
            let _ = RegDeleteValueW(hkey, val_name.as_ptr());
        }

        RegCloseKey(hkey);
        get_autostart()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_says_that_an_app_is_switched_off_with_an_odd_first_byte() {
        assert!(says_off(&[3, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]));
        assert!(!says_off(&[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
        assert!(!says_off(&[6, 0]));
        assert!(!says_off(&[]), "nobody ever touched it there");
    }
}
