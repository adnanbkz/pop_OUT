//! The message bus of the user's session (D-Bus), where the programs of a desktop talk to each
//! other on this computer: notifications, the panel, the screen saver, the end of the session, and a
//! second copy of pop_OUT.
//!
//! One thread has the connection, because some notification servers only answer to the one that
//! asked. It sleeps until a message comes or somebody of this program gives it a job.
use crate::hub::Hub;
use crate::notices::{answer, Server, Shown};
use crate::signals;
use crate::state::{BusCan, Lock};
use crate::{Event, Notice};
use dbus::arg::{PropMap, ReadAll, Variant};
use dbus::blocking::stdintf::org_freedesktop_dbus::{Properties, RequestNameReply};
use dbus::blocking::{BlockingSender as _, Connection};
use dbus::channel::{default_reply, BusType, Channel, Sender as _};
use dbus::message::MessageType;
use dbus::{Message, Path};
use std::io::{Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// The name version 0.3 had on the bus, and where it answered. This one has them too: while an old
/// copy is still open after an update, two would write the same files.
const NAME: &str = "io.github.adnanbkz.popout";
const PATH: &str = "/io/github/adnanbkz/popout";
const APPLICATION: &str = "org.freedesktop.Application";

const NOTIFICATIONS: &str = "org.freedesktop.Notifications";
const NOTIFICATIONS_PATH: &str = "/org/freedesktop/Notifications";
/// Every desktop with icons in its panel answers to this name, KDE or not.
const PANEL: &str = "org.kde.StatusNotifierWatcher";
const PANEL_PATH: &str = "/StatusNotifierWatcher";
/// GNOME and its relatives. On Wayland it is their only way to know about time away.
const IDLE: &str = "org.gnome.Mutter.IdleMonitor";
const IDLE_PATH: &str = "/org/gnome/Mutter/IdleMonitor/Core";
/// GNOME, MATE, Cinnamon and Budgie.
const SESSION: &str = "org.gnome.SessionManager";
const SESSION_PATH: &str = "/org/gnome/SessionManager";
const SESSION_CLIENT: &str = "org.gnome.SessionManager.ClientPrivate";
/// They say when they cover the screen. The name is also the one of their interface.
const SAVERS: [&str; 5] = [
    "org.freedesktop.ScreenSaver",
    "org.gnome.ScreenSaver",
    "org.cinnamon.ScreenSaver",
    "org.mate.ScreenSaver",
    "org.xfce.ScreenSaver",
];

/// How long the thread waits for another program, and how long the rest of pop_OUT waits for it.
const PATIENCE: Duration = Duration::from_secs(2);
const ANSWER: Duration = Duration::from_secs(1);

type Click = Box<dyn Fn(&str) + Send>;
type Job = Box<dyn FnOnce(&mut Listener) + Send>;

/// The connection [`claim`] made, waiting for its thread.
static FIRST: Mutex<Option<Connection>> = Mutex::new(None);

pub enum Copy {
    /// This is the only one.
    First,
    Second,
    NoBus,
}

/// Takes pop_OUT's name on the bus or, if another copy has it, asks that one to show its window.
pub fn claim(quiet: bool) -> Copy {
    let Some(conn) = connect() else {
        return Copy::NoBus;
    };
    match conn.request_name(NAME, false, false, true) {
        Ok(RequestNameReply::PrimaryOwner | RequestNameReply::AlreadyOwner) => {
            *crate::hub::lock(&FIRST) = Some(conn);
            Copy::First
        }
        Ok(RequestNameReply::Exists | RequestNameReply::InQueue) => {
            if !quiet {
                let _: Result<(), _> = conn.with_proxy(NAME, PATH, PATIENCE).method_call(
                    APPLICATION,
                    "Activate",
                    (PropMap::new(),),
                );
            }
            Copy::Second
        }
        Err(_) => Copy::NoBus,
    }
}

fn connect() -> Option<Connection> {
    let mut channel = Channel::get_private(BusType::Session).ok()?;
    channel.set_watch_enabled(true);
    Some(channel.into())
}

/// A notification from a program that does nothing else (see [`crate::leave_notice`]). `text` is
/// pop_OUT's own, with nothing in it that a server could read as a tag.
pub fn say_alone(text: &str) -> bool {
    // GNOME also looks for the app by this name, and would find it without the space at the end.
    let words = (
        "pop_OUT ",
        0u32,
        "pop-out-desktop",
        "pop_OUT",
        text,
        Vec::<&str>::new(),
        PropMap::new(),
        -1i32,
    );
    let said = connect().map(|conn| {
        conn.with_proxy(NOTIFICATIONS, NOTIFICATIONS_PATH, PATIENCE)
            .method_call::<(u32,), _, _, _>(NOTIFICATIONS, "Notify", words)
    });
    said.is_some_and(|answer| answer.is_ok())
}

/// How the rest of pop_OUT gives jobs to the thread.
pub struct SessionBus {
    jobs: Sender<Job>,
    bell: UnixStream,
}

impl SessionBus {
    /// Returns when the bus is lost, or at once if there is none.
    pub fn listen(hub: &'static Hub) {
        let first = crate::hub::lock(&FIRST).take();
        let Some(conn) = first.or_else(connect) else {
            return;
        };
        let Ok((bell, ear)) = UnixStream::pair() else {
            return;
        };
        if ear.set_nonblocking(true).is_err() || bell.set_nonblocking(true).is_err() {
            return;
        }
        let (jobs, orders) = mpsc::channel();
        let _ = hub.bus.set(SessionBus { jobs, bell });
        let mut listener = Listener {
            hub,
            conn,
            can: BusCan::default(),
            server: Server::default(),
            shown: Shown::default(),
            return_wanted: false,
            return_watch: None,
            client: None,
        };
        listener.start();
        listener.run(&orders, ear);
    }

    /// Gives a job and waits for its answer, `at_most` this long. None if it did not come; `undo` is
    /// then done with it when it does.
    fn ask<T: Send + 'static>(
        &self,
        at_most: Duration,
        job: impl FnOnce(&mut Listener) -> T + Send + 'static,
        undo: impl FnOnce(&mut Listener, T) + Send + 'static,
    ) -> Option<T> {
        let (tell, answer) = mpsc::channel();
        self.give(move |listener| {
            let done = job(listener);
            if let Err(mpsc::SendError(done)) = tell.send(done) {
                undo(listener, done);
            }
        });
        answer.recv_timeout(at_most).ok()
    }

    fn give(&self, job: impl FnOnce(&mut Listener) + Send + 'static) {
        if self.jobs.send(Box::new(job)).is_ok() {
            // If it does not fit, it is full of rings that were not heard yet: one is enough.
            let _ = (&self.bell).write(&[1]);
        }
    }

    pub fn show(&self, notice: &Notice, on_click: Click) -> bool {
        let notice = notice.clone();
        self.ask(
            ANSWER,
            move |listener| listener.show(&notice, on_click),
            // Too late: the pet has said it already.
            |listener, id| {
                if let Some(id) = id {
                    listener.close(id);
                }
            },
        )
        .flatten()
        .is_some()
    }

    pub fn remove(&self, tag: &str) {
        let tag = tag.to_string();
        self.give(move |listener| match listener.shown.with_tag(&tag) {
            0 => {}
            id => listener.close(id),
        });
    }

    /// Takes away every notification: nobody would hear their buttons any more.
    pub fn close_all(&self) {
        let close_all = |listener: &mut Listener| {
            for id in listener.shown.all() {
                listener.close(id);
            }
            listener.conn.channel().flush();
        };
        self.ask(Duration::from_millis(300), close_all, |_, ()| {});
    }

    pub fn idle_seconds(&self) -> Option<u64> {
        self.ask(ANSWER, |listener| listener.idle_seconds(), |_, _| {})?
    }

    pub fn watch_return(&self, on: bool) {
        self.give(move |listener| listener.watch_return(on));
    }

    /// "Do not disturb", where the notification server says it.
    pub fn is_quiet(&self) -> bool {
        let ask = |listener: &mut Listener| {
            listener.has_owner(NOTIFICATIONS)
                && listener
                    .conn
                    .with_proxy(NOTIFICATIONS, NOTIFICATIONS_PATH, ANSWER / 2)
                    .get(NOTIFICATIONS, "Inhibited")
                    .unwrap_or(false)
        };
        self.ask(ANSWER / 2, ask, |_, _| {}).unwrap_or(false)
    }

    /// Asks the file manager. False if there is none that answers; None if it is still thinking
    /// (starting one can take a while), and then `otherwise` is done if it ends in nothing.
    pub fn show_folder(&self, uri: String, otherwise: fn(&str)) -> Option<bool> {
        let asked = uri.clone();
        self.ask(
            ANSWER,
            move |listener| {
                let done: Result<(), _> = listener
                    .conn
                    .with_proxy(
                        "org.freedesktop.FileManager1",
                        "/org/freedesktop/FileManager1",
                        PATIENCE * 3,
                    )
                    .method_call(
                        "org.freedesktop.FileManager1",
                        "ShowFolders",
                        (vec![asked], ""),
                    );
                done.is_ok()
            },
            move |_, done| {
                if !done {
                    otherwise(&uri);
                }
            },
        )
    }
}

