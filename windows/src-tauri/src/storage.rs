// Atomic local JSON state storage in the app's own folder: %APPDATA%/io.github.adnanbkz.popout/ on
// Windows, ~/.local/share/io.github.adnanbkz.popout/ on Linux and ~/Library/Application Support/
// io.github.adnanbkz.popout/ on a Mac. Nothing ever leaves this PC, and where other people of the
// same computer could read it (not on Windows, whose folder is already private), only its owner can.
//
// Crash safety:
// - Each save goes to a temp file that is flushed to disk (sync_all) before it replaces
//   state.json, so a power cut can't leave a half-written or empty state.json behind.
// - The previous good state.json is kept as state.json.bak. If state.json can't be read
//   as JSON, it is moved aside as state.corrupt-<time>.json (never silently overwritten)
//   and the backup is used instead.
// - After a deletion, the save leaves no older copy behind (write_state_forgetting_old_copies).
// - A save that fails, or is cut short, leaves no temp file with the data behind.
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

const STATE_FILE: &str = "state.json";
const BACKUP_FILE: &str = "state.json.bak";
/// The running focus session lives in its own small file, so its frequent checkpoints never
/// rewrite state.json (which can hold large custom pet images).
const SESSION_FILE: &str = "session.json";
/// A failed rename is tried this many more times, this long apart: antivirus or the search
/// indexer can hold a file for a moment right after it was written. Only on failure, so a normal
/// save never waits.
const RENAME_RETRIES: u32 = 3;
const RENAME_RETRY_WAIT: Duration = Duration::from_millis(40);

/// What `bring_over` could not write (a full disk, say), by the file it was for. The page reads it from
/// here as if it were there, so the first save that works has it too. Always empty except on Linux.
static UNWRITTEN: Mutex<BTreeMap<PathBuf, String>> = Mutex::new(BTreeMap::new());

fn unwritten() -> MutexGuard<'static, BTreeMap<PathBuf, String>> {
    UNWRITTEN.lock().unwrap_or_else(PoisonError::into_inner)
}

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
/// Keeps a file that is no use now under another name, which it gives back. Only a deletion of the user
/// deletes it.
fn set_aside(dir: &Path, name: &str) -> io::Result<String> {
    let kept = (crate::platform::now_millis()..)
        .map(|stamp| format!("state.corrupt-{stamp}.json"))
        .find(|kept| !dir.join(kept).exists())
        .expect("there is always another number");
    fs::rename(dir.join(name), dir.join(&kept)).map(|()| kept)
}

/// The temp file a save of `name` goes through (the shield cleans up its receipt's by this name).
pub fn temp_path(dir: &Path, name: &str) -> PathBuf {
    dir.join(format!("{name}.tmp"))
}

/// A temp file left by a save that was cut short (the app or the PC stopped in the middle). It may
/// be incomplete, and the last complete save is still there (the file itself, or for state.json
/// its backup), so pop_OUT never reads it: it would only keep the data on disk.
fn remove_stale_temp(dir: &Path, name: &str) {
    let _ = fs::remove_file(temp_path(dir, name));
}

pub fn read_state(dir: &Path) -> LoadedState {
    remove_stale_temp(dir, STATE_FILE);
    remove_stale_temp(dir, BACKUP_FILE);
    let main = state_path(dir);
    if let Some(brought) = unwritten().get(&main) {
        return LoadedState { json: Some(brought.clone()), recovery: None };
    }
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
        let _ = set_aside(dir, STATE_FILE);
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
    write_file_atomic_with(dir, name, contents, |from, to| fs::rename(from, to))
}

