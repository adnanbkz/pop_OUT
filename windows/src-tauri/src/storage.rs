// Atomic local JSON state storage inside %APPDATA%/io.github.adnanbkz.popout/.
// Nothing ever leaves this PC.
use std::fs;
use std::path::{Path, PathBuf};

const STATE_FILE: &str = "state.json";

pub fn state_path(dir: &Path) -> PathBuf {
    dir.join(STATE_FILE)
}

pub fn read_state(dir: &Path) -> Option<String> {
    let path = state_path(dir);
    fs::read_to_string(path).ok()
}

pub fn write_state_atomic(dir: &Path, json: &str) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("create_dir_all failed: {e}"))?;
    let target = state_path(dir);
    let tmp = dir.join("state.json.tmp");
    fs::write(&tmp, json.as_bytes()).map_err(|e| format!("write temp state failed: {e}"))?;
    // On Windows, fs::rename can fail if destination exists on older filesystems; remove first if needed.
    if fs::rename(&tmp, &target).is_err() {
        let _ = fs::remove_file(&target);
        fs::rename(&tmp, &target).map_err(|e| format!("rename state failed: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrips_atomic_state_file() {
        let dir = std::env::temp_dir().join(format!(
            "pop_out_storage_test_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        write_state_atomic(&dir, r#"{"version":1,"ok":true}"#).expect("first write");
        assert_eq!(
            read_state(&dir).as_deref(),
            Some(r#"{"version":1,"ok":true}"#)
        );
        // Overwrite existing file atomically
        write_state_atomic(&dir, r#"{"version":1,"ok":false}"#).expect("second write");
        assert_eq!(
            read_state(&dir).as_deref(),
            Some(r#"{"version":1,"ok":false}"#)
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
