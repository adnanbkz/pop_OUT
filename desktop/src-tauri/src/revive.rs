// The process that draws a window can end while pop_OUT goes on: a crash of the web view, or a computer
// short of memory. pop_OUT stays open for days, so it has to come back without anybody's help. Each
// system tells it (watch_pages in platform/, and Tauri itself on a Mac); what to do is decided here, the
// same way for the three.
//
// The page that comes back starts like after any other cut: it reads the last save of the session and
// goes on with the rules of restore_session (popout-core). What came after that save is lost, and none is
// made up. When nothing happens in a session, pop_OUT looks (and saves) only as often as it has to see that
// somebody is still there: that is the time away of the settings, five minutes if nobody changed it.
use crate::notify::{Notice, LAST_WORDS};
use crate::overlay::{self, OverlayState};
use crate::{lifecycle, platform, storage, AppPrefs};
use serde::{Deserialize, Serialize};
use std::sync::{atomic::Ordering, Mutex};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Url, WebviewUrl};

/// What ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Death {
    /// The process of one window: the window is still there, with nothing in it.
    Page,
    /// The process behind all of them (Windows): this pop_OUT cannot draw any window again.
    Browser,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Cure {
    /// pop_OUT is closing, or the computer is: nothing comes back to life.
    Nothing,
    LoadAgain,
    StartAgain,
    GiveUp,
}

/// What breaks each time it is mended stays broken: it comes back this many times...
const TRIES: usize = 3;
/// ...within this long, in milliseconds.
const A_WHILE: u64 = 10 * 60 * 1000;

/// `lately`: how many times it died in the last while, without this one.
fn cure_for(death: Death, lately: usize, closing: bool) -> Cure {
    match death {
        _ if closing => Cure::Nothing,
        _ if lately >= TRIES => Cure::GiveUp,
        Death::Page => Cure::LoadAgain,
        Death::Browser => Cure::StartAgain,
    }
}

/// When one process draws both windows, nobody can tell which of the two pages ended it. So the last time the
/// main window tries without the pet, before pop_OUT gives up and closes.
fn pet_comes_too(lately: usize) -> bool {
    lately + 1 < TRIES
}

/// Notes one more death at `now` and forgets the old ones. Returns how many there were lately.
fn note_death(deaths: &mut Vec<u64>, now: u64) -> usize {
    deaths.retain(|at| now.abs_diff(*at) < A_WHILE);
    deaths.push(now);
    deaths.len() - 1
}

/// When each window died, in milliseconds. The end of the browser counts as one of the main window.
#[derive(Default)]
pub struct Deaths {
    main: Vec<u64>,
    pet: Vec<u64>,
}

/// The process that draws `window` ended. The system may still be in the middle of telling it, and it
/// must not be asked for anything until it has finished: the rest is done on a thread of its own.
pub fn window_died(app: &AppHandle, window: &str, death: Death) {
    let app = app.clone();
    let is_pet = window == "overlay" && death == Death::Page;
    // One process drew both windows: the main one is told of the same end, and brings the pet with it.
    if is_pet && platform::pet_shares_process() {
        return;
    }
    std::thread::spawn(move || if is_pet { mend_pet(&app) } else { mend_main(&app, death) });
}