/// What the thread has.
struct Listener {
    hub: &'static Hub,
    conn: Connection,
    can: BusCan,
    server: Server,
    shown: Shown<Click>,
    /// Somebody waits for them to be back, whether Mutter can be asked for it now or not.
    return_wanted: bool,
    /// The number Mutter gave to "tell me when they are back".
    return_watch: Option<u32>,
    /// Where the session manager talks to us.
    client: Option<Path<'static>>,
}

impl Listener {
    fn start(&mut self) {
        // Listen first and ask later, so that a change in between is not missed.
        let who = [NOTIFICATIONS, PANEL, IDLE];
        let mut wanted: Vec<String> = who
            .iter()
            .map(|name| {
                format!("type='signal',sender='org.freedesktop.DBus',member='NameOwnerChanged',arg0='{name}'")
            })
            .collect();
        wanted.extend(
            [NOTIFICATIONS, PANEL, IDLE]
                .iter()
                .chain(&SAVERS)
                .map(|name| format!("type='signal',sender='{name}',interface='{name}'")),
        );
        for rule in &wanted {
            let _ = self.conn.add_match_no_cb(rule);
        }
        // A desktop that sees the screen itself is told by it; the others may be told by this one.
        self.can.idle = self.hub.desktop.wayland && self.has_owner(IDLE);
        self.can.autostart =
            !self.hub.desktop.starts_apps_at_sign_in() && self.systemd_starts_apps();
        self.ask_panel();
        // The next two may start other programs and take a while, and the app cannot wait long: with
        // this it knows at least whether its icon has a place.
        self.hub.set_part_of_bus(self.can);
        self.join_session();
        self.ask_server();
        self.hub.set_bus(self.can);
    }

