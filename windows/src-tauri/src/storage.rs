// Atomic local JSON state storage inside %APPDATA%/io.github.adnanbkz.popout/.
// Nothing ever leaves this PC.
//
// Crash safety:
// - Each save goes to a temp file that is flushed to disk (sync_all) before it replaces
//   state.json, so a power cut can't leave a half-written or empty state.json behind.
// - The previous good state.json is kept as state.json.bak. If state.json can't be read
//   as JSON, it is moved aside as state.corrupt-<time>.json (never silently overwritten)
//   and the backup is used instead.
use serde::Serialize;
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

const STATE_FILE: &str = "state.json";
const BACKUP_FILE: &str = "state.json.bak";
/// The running focus session lives in its own small file, so its frequent checkpoints never
/// rewrite state.json (which can hold large custom pet images).
const SESSION_FILE: &str = "session.json";

/// What load_state hands to the UI. `recovery` tells it to show a notice:
/// "restoredBackup" (state.json was damaged, the last good copy was loaded) or
/// "reset" (nothing usable was found, defaults are used; the damaged file was kept aside).
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LoadedState {
    pub json: Option<String>,
    pub recovery: Option<String>,
}

pub fn state_path(dir: &Path) -> PathBuf {
    dir.join(STATE_FILE)
}

fn is_valid_state(text: &str) -> bool {
    matches!(
        serde_json::from_str::<serde_json::Value>(text),
        Ok(serde_json::Value::Object(_))
    )
}

fn read_valid(path: &Path) -> Option<String> {
    fs::read_to_string(path).ok().filter(|t| is_valid_state(t))
}

/// Move a damaged state.json out of the way so the next save can't destroy it.
fn set_aside_corrupt(dir: &Path) {
    let stamp = crate::platform::now_millis();
    let _ = fs::rename(
        state_path(dir),
        dir.join(format!("state.corrupt-{stamp}.json")),
    );
}

pub fn read_state(dir: &Path) -> LoadedState {
    let main = state_path(dir);
    let main_damaged = match fs::read_to_string(&main) {
        Ok(text) if is_valid_state(&text) => {
            return LoadedState {
                json: Some(text),
                recovery: None,
            }
        }
        Err(e) if e.kind() == ErrorKind::NotFound => false,
        // Unreadable, empty, cut short or not a JSON object.
        _ => true,
    };
    if main_damaged {
        set_aside_corrupt(dir);
    }
    match read_valid(&dir.join(BACKUP_FILE)) {
        // A missing state.json with a good backup means the app stopped between the two
        // renames of a save: the backup is just one save old, so use it without a notice.
        Some(bak) => LoadedState {
            json: Some(bak),
            recovery: main_damaged.then(|| "restoredBackup".to_string()),
        },
        None => LoadedState {
            json: None,
            recovery: main_damaged.then(|| "reset".to_string()),
        },
    }
}

/// Write `contents` to `dir/name` atomically: temp file, flush to disk, then rename over.
pub fn write_file_atomic(dir: &Path, name: &str, contents: &str) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("create_dir_all failed: {e}"))?;
    let target = dir.join(name);
    let tmp = dir.join(format!("{name}.tmp"));
    {
        let mut file = File::create(&tmp).map_err(|e| format!("create temp {name} failed: {e}"))?;
        file.write_all(contents.as_bytes())
            .map_err(|e| format!("write temp {name} failed: {e}"))?;
        // Without this the rename can reach the disk before the data does, and a power cut
        // leaves an empty file behind.
        file.sync_all()
            .map_err(|e| format!("flush temp {name} failed: {e}"))?;
    }
    // On Windows, fs::rename can fail if destination exists on older filesystems; remove first if needed.
    if fs::rename(&tmp, &target).is_err() {
        let _ = fs::remove_file(&target);
        fs::rename(&tmp, &target).map_err(|e| format!("rename {name} failed: {e}"))?;
    }
    Ok(())
}

pub fn write_state_atomic(dir: &Path, json: &str) -> Result<(), String> {
    // Keep the current file as the backup, but only if it is good: a damaged file must not
    // replace a good backup.
    let main = state_path(dir);
    if read_valid(&main).is_some() {
        let _ = fs::rename(&main, dir.join(BACKUP_FILE));
    }
    write_file_atomic(dir, STATE_FILE, json)
}

/// The saved running session, if there is a readable one. A damaged checkpoint is deleted:
/// there is nothing to resume from it, and history in state.json is unaffected.
pub fn read_session(dir: &Path) -> Option<String> {
    let path = dir.join(SESSION_FILE);
    match fs::read_to_string(&path) {
        Ok(text) if is_valid_state(&text) => Some(text),
        Ok(_) => {
            let _ = fs::remove_file(&path);
            None
        }
        Err(_) => None,
    }
}