fn mend_main(app: &AppHandle, death: Death) {
    // Windows may be asking for permission to change the network block. The page that comes back has to
    // see how that ended, or it would ask again, or leave a block on that it knows nothing about.
    platform::shield::wait_for_change();
    let deaths = app.state::<Mutex<Deaths>>();
    // Kept until the end: both windows tell that the browser ended, and the app starts again once.
    let mut deaths = deaths.lock().unwrap_or_else(|e| e.into_inner());
    let lately = note_death(&mut deaths.main, platform::now_millis());
    let cure = cure_for(death, lately, lifecycle::is_closing(app));
    if cure == Cure::Nothing {
        return;
    }
    let takes_the_pet = platform::pet_shares_process();
    // What the pet or a notification asked, the page that asked it is not there to hear the answer.
    let pet = app.state::<Mutex<OverlayState>>();
    if takes_the_pet {
        // Its page ended too: it is at home at once, with nobody to draw the walk.
        overlay::page_died(app, &pet, false);
    } else {
        let _ = overlay::dismiss_bubble(app, &pet, None);
    }
    let app_id = &app.config().identifier;
    for tag in ["nudge", "news"] {
        platform::remove_notice(app_id, tag);
    }
    match cure {
        Cure::Nothing => {}
        Cure::LoadAgain => {
            load_again(app, "main");
            // In this order: the new window of the pet goes to the process that this has just started.
            if takes_the_pet {
                bring_the_pet_along(app, pet_comes_too(lately));
            }
        }
        Cure::StartAgain => {
            lifecycle::close_at_once(app);
            let note = Comeback { deaths: deaths.main.clone(), window: MainWindow::now(app) };
            if let Ok(note) = serde_json::to_string(&note) {
                std::env::set_var(NOTE, note);
            }
            app.request_restart();
        }
        // Without its page nobody counts the session, and the pet would say what is no longer true. So
        // it says why and closes, the way Quit does it (the network block goes too). The session stays
        // saved for the next start.
        Cure::GiveUp => {
            let language = app.path().app_data_dir().ok().and_then(|dir| storage::saved_language(&dir));
            let notice = Notice {
                tag: LAST_WORDS.into(),
                title: "pop_OUT".into(),
                text: goodbye(language.as_deref()).into(),
                buttons: Vec::new(),
                silent: false,
            };
            platform::show_notice(app_id, &notice, |_| {});
            lifecycle::request_graceful_exit(app);
        }
    }
}

fn mend_pet(app: &AppHandle) {
    let deaths = app.state::<Mutex<Deaths>>();
    let mut deaths = deaths.lock().unwrap_or_else(|e| e.into_inner());
    let lately = note_death(&mut deaths.pet, platform::now_millis());
    let cure = cure_for(Death::Page, lately, lifecycle::is_closing(app));
    if cure == Cure::Nothing {
        return;
    }
    if cure == Cure::GiveUp {
        give_up_the_pet(app);
    } else {
        overlay::page_died(app, &app.state::<Mutex<OverlayState>>(), false);
        load_again(app, "overlay");
    }
}

/// The pet goes on in the process that draws the main window. Loaded again like that one, it would have a
/// process of its own; and two that begin to draw at once wait for each other now and then, and the pet's
/// window came back empty (see `page_beside` in crates/popout-macos). A page only gets its process when it
/// is made: so the window is another one, in the same place.
fn bring_the_pet_along(app: &AppHandle, it_comes: bool) {
    let opened = it_comes && platform::open_pet_again(app);
    // Somebody may have chosen Quit meanwhile, and that hides the pet.
    if lifecycle::is_closing(app) {
        return;
    }
    if opened {
        overlay::window_opened(app, &app.state::<Mutex<OverlayState>>());
    } else {
        give_up_the_pet(app);
    }
}

/// As on a desktop where it cannot float: it stays in the main window, which says why.
fn give_up_the_pet(app: &AppHandle) {
    platform::pet_failed();
    overlay::page_died(app, &app.state::<Mutex<OverlayState>>(), true);
    let _ = app.emit_to("main", "platform-changed", platform::info());
}

/// The window itself has not changed: it stays where it is, on screen or hidden.
fn load_again(app: &AppHandle, window: &str) {
    let Some(page) = app.get_webview_window(window) else {
        return;
    };
    // `tauri dev` gives the pages out from somewhere else.
    let address = if cfg!(windows) || tauri::is_dev() { None } else { address_of(app.config(), window) };
    let _ = match address {
        Some(address) => page.navigate(address),
        None => page.reload(),
    };
}

/// Where Tauri put the page of a window, on a Mac and on Linux. There the page is asked for as the first time: if
/// its process ended before it had come, as while pop_OUT starts, WebKit has none to `reload`, and the window
/// stayed empty for good.
fn address_of(config: &tauri::Config, window: &str) -> Option<Url> {
    let WebviewUrl::App(page) = &config.app.windows.iter().find(|one| one.label == window)?.url else {
        return None;
    };
    let home = Url::parse("tauri://localhost/").ok()?;
    match page.to_str()? {
        "index.html" => Some(home),
        page => home.join(page).ok(),
    }
}