    fn run(&mut self, orders: &Receiver<Job>, mut ear: UnixStream) {
        loop {
            // What a job or a message asks other programs can bring more messages in, and nothing
            // rings for those: go on until there is neither.
            loop {
                if let Ok(job) = orders.try_recv() {
                    job(self);
                } else if let Some(message) = self.conn.channel().pop_message() {
                    self.hear(&message);
                } else {
                    break;
                }
            }
            if !self.conn.channel().is_connected() {
                return;
            }
            let now = Instant::now();
            for id in self.shown.expired(now) {
                self.close(id);
            }
            self.sleep(&ear, self.shown.next(now));
            let mut rings = [0; 64];
            while ear.read(&mut rings).is_ok_and(|heard| heard == rings.len()) {}
            if self
                .conn
                .channel()
                .read_write(Some(Duration::ZERO))
                .is_err()
            {
                // What came before the end is still worth hearing.
                while let Some(message) = self.conn.channel().pop_message() {
                    self.hear(&message);
                }
                return;
            }
        }
    }

    /// Until the bus or the bell says something. `at_most` is only for a notification that has to go.
    fn sleep(&self, ear: &UnixStream, at_most: Option<Duration>) {
        let bus = self.conn.channel().watch();
        let wait = |fd, events| libc::pollfd {
            fd,
            events,
            revents: 0,
        };
        let write = if bus.write { libc::POLLOUT } else { 0 };
        let mut both = [
            wait(bus.fd, libc::POLLIN | write),
            wait(ear.as_raw_fd(), libc::POLLIN),
        ];
        // Rounded up, or it would wake a little early and find nothing to do.
        let at_most = at_most.map_or(-1, |time| {
            i32::try_from(time.as_millis() + 1).unwrap_or(i32::MAX)
        });
        // SAFETY: `both` is alive during the call, and its length is the one given.
        unsafe { libc::poll(both.as_mut_ptr(), both.len() as libc::nfds_t, at_most) };
    }

    // ---------- what is said to us ----------

