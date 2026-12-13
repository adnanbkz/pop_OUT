//! What pop_OUT keeps between launches: settings, the session in progress and today's focus
//! total, each as a small JSON file in the app's data folder.
//!
//! The web view's localStorage is not used because WebKitGTK writes it through an SQLite journal
//! (a "-wal" file) that keeps old values, such as an ended session's task name, until pop_OUT
//! closes. Here a delete removes the file at once and a save replaces the whole file.

use std::{
    collections::BTreeMap,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

/// The only files the window can read or write.
const NAMES: [&str; 3] = ["settings", "session", "today"];
/// Far more than pop_OUT ever saves (12 presets with their app lists), so a bug can't fill the disk.
const MAX_BYTES: usize = 1 << 20;

/// One save at a time, so a delete can't land before the save it follows.
#[derive(Default)]
pub struct Store(Mutex<()>);

fn file(dir: &Path, name: &str) -> io::Result<PathBuf> {
    if NAMES.contains(&name) {
        Ok(dir.join(format!("{name}.json")))
    } else {
        Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "not a pop_OUT file",
        ))
    }
}

/// Where a save is written before it replaces the file.
fn temp(path: &Path) -> PathBuf {
    path.with_extension("json.tmp")
}

fn remove(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        other => other,
    }
}

/// The saved text of one file, or None when there is none.
pub fn read(dir: &Path, name: &str) -> io::Result<Option<String>> {
    let path = file(dir, name)?;
    // A save cut short by a crash leaves its temp file behind; it may hold an old session.
    remove(&temp(&path))?;
    match fs::read_to_string(&path) {
        Ok(text) if text.len() <= MAX_BYTES => Ok(Some(text)),
        Ok(_) => Ok(None),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Saves a file, or deletes it when `value` is None.
pub fn write(dir: &Path, name: &str, value: Option<&str>) -> io::Result<()> {
    let path = file(dir, name)?;
    let temp = temp(&path);
    let Some(value) = value else {
        remove(&temp)?;
        return remove(&path);
    };
    if value.len() > MAX_BYTES {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "too large"));
    }
    create_private_dir(dir)?;
    // Write a new file and rename it over the old one: a crash never leaves half a file, and the
    // old contents leave with the old file instead of staying behind in a backup.
    let result = write_new(&temp, value).and_then(|()| fs::rename(&temp, &path));
    if result.is_err() {
        let _ = remove(&temp);
    }
    result
}

fn write_new(path: &Path, value: &str) -> io::Result<()> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    // Only you can read it, even where other users can open your home folder.
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let mut out = options.open(path)?;
    out.write_all(value.as_bytes())?;
    // On disk before the rename, so a power cut leaves the old file or the new one, never an
    // empty one.
    out.sync_all()
}

fn create_private_dir(dir: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(dir)
}

/// The folder WebKitGTK and Tauri use for this app: $XDG_DATA_HOME, or ~/.local/share, plus the
/// app's identifier. Read from the environment because it's needed before Tauri starts.
pub fn data_folder(var: impl Fn(&str) -> Option<String>, identifier: &str) -> Option<PathBuf> {
    crate::apps::data_home(var).map(|base| base.join(identifier))
}

/// Builds before these files kept everything in the web view's localStorage. The window moves
/// that data here once (see store.mjs); after that, the old copy is only a stale duplicate that
/// can hold ended sessions, so it is deleted before the web view opens it.
/// Returns whether there was one to delete.
pub fn remove_old_web_storage(dir: &Path) -> io::Result<bool> {
    let moved = NAMES
        .iter()
        .any(|name| dir.join(format!("{name}.json")).exists());
    if !moved {
        return Ok(false);
    }
    match fs::remove_dir_all(dir.join("localstorage")) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error),
    }
}

fn app_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}

/// Every saved file, by name. Missing or unreadable files are left out.
#[tauri::command]
pub async fn load_state(app: AppHandle) -> BTreeMap<&'static str, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(dir) = app_dir(&app) else {
            return BTreeMap::new();
        };
        let store = app.state::<Store>();
        let _one_at_a_time = store.0.lock().unwrap();
        NAMES
            .into_iter()
            .filter_map(|name| read(&dir, name).ok().flatten().map(|text| (name, text)))
            .collect()
    })
    .await
    .unwrap_or_default()
}