/// Said by the system when pop_OUT gives up: its own window cannot say anything any more.
fn goodbye(language: Option<&str>) -> &'static str {
    match language {
        Some("es") => "Mi ventana ha dejado de funcionar varias veces seguidas y pop_OUT se ha cerrado. Lo que llevabas está guardado, salvo quizá los últimos minutos: abre pop_OUT otra vez para seguir.",
        Some("fr") => "Ma fenêtre s’est arrêtée plusieurs fois de suite et pop_OUT s’est fermé. Ce que tu avais fait est enregistré, sauf peut-être les dernières minutes : rouvre pop_OUT pour continuer.",
        Some("zh") => "我的窗口连续几次停止工作，pop_OUT 已经关闭。你的进度已经保存，可能只缺最后一小段：重新打开 pop_OUT 就能继续。",
        Some("ar") => "توقفت نافذتي عن العمل عدة مرات متتالية، فأُغلق pop_OUT. ما أنجزته محفوظ، ربما باستثناء الدقائق الأخيرة: افتح pop_OUT من جديد للمتابعة.",
        _ => "My window stopped working several times in a row, so pop_OUT has closed. What you had done is saved, except perhaps the last minutes: open pop_OUT again to carry on.",
    }
}

// ---------- Starting again ----------

/// Where the pop_OUT that ends leaves a note for the one it starts. Only that one can see it.
const NOTE: &str = "POP_OUT_COMES_BACK";

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Comeback {
    /// If not, an app that dies at each start would start again for ever.
    deaths: Vec<u64>,
    window: Option<MainWindow>,
}

impl Comeback {
    /// The note, if pop_OUT started again on its own.
    pub fn read() -> Self {
        let note = std::env::var(NOTE).unwrap_or_default();
        std::env::remove_var(NOTE);
        serde_json::from_str(&note).unwrap_or_default()
    }

    pub fn deaths(&self) -> Deaths {
        Deaths { main: self.deaths.clone(), pet: Vec::new() }
    }

    /// The two things the page asks about its window. It can ask before the window is put back.
    pub fn hidden(&self) -> bool {
        self.window.as_ref().is_some_and(|was| was.hidden)
    }

    pub fn compact(&self) -> bool {
        self.window.as_ref().is_some_and(|was| was.compact)
    }

    /// Puts the main window as it was. False when this is a start like any other.
    pub fn put_window_back(&self, app: &AppHandle) -> bool {
        let Some(was) = &self.window else {
            return false;
        };
        was.put_back(app);
        true
    }
}

/// How the main window was.
#[derive(Debug, PartialEq, Serialize, Deserialize)]
struct MainWindow {
    hidden: bool,
    minimized: bool,
    maximized: bool,
    compact: bool,
    /// Position and size in pixels of the screen, if it is neither minimized nor maximized.
    place: Option<(i32, i32, u32, u32)>,
    /// If it is, where it goes from there (see `platform::place_behind`).
    behind: Option<[i32; 4]>,
}

impl MainWindow {
    fn now(app: &AppHandle) -> Option<Self> {
        let window = app.get_webview_window("main")?;
        let minimized = window.is_minimized().unwrap_or(false);
        let maximized = window.is_maximized().unwrap_or(false);
        let is_free = !minimized && !maximized;
        let place = window.outer_position().ok().zip(window.inner_size().ok());
        Some(Self {
            hidden: !window.is_visible().unwrap_or(true),
            minimized,
            maximized,
            compact: app.state::<AppPrefs>().compact.load(Ordering::Relaxed),
            place: place.filter(|_| is_free).map(|(at, size)| (at.x, at.y, size.width, size.height)),
            behind: if is_free { None } else { platform::place_behind(&window) },
        })
    }