    fn hear(&mut self, message: &Message) {
        let (Some(interface), Some(member)) = (message.interface(), message.member()) else {
            return;
        };
        if message.msg_type() == MessageType::MethodCall {
            if &*interface == APPLICATION && &*member == "Activate" {
                let _ = self.conn.send(message.method_return());
                self.hub.tell(Event::OpenedAgain);
            } else if let Some(reply) = default_reply(message) {
                let _ = self.conn.send(reply);
            }
            return;
        }
        if message.msg_type() != MessageType::Signal {
            return;
        }
        match (&*interface, &*member) {
            ("org.freedesktop.DBus", "NameOwnerChanged") => {
                match message.read3::<&str, &str, &str>() {
                    Ok((NOTIFICATIONS, before, now)) => {
                        self.shown.forget(before);
                        if now.is_empty() {
                            self.server_left();
                        } else {
                            self.ask_server();
                        }
                    }
                    Ok((PANEL, _, _)) => self.ask_panel(),
                    // pop_OUT can start with the session, before this part of GNOME.
                    Ok((IDLE, _, now)) => {
                        self.can.idle = self.hub.desktop.wayland && !now.is_empty();
                        // The one before took its watch along.
                        self.return_watch = None;
                        self.watch_return(self.return_wanted);
                    }
                    _ => return,
                }
                self.hub.set_bus(self.can);
            }
            (PANEL, "StatusNotifierHostRegistered" | "StatusNotifierHostUnregistered") => {
                self.ask_panel();
                self.hub.set_bus(self.can);
            }
            (NOTIFICATIONS, "ActionInvoked") => {
                if let Ok((id, pressed)) = message.read2::<u32, &str>() {
                    self.pressed(id, pressed);
                }
            }
            (NOTIFICATIONS, "NotificationClosed") => {
                if let Some(id) = message.get1() {
                    self.shown.take(id);
                }
            }
            (IDLE, "WatchFired") => {
                let fired: Option<u32> = message.get1();
                if fired.is_some() && fired == self.return_watch {
                    self.return_watch = None;
                    self.return_wanted = false;
                    self.hub.tell(Event::Returned);
                }
            }
            (SESSION_CLIENT, what) if message.path() == self.client => self.session_says(what),
            (saver, "ActiveChanged") if SAVERS.contains(&saver) => {
                if let Some(active) = message.get1() {
                    self.hub.set_locked(Lock::Saver, active);
                }
            }
            _ => {}
        }
    }

    // ---------- questions ----------

    fn call<R: ReadAll>(
        &self,
        (name, path): (&str, &str),
        interface: &str,
        method: &str,
        args: impl dbus::arg::AppendAll,
    ) -> Result<R, dbus::Error> {
        self.conn
            .with_proxy(name, path, PATIENCE)
            .method_call(interface, method, args)
    }

    /// Asked before anything else where asking would start the program.
    fn has_owner(&self, name: &str) -> bool {
        let bus = ("org.freedesktop.DBus", "/org/freedesktop/DBus");
        let answer = self.call::<(bool,)>(bus, "org.freedesktop.DBus", "NameHasOwner", (name,));
        answer.is_ok_and(|(has,)| has)
    }

    fn ask_server(&mut self) {
        // This one may start it: many desktops only do so with the first notification.
        let answer = self.call::<(Vec<String>,)>(
            (NOTIFICATIONS, NOTIFICATIONS_PATH),
            NOTIFICATIONS,
            "GetCapabilities",
            (),
        );
        self.can.notices = answer.is_ok();
        self.server = answer
            .map(|(capabilities,)| Server::of(&capabilities))
            .unwrap_or_default();
        self.can.buttons = self.server.buttons;
    }

    /// Some servers leave when they have nothing to show and are started again by the next one.
    /// Asking anything now would start it only for that, over and over.
    fn server_left(&mut self) {
        let bus = ("org.freedesktop.DBus", "/org/freedesktop/DBus");
        let comes_back = self
            .call::<(Vec<String>,)>(bus, "org.freedesktop.DBus", "ListActivatableNames", ())
            .is_ok_and(|(names,)| names.iter().any(|name| name == NOTIFICATIONS));
        if !comes_back {
            self.can.notices = false;
            self.can.buttons = false;
        }
    }

    fn ask_panel(&mut self) {
        self.can.panel = self.has_owner(PANEL)
            && self
                .conn
                .with_proxy(PANEL, PANEL_PATH, PATIENCE)
                .get(PANEL, "IsStatusNotifierHostRegistered")
                .unwrap_or(false);
    }

    /// Sway and others started by systemd leave the autostart folder to it.
    fn systemd_starts_apps(&self) -> bool {
        const SYSTEMD: &str = "org.freedesktop.systemd1";
        if !self.has_owner(SYSTEMD) {
            return false;
        }
        let unit = self.call::<(Path<'static>,)>(
            (SYSTEMD, "/org/freedesktop/systemd1"),
            "org.freedesktop.systemd1.Manager",
            "GetUnit",
            ("xdg-desktop-autostart.target",),
        );
        let Ok((unit,)) = unit else {
            return false;
        };
        self.conn
            .with_proxy(SYSTEMD, unit, PATIENCE)
            .get::<String>("org.freedesktop.systemd1.Unit", "ActiveState")
            .is_ok_and(|state| state == "active")
    }

    // ---------- the end of the session ----------