/// `rename` is fs::rename, except in tests that make it fail.
fn write_file_atomic_with(
    dir: &Path,
    name: &str,
    contents: &str,
    mut rename: impl FnMut(&Path, &Path) -> io::Result<()>,
) -> Result<(), String> {
    create_private_dir(dir).map_err(|e| format!("create_dir_all failed: {e}"))?;
    let target = dir.join(name);
    let tmp = temp_path(dir, name);
    let result = write_synced(&tmp, name, contents).and_then(|()| {
        replace_with_retries(&tmp, &target, &mut rename)
            .map_err(|e| format!("rename {name} failed: {e}"))
    });
    if result.is_err() {
        // The temp file holds everything being saved (for session.json: the task name, detours
        // and allowed sites). A failed save must not leave it behind.
        let _ = fs::remove_file(&tmp);
    } else {
        unwritten().remove(&target);
    }
    result
}

fn create_private_dir(dir: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(dir)
}

fn create_private_file(path: &Path) -> io::Result<File> {
    let mut options = File::options();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(path)
}

fn write_synced(path: &Path, name: &str, contents: &str) -> Result<(), String> {
    let mut file = create_private_file(path).map_err(|e| format!("create temp {name} failed: {e}"))?;
    file.write_all(contents.as_bytes())
        .map_err(|e| format!("write temp {name} failed: {e}"))?;
    // Without this the rename can reach the disk before the data does, and a power cut
    // leaves an empty file behind.
    file.sync_all()
        .map_err(|e| format!("flush temp {name} failed: {e}"))
}

/// Move the temp file over the target (fs::rename replaces an existing file, on Windows too).
/// The target is never deleted first: if the move keeps failing, the previous complete file
/// stays. Deleting it could leave no state.json at all, and then the older state.json.bak would
/// load, bringing back what a deletion had just removed.
fn replace_with_retries(
    tmp: &Path,
    target: &Path,
    rename: &mut impl FnMut(&Path, &Path) -> io::Result<()>,
) -> io::Result<()> {
    let mut retries = 0;
    loop {
        match rename(tmp, target) {
            Ok(()) => return Ok(()),
            Err(e) if retries >= RENAME_RETRIES => return Err(e),
            Err(_) => {
                retries += 1;
                thread::sleep(RENAME_RETRY_WAIT);
            }
        }
    }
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

/// Save right after the user deleted something (statistics, recent tasks, a pet, a preset).
/// A normal save turns the old state.json into the backup, so the deleted data would stay on
/// disk, and a damaged state.json would even load it again. Here the backup gets the new state
/// too. `drop_damaged_copies` (Reset local history) also deletes the damaged files kept aside
/// (state.corrupt-….json). Removing a pet or a preset leaves them: such a file is the user's only
/// copy of everything from before the damage, and pop_OUT told them it was kept.
pub fn write_state_forgetting_old_copies(
    dir: &Path,
    json: &str,
    drop_damaged_copies: bool,
) -> Result<(), String> {
    // state.json first: if the app stops halfway, the new state is already the one that loads.
    write_file_atomic(dir, STATE_FILE, json)?;
    write_file_atomic(dir, BACKUP_FILE, json)?;
    if drop_damaged_copies {
        remove_corrupt_copies(dir)
    } else {
        Ok(())
    }
}

/// "state.corrupt-<digits>.json", the name [`set_aside`] gives a file.
fn is_corrupt_copy(name: &str) -> bool {
    name.strip_prefix("state.corrupt-")
        .and_then(|rest| rest.strip_suffix(".json"))
        .is_some_and(|stamp| !stamp.is_empty() && stamp.bytes().all(|b| b.is_ascii_digit()))
}

fn remove_corrupt_copies(dir: &Path) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(format!("list data folder failed: {e}")),
    };
    let mut result = Ok(());
    for entry in entries.flatten() {
        // A folder is nothing of ours, whatever its name.
        let is_folder = entry.file_type().is_ok_and(|kind| kind.is_dir());
        if !is_folder && is_corrupt_copy(&entry.file_name().to_string_lossy()) {
            // Keep going after a failure, so one locked file doesn't keep the others.
            if let Err(e) = fs::remove_file(entry.path()) {
                result = Err(format!("remove damaged copy failed: {e}"));
            }
        }
    }
    result
}