    fn put_back(&self, app: &AppHandle) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        if self.compact {
            let _ = crate::set_compact_mode(app.clone(), true);
        }
        if let Some((x, y, width, height)) = self.place {
            // Moved first: a screen with another scale changes the size.
            let _ = window.set_position(PhysicalPosition { x, y });
            let _ = window.set_size(PhysicalSize { width, height });
        }
        if let Some(place) = self.behind {
            platform::put_behind(&window, place);
        }
        if self.maximized {
            let _ = window.maximize();
        }
        if self.hidden {
            return;
        }
        // Nobody asked for it now: whoever is typing somewhere else goes on typing there.
        platform::keep_keyboard(|| {
            if self.minimized {
                let _ = window.minimize();
            }
            // Also when it is minimized: its button in the taskbar is only there for a window that is shown.
            let _ = window.show();
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_dead_page_is_loaded_again_and_without_its_browser_the_app_starts_again() {
        for lately in 0..TRIES {
            assert_eq!(cure_for(Death::Page, lately, false), Cure::LoadAgain);
            assert_eq!(cure_for(Death::Browser, lately, false), Cure::StartAgain);
        }
    }

    #[test]
    fn what_dies_again_and_again_is_left() {
        for death in [Death::Page, Death::Browser] {
            assert_eq!(cure_for(death, TRIES, false), Cure::GiveUp);
            assert_eq!(cure_for(death, TRIES + 5, false), Cure::GiveUp);
        }
    }

    #[test]
    fn a_pet_that_shares_the_process_is_left_out_the_last_time() {
        let comes: Vec<bool> = (0..=TRIES)
            .filter(|lately| cure_for(Death::Page, *lately, false) == Cure::LoadAgain)
            .map(pet_comes_too)
            .collect();
        assert_eq!(comes, [true, true, false], "if it was the pet, the main window goes on");
    }

    #[test]
    fn a_page_is_asked_for_where_tauri_put_it() {
        let config: tauri::Config = serde_json::from_str(include_str!("../tauri.conf.json")).expect("the settings of Tauri");
        let address = |window| address_of(&config, window).map(String::from);
        assert_eq!(address("main").as_deref(), Some("tauri://localhost/"));
        assert_eq!(address("overlay").as_deref(), Some("tauri://localhost/overlay.html"));
        assert_eq!(address("another"), None);
    }

    #[test]
    fn nothing_comes_back_to_life_while_closing() {
        for death in [Death::Page, Death::Browser] {
            for lately in [0, TRIES] {
                assert_eq!(cure_for(death, lately, true), Cure::Nothing);
            }
        }
    }

    #[test]
    fn only_the_deaths_of_the_last_while_count() {
        let mut deaths = Vec::new();
        let start = 1_000_000_000;
        assert_eq!(note_death(&mut deaths, start), 0);
        assert_eq!(note_death(&mut deaths, start + 1000), 1);
        assert_eq!(note_death(&mut deaths, start + A_WHILE - 1), 2);
        // The first two are old by now.
        assert_eq!(note_death(&mut deaths, start + A_WHILE + 1000), 1);
        assert_eq!(deaths.len(), 2, "and are not kept");
        // Somebody put the clock back: what is noted for later than now is not recent for ever.
        assert_eq!(note_death(&mut deaths, start - 2 * A_WHILE), 0);
    }

    #[test]
    fn a_page_that_dies_at_once_each_time_is_loaded_three_times() {
        let mut deaths = Vec::new();
        let cures: Vec<Cure> = (0..5)
            .map(|second| cure_for(Death::Page, note_death(&mut deaths, 1_000_000 + second * 1000), false))
            .collect();
        assert_eq!(cures, [Cure::LoadAgain, Cure::LoadAgain, Cure::LoadAgain, Cure::GiveUp, Cure::GiveUp]);
    }

    #[test]
    fn the_app_that_starts_again_knows_how_often_and_how_the_window_was() {
        let usual = Comeback::read();
        assert_eq!(usual, Comeback::default(), "a start like any other");
        assert!(!usual.hidden() && !usual.compact());
        let window = MainWindow { hidden: true, minimized: false, maximized: false, compact: true, place: Some((-1200, 40, 940, 680)), behind: None };
        let note = Comeback { deaths: vec![1, 2, 3], window: Some(window) };
        std::env::set_var(NOTE, serde_json::to_string(&note).unwrap());
        assert_eq!(Comeback::read(), note);
        assert_eq!(note.deaths().main, [1, 2, 3], "so it gives up when the next one is one too many");
        assert_eq!(Comeback::read(), Comeback::default(), "read once: what it starts does not get it");
    }

    #[test]
    fn it_says_goodbye_in_every_language_of_the_app() {
        let all: std::collections::HashSet<_> = [None, Some("es"), Some("fr"), Some("zh"), Some("ar")].map(goodbye).into();
        assert_eq!(all.len(), 5);
        assert!(all.iter().all(|words| words.contains("pop_OUT")));
        // On Linux it goes as it is, to a server that may read these as the start of a tag.
        assert!(!all.iter().any(|words| words.contains(['<', '&'])));
        assert_eq!(goodbye(Some("de")), goodbye(None));
    }
}