    /// Asks to be told before the session ends, on the desktops that ask first.
    fn join_session(&mut self) {
        if !self.has_owner(SESSION) {
            return;
        }
        let startup = std::env::var("DESKTOP_AUTOSTART_ID").unwrap_or_default();
        let joined = self.call::<(Path<'static>,)>(
            (SESSION, SESSION_PATH),
            SESSION,
            "RegisterClient",
            ("pop_OUT", startup),
        );
        if let Ok((client,)) = joined {
            let _ = self
                .conn
                .add_match_no_cb(&format!("type='signal',sender='{SESSION}',path='{client}'"));
            self.client = Some(client);
        }
    }

    fn session_says(&mut self, what: &str) {
        match what {
            // "Do you mind?" Never: what there is to save is saved in a moment.
            "QueryEndSession" => self.agree(),
            "EndSession" => {
                self.hub.end_session();
                self.agree();
            }
            "Stop" => {
                self.hub.end_session();
                for id in self.shown.all() {
                    self.close(id);
                }
                self.conn.channel().flush();
                signals::end_by(libc::SIGTERM);
            }
            _ => {}
        }
    }

    fn agree(&self) {
        if let Some(client) = &self.client {
            let _ = self.call::<()>(
                (SESSION, &client.to_string()),
                SESSION_CLIENT,
                "EndSessionResponse",
                (true, ""),
            );
        }
    }

    // ---------- time away (GNOME on Wayland) ----------

    fn idle_seconds(&self) -> Option<u64> {
        if !self.can.idle {
            return None;
        }
        let (ms,) = self
            .call::<(u64,)>((IDLE, IDLE_PATH), IDLE, "GetIdletime", ())
            .ok()?;
        Some(ms / 1000)
    }

    fn watch_return(&mut self, on: bool) {
        self.return_wanted = on;
        if !self.can.idle {
            return;
        }
        if let Some(old) = self.return_watch.take() {
            let _ = self.call::<()>((IDLE, IDLE_PATH), IDLE, "RemoveWatch", (old,));
        }
        if on {
            let watch = self.call::<(u32,)>((IDLE, IDLE_PATH), IDLE, "AddUserActiveWatch", ());
            self.return_watch = watch.ok().map(|(id,)| id);
        }
    }

    // ---------- notifications ----------

    fn show(&mut self, notice: &Notice, on_click: Click) -> Option<u32> {
        if !self.can.notices {
            return None;
        }
        let mut hints = PropMap::new();
        // The name and the icon of the installed app, and its own place in the list.
        hints.insert(
            "desktop-entry".into(),
            Variant(Box::new("pop_OUT".to_string())),
        );
        hints.insert("urgency".into(), Variant(Box::new(1u8)));
        if notice.silent {
            hints.insert("suppress-sound".into(), Variant(Box::new(true)));
        } else {
            hints.insert(
                "sound-name".into(),
                Variant(Box::new("message-new-instant".to_string())),
            );
        }
        let mut ask =
            Message::new_method_call(NOTIFICATIONS, NOTIFICATIONS_PATH, NOTIFICATIONS, "Notify")
                .ok()?;
        ask.append_all((
            "pop_OUT",
            self.shown.with_tag(&notice.tag),
            "pop-out-desktop",
            // The title is never read as tags.
            notice.title.replace('\0', ""),
            self.server.text(&notice.text),
            self.server.actions(&notice.buttons),
            hints,
            // How long it stays in sight is the user's choice, in their desktop.
            -1i32,
        ));
        let answer = self.conn.send_with_reply_and_block(ask, PATIENCE).ok()?;
        let id = answer.get1()?;
        let server = answer.sender().map(|name| name.to_string());
        self.shown.put(
            id,
            &server.unwrap_or_default(),
            notice,
            on_click,
            Instant::now(),
        );
        Some(id)
    }

    /// It does not wait for an answer: there is nothing to do if it was gone already.
    fn close(&mut self, id: u32) {
        self.shown.take(id);
        let close = Message::new_method_call(
            NOTIFICATIONS,
            NOTIFICATIONS_PATH,
            NOTIFICATIONS,
            "CloseNotification",
        );
        if let Ok(mut close) = close {
            close.set_no_reply(true);
            close.set_auto_start(false);
            let _ = self.conn.send(close.append1(id));
        }
    }

    fn pressed(&mut self, id: u32, pressed: &str) {
        let Some(on_click) = self.shown.take(id) else {
            return;
        };
        self.close(id);
        let pressed = answer(pressed).to_string();
        // Somewhere else: it can wait for the window, and the window may be waiting for this thread.
        std::thread::spawn(move || on_click(&pressed));
    }
}