/// The language chosen in Settings, for what is said without the page (it is not there yet, or it died).
pub fn saved_language(dir: &Path) -> Option<String> {
    let state: serde_json::Value = serde_json::from_str(&fs::read_to_string(state_path(dir)).ok()?).ok()?;
    state["settings"]["lang"].as_str().map(str::to_string)
}

/// Deletes what is inside a folder and leaves the folder. What cannot be deleted is left for the next
/// time: somebody is using it, or it is not there.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn empty_folder(dir: &Path) {
    for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
        let _ = match entry.file_type() {
            Ok(kind) if kind.is_dir() => fs::remove_dir_all(entry.path()),
            _ => fs::remove_file(entry.path()),
        };
    }
}

/// The saved running session, if there is a readable one. A damaged checkpoint is deleted:
/// there is nothing to resume from it, and history in state.json is unaffected.
pub fn read_session(dir: &Path) -> Option<String> {
    remove_stale_temp(dir, SESSION_FILE);
    let path = dir.join(SESSION_FILE);
    if let Some(brought) = unwritten().get(&path) {
        return Some(brought.clone());
    }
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
    if let Some(json) = json {
        return write_file_atomic(dir, SESSION_FILE, json);
    }
    // A temp copy from a save that was cut short goes too.
    remove_stale_temp(dir, SESSION_FILE);
    unwritten().remove(&dir.join(SESSION_FILE));
    match fs::remove_file(dir.join(SESSION_FILE)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("remove session failed: {e}")),
    }
}

/// What pop_OUT for Linux 0.3 saved in this same folder, brought over once. `convert` turns the texts
/// of settings.json, session.json and today.json into those of state.json and session.json; None
/// means there is nothing of 0.3 in them, and then nothing is touched. Has to run before anything
/// else here reads the folder: both versions call the running session session.json.
///
/// The old files go only after the new ones are safe. If the app stops in the middle, the next start
/// does it again, and what this version has saved by then is never replaced: then the old ones are kept
/// aside, because nobody can tell whether it has what they say. That is why the page has to see what could
/// not be written: it would start from nothing, save that, and the next start would take it for the good one.
#[cfg(any(target_os = "linux", test))]
pub fn bring_over(
    dir: &Path,
    convert: impl FnOnce([Option<&str>; 3]) -> Option<(String, Option<String>)>,
) -> Result<bool, String> {
    const SETTINGS: &str = "settings.json";
    const TODAY: &str = "today.json";
    let [settings, today] = [SETTINGS, TODAY].map(|name| read_old(dir, name));
    let session = fs::read_to_string(dir.join(SESSION_FILE)).ok();
    let Some((state, session)) = convert([settings.as_deref(), session.as_deref(), today.as_deref()]) else {
        return Ok(false);
    };
    let mut written = Ok(());
    let mut put = |name: &str, text: String| {
        if let Err(why) = write_file_atomic(dir, name, &text) {
            unwritten().insert(dir.join(name), text);
            written = Err(why);
        }
    };
    let first = !state_path(dir).exists() && !dir.join(BACKUP_FILE).exists();
    if first {
        put(STATE_FILE, state);
    }
    if let Some(session) = session {
        put(SESSION_FILE, session);
    }
    written?;
    // One that nobody could read stays where it is.
    for (name, _) in [(SETTINGS, settings), (TODAY, today)].iter().filter(|(_, text)| text.is_some()) {
        let gone = if first { fs::remove_file(dir.join(name)) } else { set_aside(dir, name).map(|_| ()) };
        gone.map_err(|e| format!("put {name} away failed: {e}"))?;
    }
    Ok(true)
}