/// Save the running session (`Some`) or clear it when the session ends (`None`).
pub fn write_session(dir: &Path, json: Option<&str>) -> Result<(), String> {
    match json {
        Some(json) => write_file_atomic(dir, SESSION_FILE, json),
        None => match fs::remove_file(dir.join(SESSION_FILE)) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
            Err(e) => Err(format!("remove session failed: {e}")),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("pop_out_storage_{tag}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn roundtrips_atomic_state_file() {
        let dir = temp_dir("roundtrip");
        write_state_atomic(&dir, r#"{"version":1,"ok":true}"#).expect("first write");
        assert_eq!(
            read_state(&dir).json.as_deref(),
            Some(r#"{"version":1,"ok":true}"#)
        );
        // Overwrite existing file atomically
        write_state_atomic(&dir, r#"{"version":1,"ok":false}"#).expect("second write");
        let loaded = read_state(&dir);
        assert_eq!(loaded.json.as_deref(), Some(r#"{"version":1,"ok":false}"#));
        assert_eq!(loaded.recovery, None);
        // The previous good file is kept as the backup.
        assert_eq!(
            fs::read_to_string(dir.join(BACKUP_FILE)).ok().as_deref(),
            Some(r#"{"version":1,"ok":true}"#)
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn truncated_state_falls_back_to_the_backup_and_is_kept_aside() {
        let dir = temp_dir("truncated");
        write_state_atomic(&dir, r#"{"version":1,"n":1}"#).expect("write 1");
        write_state_atomic(&dir, r#"{"version":1,"n":2}"#).expect("write 2");
        // Simulate a power cut that left state.json empty.
        fs::write(state_path(&dir), "").expect("truncate");

        let loaded = read_state(&dir);
        assert_eq!(loaded.json.as_deref(), Some(r#"{"version":1,"n":1}"#));
        assert_eq!(loaded.recovery.as_deref(), Some("restoredBackup"));
        let kept_aside = fs::read_dir(&dir)
            .expect("list")
            .filter_map(|e| e.ok())
            .any(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("state.corrupt-")
            });
        assert!(
            kept_aside,
            "damaged file must be moved aside, not overwritten"
        );

        // The next save must not rotate garbage into the backup.
        fs::write(state_path(&dir), "{not json").expect("corrupt");
        write_state_atomic(&dir, r#"{"version":1,"n":3}"#).expect("write 3");
        assert_eq!(
            fs::read_to_string(dir.join(BACKUP_FILE)).ok().as_deref(),
            Some(r#"{"version":1,"n":1}"#)
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn nothing_usable_reports_reset_but_first_run_is_quiet() {
        let dir = temp_dir("reset");
        assert_eq!(
            read_state(&dir),
            LoadedState {
                json: None,
                recovery: None
            }
        );
        fs::create_dir_all(&dir).expect("mkdir");
        fs::write(state_path(&dir), "[1,2,3]").expect("not an object");
        let loaded = read_state(&dir);
        assert_eq!(loaded.json, None);
        assert_eq!(loaded.recovery.as_deref(), Some("reset"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn session_checkpoint_roundtrips_clears_and_drops_damage() {
        let dir = temp_dir("session");
        assert_eq!(read_session(&dir), None);
        write_session(&dir, Some(r#"{"task":"x","focusedMs":60000}"#)).expect("save");
        assert_eq!(
            read_session(&dir).as_deref(),
            Some(r#"{"task":"x","focusedMs":60000}"#)
        );
        write_session(&dir, None).expect("clear");
        assert_eq!(read_session(&dir), None);
        write_session(&dir, None).expect("clearing twice is fine");

        fs::write(dir.join(SESSION_FILE), "{\"task\":").expect("damage");
        assert_eq!(read_session(&dir), None);
        assert!(!dir.join(SESSION_FILE).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_missing_state_with_a_backup_loads_the_backup_quietly() {
        let dir = temp_dir("between_renames");
        write_state_atomic(&dir, r#"{"version":1,"n":1}"#).expect("write 1");
        write_state_atomic(&dir, r#"{"version":1,"n":2}"#).expect("write 2");
        fs::remove_file(state_path(&dir)).expect("remove");
        let loaded = read_state(&dir);
        assert_eq!(loaded.json.as_deref(), Some(r#"{"version":1,"n":1}"#));
        assert_eq!(loaded.recovery, None);
        let _ = fs::remove_dir_all(&dir);
    }
}