/// Saves one file, or deletes it when `value` is null.
#[tauri::command]
pub async fn save_state(app: AppHandle, name: String, value: Option<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = app_dir(&app)?;
        let store = app.state::<Store>();
        let _one_at_a_time = store.0.lock().unwrap();
        write(&dir, &name, value.as_deref()).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A fresh, empty folder for one test.
    fn folder(test: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pop-out-store-{}-{test}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    /// Every file in the folder, and its subfolders, that contains `marker`.
    fn files_with(dir: &Path, marker: &str) -> Vec<PathBuf> {
        let mut found = Vec::new();
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                found.extend(files_with(&path, marker));
            } else if String::from_utf8_lossy(&fs::read(&path).unwrap()).contains(marker) {
                found.push(path);
            }
        }
        found
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn a_saved_file_reads_back_and_only_its_owner_can_open_it() {
        let dir = folder("roundtrip").join("io.github.adnanbkz.popout");
        assert_eq!(read(&dir, "settings").unwrap(), None);
        write(&dir, "settings", Some(r#"{"minutes":45}"#)).unwrap();
        assert_eq!(
            read(&dir, "settings").unwrap().as_deref(),
            Some(r#"{"minutes":45}"#)
        );
        assert_eq!(names(&dir), ["settings.json"]);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode(&dir.join("settings.json")), 0o600);
            assert_eq!(mode(&dir), 0o700);
        }
        fs::remove_dir_all(dir.parent().unwrap()).unwrap();
    }

    #[test]
    fn an_ended_session_leaves_no_copy_on_disk() {
        let dir = folder("ended");
        let session = |minutes: u32| {
            format!(
                r#"{{"task":"ZQXSECRETTASK","remainingMs":{}}}"#,
                minutes * 60_000
            )
        };
        for minutes in [25, 24, 23] {
            write(&dir, "session", Some(&session(minutes))).unwrap();
        }
        write(&dir, "today", Some(r#"{"day":"2026-12-13","ms":60000}"#)).unwrap();
        assert_eq!(
            files_with(&dir, "ZQXSECRETTASK"),
            [dir.join("session.json")]
        );
        write(&dir, "session", None).unwrap();
        assert_eq!(read(&dir, "session").unwrap(), None);
        assert!(files_with(&dir, "ZQXSECRETTASK").is_empty());
        assert_eq!(names(&dir), ["today.json"]);
        // Deleting what is already gone is fine: ending a session twice must not fail.
        write(&dir, "session", None).unwrap();
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_save_replaces_the_old_contents_everywhere() {
        let dir = folder("replace");
        write(
            &dir,
            "settings",
            Some(r#"{"presets":[{"id":"preset-1","name":"ZQXPRESETNAME"}]}"#),
        )
        .unwrap();
        write(
            &dir,
            "settings",
            Some(r#"{"presets":[{"id":"work","name":""}]}"#),
        )
        .unwrap();
        assert!(files_with(&dir, "ZQXPRESETNAME").is_empty());
        assert_eq!(names(&dir), ["settings.json"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_save_cut_short_is_cleaned_up_and_the_last_good_file_kept() {
        let dir = folder("crash");
        write(&dir, "session", Some("good")).unwrap();
        // A crash between writing the temp file and renaming it.
        fs::write(dir.join("session.json.tmp"), "ZQXSECRETTASK").unwrap();
        assert_eq!(read(&dir, "session").unwrap().as_deref(), Some("good"));
        assert!(files_with(&dir, "ZQXSECRETTASK").is_empty());
        // Deleting the session also deletes a leftover temp file.
        fs::write(dir.join("session.json.tmp"), "ZQXSECRETTASK").unwrap();
        write(&dir, "session", None).unwrap();
        assert!(names(&dir).is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_window_can_only_touch_its_own_files() {
        let dir = folder("names");
        for name in [
            "../settings",
            "settings.json",
            "/etc/passwd",
            "",
            "Settings",
            "localstorage",
        ] {
            assert_eq!(
                write(&dir, name, Some("{}")).unwrap_err().kind(),
                io::ErrorKind::InvalidInput,
                "{name}"
            );
            assert_eq!(
                write(&dir, name, None).unwrap_err().kind(),
                io::ErrorKind::InvalidInput,
                "{name}"
            );
            assert!(read(&dir, name).is_err(), "{name}");
        }
        assert!(!dir.exists());
    }

    #[test]
    fn an_oversized_save_is_refused_and_the_old_file_kept() {
        let dir = folder("size");
        write(&dir, "settings", Some("{}")).unwrap();
        let huge = "x".repeat(MAX_BYTES + 1);
        assert!(write(&dir, "settings", Some(&huge)).is_err());
        assert_eq!(read(&dir, "settings").unwrap().as_deref(), Some("{}"));
        fs::write(dir.join("settings.json"), &huge).unwrap();
        assert_eq!(read(&dir, "settings").unwrap(), None);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_data_folder_follows_xdg_data_home_then_home() {
        let env = |pairs: &'static [(&'static str, &'static str)]| {
            move |name: &str| {
                pairs
                    .iter()
                    .find(|(key, _)| *key == name)
                    .map(|(_, value)| value.to_string())
            }
        };
        let id = "io.github.adnanbkz.popout";
        assert_eq!(
            data_folder(
                env(&[("XDG_DATA_HOME", "/data"), ("HOME", "/home/ana")]),
                id
            ),
            Some(PathBuf::from("/data/io.github.adnanbkz.popout"))
        );
        // The XDG spec says a relative XDG_DATA_HOME is ignored.
        assert_eq!(
            data_folder(env(&[("XDG_DATA_HOME", "data"), ("HOME", "/home/ana")]), id),
            Some(PathBuf::from(
                "/home/ana/.local/share/io.github.adnanbkz.popout"
            ))
        );
        assert_eq!(
            data_folder(env(&[("HOME", "/home/ana")]), id),
            Some(PathBuf::from(
                "/home/ana/.local/share/io.github.adnanbkz.popout"
            ))
        );
        assert_eq!(data_folder(env(&[("HOME", "")]), id), None);
        assert_eq!(data_folder(env(&[("HOME", "ana")]), id), None);
        assert_eq!(data_folder(env(&[]), id), None);
    }

    #[test]
    fn the_old_web_storage_goes_only_once_its_data_has_moved() {
        let dir = folder("legacy");
        let old = dir.join("localstorage");
        fs::create_dir_all(&old).unwrap();
        fs::write(
            old.join("tauri_localhost_0.localstorage-wal"),
            "ZQXSECRETTASK",
        )
        .unwrap();
        // Not moved yet: the window still has to read it.
        assert!(!remove_old_web_storage(&dir).unwrap());
        assert!(old.exists());
        write(&dir, "today", Some(r#"{"day":"2026-12-13","ms":1}"#)).unwrap();
        assert!(remove_old_web_storage(&dir).unwrap());
        assert!(!old.exists());
        assert!(files_with(&dir, "ZQXSECRETTASK").is_empty());
        assert!(!remove_old_web_storage(&dir).unwrap());
        assert!(!remove_old_web_storage(&folder("legacy-missing")).unwrap());
        fs::remove_dir_all(dir).unwrap();
    }
}