/// A file of 0.3, or None if there is none. One that is there and says nothing (it is damaged, the disk
/// fails, it belongs to another user) is not "none": it would be deleted as if it had been brought over.
/// It is kept aside and the rest goes on.
#[cfg(any(target_os = "linux", test))]
fn read_old(dir: &Path, name: &str) -> Option<String> {
    let file = dir.join(name);
    let why = match fs::read(&file) {
        Ok(bytes) => {
            // A name of a task cut in half costs only its last letter.
            let text = String::from_utf8_lossy(&bytes).into_owned();
            match serde_json::from_str::<serde::de::IgnoredAny>(&text) {
                Ok(_) => return Some(text),
                Err(e) => e.to_string(),
            }
        }
        Err(e) if e.kind() == ErrorKind::NotFound => return None,
        // 0.3 never made a folder.
        Err(_) if file.is_dir() => return None,
        Err(e) => e.to_string(),
    };
    match set_aside(dir, name) {
        Ok(kept) => eprintln!("pop_OUT could not read {name} of version 0.3 ({why}): it is kept as {kept}"),
        Err(e) => eprintln!("pop_OUT could not read {name} of version 0.3 ({why}), nor keep it aside ({e})"),
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Stands in for the real conversion, which is tested in crates/popout-linux.
    fn converted([settings, session, today]: [Option<&str>; 3]) -> Option<(String, Option<String>)> {
        settings.or(today)?;
        let state = format!("{{\"from\":{}}}", settings.unwrap_or("null"));
        Some((state, session.map(|s| s.replace("old", "new"))))
    }

    #[test]
    fn what_linux_0_3_saved_is_brought_over_once_and_never_over_newer_data() {
        let dir = temp_dir("bring_over");
        fs::create_dir_all(&dir).unwrap();
        let put = |name: &str, text: &str| fs::write(dir.join(name), text).unwrap();
        let get = |name: &str| fs::read_to_string(dir.join(name)).ok();
        let new = converted;
        // A folder of this version, or an empty one: left alone.
        assert_eq!(bring_over(&dir, new), Ok(false));
        put(SESSION_FILE, r#"{"goalMin":25}"#);
        assert_eq!(bring_over(&dir, new), Ok(false));
        assert_eq!(get(SESSION_FILE).as_deref(), Some(r#"{"goalMin":25}"#));

        put("settings.json", "1");
        put("today.json", "2");
        put(SESSION_FILE, r#"{"task":"old"}"#);
        assert_eq!(bring_over(&dir, new), Ok(true));
        assert_eq!(read_state(&dir).json.as_deref(), Some(r#"{"from":1}"#));
        assert_eq!(read_session(&dir).as_deref(), Some(r#"{"task":"new"}"#));
        assert_eq!((get("settings.json"), get("today.json")), (None, None), "no second copy stays");
        assert_eq!(bring_over(&dir, new), Ok(false));

        // 0.3 was opened again afterwards: what this version has is newer and stays.
        put("settings.json", "3");
        assert_eq!(bring_over(&dir, new), Ok(true));
        assert_eq!(get(STATE_FILE).as_deref(), Some(r#"{"from":1}"#));
        assert_eq!(get("settings.json"), None);
        let _ = fs::remove_dir_all(&dir);
    }

    fn kept_aside(dir: &Path) -> Vec<Vec<u8>> {
        let names = fs::read_dir(dir).unwrap().map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned());
        let mut kept: Vec<_> = names.filter(|name| is_corrupt_copy(name)).map(|name| fs::read(dir.join(name)).unwrap()).collect();
        kept.sort();
        kept
    }

    // It counted as brought over, with nothing in it, and was deleted.
    #[test]
    fn a_damaged_file_of_0_3_is_kept_and_the_other_is_brought_over() {
        let dir = temp_dir("bring_over_damaged");
        fs::create_dir_all(&dir).unwrap();
        let damaged = b"{\"language\":\"es\"}\xff";
        fs::write(dir.join("settings.json"), damaged).unwrap();
        fs::write(dir.join("today.json"), "2").unwrap();
        assert_eq!(bring_over(&dir, converted), Ok(true));
        assert_eq!(read_state(&dir).json.as_deref(), Some(r#"{"from":null}"#));
        assert!(!dir.join("settings.json").exists() && !dir.join("today.json").exists());
        assert_eq!(kept_aside(&dir), [damaged]);

        // Both at once, and at the same moment: neither takes the name of the other.
        fs::write(dir.join("settings.json"), "a").unwrap();
        fs::write(dir.join("today.json"), "b").unwrap();
        assert_eq!(bring_over(&dir, converted), Ok(false));
        assert_eq!(kept_aside(&dir), [b"a".to_vec(), b"b".to_vec(), damaged.to_vec()]);
        write_state_forgetting_old_copies(&dir, "{}", true).unwrap();
        assert!(kept_aside(&dir).is_empty(), "Delete my diary");

        // A name with a letter cut in half is still a name.
        fs::write(dir.join("settings.json"), b"\"caf\xc3\"").unwrap();
        assert!(read_old(&dir, "settings.json").is_some_and(|text| text.starts_with("\"caf")));
        let _ = fs::remove_dir_all(&dir);
    }

    // Kept aside, a folder could not be deleted as a file, and *Delete my diary* failed for ever.
    #[test]
    fn a_folder_with_the_name_of_a_file_is_left_alone() {
        let dir = temp_dir("bring_over_folder");
        for name in ["settings.json", "state.corrupt-1.json"] {
            fs::create_dir_all(dir.join(name)).unwrap();
        }
        fs::write(dir.join("today.json"), "2").unwrap();
        assert_eq!(bring_over(&dir, converted), Ok(true));
        assert!(dir.join("settings.json").is_dir() && !dir.join("today.json").exists());
        assert_eq!(write_state_forgetting_old_copies(&dir, "{}", true), Ok(()));
        let _ = fs::remove_dir_all(&dir);
    }

    /// Nobody can read this file until what is given back is called. Windows does not let it be renamed either.
    #[cfg(windows)]
    fn out_of_reach(file: &Path) -> impl FnOnce() {
        use std::os::windows::fs::OpenOptionsExt;
        let held = File::options().read(true).share_mode(0).open(file).unwrap();
        move || drop(held)
    }

    #[cfg(unix)]
    fn out_of_reach(file: &Path) -> impl FnOnce() {
        use std::os::unix::fs::PermissionsExt;
        let allow = |file: &Path, mode| fs::set_permissions(file, fs::Permissions::from_mode(mode)).unwrap();
        allow(file, 0);
        let dir = file.parent().unwrap().to_path_buf();
        // It can have another name by then.
        move || fs::read_dir(dir).unwrap().flatten().for_each(|entry| allow(&entry.path(), 0o600))
    }

    // The page saved a state of its own, and the next start took that for "brought over" and deleted it.
    #[test]
    fn what_cannot_be_read_now_is_not_deleted_later() {
        let dir = temp_dir("bring_over_held");
        fs::create_dir_all(&dir).unwrap();
        let settings = dir.join("settings.json");
        fs::write(&settings, "1").unwrap();
        fs::write(dir.join("today.json"), "2").unwrap();
        let let_go = out_of_reach(&settings);
        assert_eq!(bring_over(&dir, converted), Ok(true), "what can be read is brought over");
        assert_eq!(read_state(&dir).json.as_deref(), Some(r#"{"from":null}"#));
        let_go();
        // On Windows it is still in its place, and now it can be read.
        assert_eq!(bring_over(&dir, converted), Ok(cfg!(windows)), "the next start");
        assert_eq!(read_state(&dir).json.as_deref(), Some(r#"{"from":null}"#), "what is newer stays");
        assert!(!settings.exists());
        assert_eq!(kept_aside(&dir), [b"1"]);
        let _ = fs::remove_dir_all(&dir);
    }

    // The page started from nothing, saved that, and the next start deleted the only good copy.
    #[test]
    fn what_could_not_be_brought_over_is_not_lost() {
        let dir = temp_dir("bring_over_blocked");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("settings.json"), "1").unwrap();
        fs::write(dir.join(SESSION_FILE), r#"{"task":"old"}"#).unwrap();
        // Nothing can be written: there is a folder where each file is prepared.
        let in_the_way = [STATE_FILE, SESSION_FILE].map(|name| temp_path(&dir, name));
        for folder in &in_the_way {
            fs::create_dir(folder).unwrap();
        }
        assert!(bring_over(&dir, converted).is_err());
        assert!(write_state_atomic(&dir, "{}").is_err());
        assert!(dir.join("settings.json").exists(), "the next start can try again");
        assert_eq!(read_state(&dir).json.as_deref(), Some(r#"{"from":1}"#), "the page has it already");
        assert_eq!(read_session(&dir).as_deref(), Some(r#"{"task":"new"}"#));

        // It can be written again: from here on, what counts is what the page saves.
        for folder in &in_the_way {
            fs::remove_dir(folder).unwrap();
        }
        let saved = r#"{"from":1,"and":"today"}"#;
        write_state_atomic(&dir, saved).unwrap();
        write_session(&dir, None).unwrap();
        assert_eq!(read_state(&dir).json.as_deref(), Some(saved));
        assert_eq!(read_session(&dir), None);
        assert_eq!(bring_over(&dir, converted), Ok(true), "the next start");
        assert_eq!(read_state(&dir).json.as_deref(), Some(saved));
        assert!(!dir.join("settings.json").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_can_read_what_is_saved() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp_dir("private");
        write_state_atomic(&dir, "{}").unwrap();
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!((mode(&dir), mode(&state_path(&dir))), (0o700, 0o600));
        let _ = fs::remove_dir_all(&dir);
    }

    fn temp_dir(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("pop_out_storage_{tag}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn the_language_is_the_one_chosen_in_settings() {
        let dir = temp_dir("language");
        assert_eq!(saved_language(&dir), None, "the first start");
        write_state_atomic(&dir, r#"{"settings":{"lang":"fr"}}"#).unwrap();
        assert_eq!(saved_language(&dir).as_deref(), Some("fr"));
        fs::write(state_path(&dir), "not json").unwrap();
        assert_eq!(saved_language(&dir), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_folder_is_emptied_and_stays() {
        let dir = temp_dir("reports");
        empty_folder(&dir);
        assert!(!dir.exists(), "one that was never made is not made for this");
        let (reports, beside) = (dir.join("reports"), dir.join("settings.dat"));
        fs::create_dir_all(reports.join("inside")).unwrap();
        for file in [&beside, &reports.join("a.dmp"), &reports.join("inside").join("b.txt")] {
            fs::write(file, "a task").unwrap();
        }
        empty_folder(&reports);
        assert!(reports.is_dir());
        assert_eq!(fs::read_dir(&reports).unwrap().count(), 0);
        assert!(beside.exists(), "nothing outside it is touched");
        let _ = fs::remove_dir_all(&dir);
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

    fn corrupt_copies(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .expect("list")
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|name| is_corrupt_copy(name))
            .collect()
    }

    // Reset local history (final review round 1): a normal save left the deleted data in
    // state.json.bak, and a damaged state.json loaded it back.
    #[test]
    fn reset_local_history_leaves_no_old_copy_anywhere() {
        let dir = temp_dir("forget");
        let before = r#"{"version":1,"history":[{"date":"2026-12-12","focusedMs":3000000,"distractions":{"YouTube":4}}],"recentTasks":[{"task":"Secret project X"}],"customPets":[{"manifest":{"id":"mycat"}}]}"#;
        let after = r#"{"version":1,"history":[],"recentTasks":[],"customPets":[]}"#;
        write_state_atomic(&dir, before).expect("write 1");
        write_state_atomic(&dir, before).expect("write 2");
        // A damaged state.json kept aside earlier, cut short but still holding the data.
        fs::write(
            dir.join("state.corrupt-1797170246395.json"),
            &before[..before.len() - 3],
        )
        .expect("kept aside");
        assert_eq!(corrupt_copies(&dir).len(), 1);
        // Files that only look alike are not pop_OUT's damaged copies and stay.
        fs::write(dir.join("state.corrupt-notes.txt"), "mine").expect("unrelated");
        fs::write(dir.join("shield.json"), "{}").expect("unrelated");

        write_state_forgetting_old_copies(&dir, after, true).expect("forgetting save");

        assert_eq!(
            fs::read_to_string(state_path(&dir)).ok().as_deref(),
            Some(after)
        );
        assert_eq!(
            fs::read_to_string(dir.join(BACKUP_FILE)).ok().as_deref(),
            Some(after)
        );
        assert_eq!(corrupt_copies(&dir), Vec::<String>::new());
        assert!(dir.join("state.corrupt-notes.txt").exists());
        assert!(dir.join("shield.json").exists());
        for entry in fs::read_dir(&dir).expect("list").filter_map(|e| e.ok()) {
            let text = fs::read_to_string(entry.path()).unwrap_or_default();
            assert!(
                !text.contains("Secret project X") && !text.contains("mycat"),
                "{:?} still holds deleted data",
                entry.file_name()
            );
        }

        // A damaged state.json can't bring the deleted data back.
        fs::write(state_path(&dir), "{trunc").expect("damage after");
        let loaded = read_state(&dir);
        assert_eq!(loaded.json.as_deref(), Some(after));
        assert_eq!(loaded.recovery.as_deref(), Some("restoredBackup"));
        let _ = fs::remove_dir_all(&dir);
    }

    // Remove pet and Delete preset (round 3): they deleted every damaged file kept aside too.
    // When nothing else could be read, the start-up notice told the user that file was kept: it is
    // their only copy of their history, presets and pets. Only Reset local history deletes it now.
    #[test]
    fn removing_a_pet_or_a_preset_keeps_the_damaged_copy_but_no_backup() {
        let dir = temp_dir("forget_keep_damaged");
        let before = r#"{"version":1,"customPets":[{"manifest":{"id":"mycat"}}]}"#;
        let after = r#"{"version":1,"customPets":[]}"#;
        let damaged = r#"{"version":1,"history":[{"date":"2026-12-01"#;
        write_state_atomic(&dir, before).expect("write 1");
        write_state_atomic(&dir, before).expect("write 2");
        let aside = dir.join("state.corrupt-1797170246395.json");
        fs::write(&aside, damaged).expect("kept aside");

        write_state_forgetting_old_copies(&dir, after, false).expect("forgetting save");

        assert_eq!(
            fs::read_to_string(state_path(&dir)).ok().as_deref(),
            Some(after)
        );
        assert_eq!(
            fs::read_to_string(dir.join(BACKUP_FILE)).ok().as_deref(),
            Some(after)
        );
        assert_eq!(fs::read_to_string(&aside).ok().as_deref(), Some(damaged));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_forgetting_save_works_on_a_first_run_too() {
        let dir = temp_dir("forget_first");
        write_state_forgetting_old_copies(&dir, r#"{"version":1}"#, true).expect("save");
        assert_eq!(read_state(&dir).json.as_deref(), Some(r#"{"version":1}"#));
        assert!(is_corrupt_copy("state.corrupt-1797170246395.json"));
        assert!(!is_corrupt_copy("state.corrupt-.json"));
        assert!(!is_corrupt_copy("state.corrupt-12.json.bak"));
        assert!(!is_corrupt_copy("state.json"));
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

    fn temp_files(dir: &Path) -> Vec<String> {
        fs::read_dir(dir)
            .expect("list")
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect()
    }

    // Round 3: when the rename failed (antivirus or the indexer holding the file), the temp file
    // with the whole save stayed in the data folder: for session.json.tmp, the task name and
    // detours, never deleted.
    #[test]
    fn a_failed_save_leaves_no_temp_file() {
        let dir = temp_dir("failed_save");
        let calls = std::cell::Cell::new(0);
        let failing = |_: &Path, _: &Path| -> io::Result<()> {
            calls.set(calls.get() + 1);
            Err(io::Error::new(
                ErrorKind::PermissionDenied,
                "held by another program",
            ))
        };
        let err = write_file_atomic_with(
            &dir,
            SESSION_FILE,
            r#"{"task":"Secret project X"}"#,
            failing,
        );
        assert!(err.is_err());
        assert_eq!(
            calls.get(),
            1 + RENAME_RETRIES,
            "tried again before giving up"
        );
        assert_eq!(temp_files(&dir), Vec::<String>::new());
        assert!(!dir.join(SESSION_FILE).exists());

        // The real rename failing too: here the target is a folder, which no file can replace.
        fs::create_dir_all(dir.join(STATE_FILE).join("x")).expect("blocker");
        assert!(write_file_atomic(&dir, STATE_FILE, r#"{"version":1}"#).is_err());
        assert_eq!(temp_files(&dir), Vec::<String>::new());
        let _ = fs::remove_dir_all(&dir);
    }

    // Round 3: when both renames failed, the old fallback had already deleted state.json, so the
    // next start loaded state.json.bak. After a deletion that was the copy from before it.
    #[test]
    fn a_failed_save_never_deletes_the_file_it_was_replacing() {
        let dir = temp_dir("failed_keeps_target");
        let before = r#"{"version":1,"customPets":[{"manifest":{"id":"mycat"}}]}"#;
        let after = r#"{"version":1,"customPets":[]}"#;
        write_file_atomic(&dir, STATE_FILE, after).expect("first save");
        write_file_atomic(&dir, BACKUP_FILE, before).expect("older backup");
        let failing = |_: &Path, _: &Path| -> io::Result<()> {
            Err(io::Error::new(
                ErrorKind::PermissionDenied,
                "held by another program",
            ))
        };
        assert!(
            write_file_atomic_with(&dir, STATE_FILE, r#"{"version":1,"n":2}"#, failing).is_err()
        );
        assert_eq!(
            fs::read_to_string(state_path(&dir)).ok().as_deref(),
            Some(after)
        );
        assert_eq!(read_state(&dir).json.as_deref(), Some(after));

        // A rename that works on a later try saves normally.
        let mut tries = 0;
        let flaky = |from: &Path, to: &Path| -> io::Result<()> {
            tries += 1;
            if tries < 3 {
                Err(io::Error::new(
                    ErrorKind::PermissionDenied,
                    "held for a moment",
                ))
            } else {
                fs::rename(from, to)
            }
        };
        write_file_atomic_with(&dir, STATE_FILE, r#"{"version":1,"n":3}"#, flaky).expect("retried");
        assert_eq!(
            read_state(&dir).json.as_deref(),
            Some(r#"{"version":1,"n":3}"#)
        );
        assert_eq!(temp_files(&dir), Vec::<String>::new());
        let _ = fs::remove_dir_all(&dir);
    }

    // Round 3: a save cut short (the app or the PC stopped) left its temp file for good.
    #[test]
    fn temp_files_left_by_a_save_cut_short_are_deleted() {
        let dir = temp_dir("stale_temp");
        write_state_atomic(&dir, r#"{"version":1,"n":1}"#).expect("write");
        write_session(&dir, Some(r#"{"task":"now"}"#)).expect("session");
        for name in [STATE_FILE, BACKUP_FILE, SESSION_FILE] {
            fs::write(temp_path(&dir, name), r#"{"task":"Secret project X"}"#).expect("stale");
        }
        assert_eq!(
            read_state(&dir).json.as_deref(),
            Some(r#"{"version":1,"n":1}"#)
        );
        assert_eq!(read_session(&dir).as_deref(), Some(r#"{"task":"now"}"#));
        assert_eq!(temp_files(&dir), Vec::<String>::new());

        // Ending the session removes a stale temp copy as well.
        fs::write(
            temp_path(&dir, SESSION_FILE),
            r#"{"task":"Secret project X"}"#,
        )
        .expect("stale");
        write_session(&dir, None).expect("clear");
        assert_eq!(temp_files(&dir), Vec::<String>::new());
        assert!(!dir.join(SESSION_FILE).exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
