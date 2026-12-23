//! Starting when the user signs in: a small file in the user's own Library/LaunchAgents, which macOS
//! reads at that moment. It works for an app nobody signed, asks for nothing, and the user sees it
//! in System Settings > General > Login Items.
//!
//! Apple's newer way (SMAppService) wants a signature that stays the same from one version to the
//! next, which this app does not have. What is lost: if the user switches pop_OUT off in System
//! Settings, the file is still there and we do not know. Apple's function to ask about such files is
//! reported to answer wrongly in some versions of macOS, so it is not used.
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};

const ID: &str = "io.github.adnanbkz.popout";

pub fn file_in(home: &Path) -> PathBuf {
    home.join("Library/LaunchAgents")
        .join(format!("{ID}.plist"))
}

/// macOS runs an app that has just been downloaded from a hidden copy that is gone at the next
/// start, until the user moves it to Applications. That place cannot be started at sign-in.
pub fn will_still_be_there(program: &Path) -> bool {
    !program
        .components()
        .any(|part| part.as_os_str() == "AppTranslocation")
}

/// `command`: the program and its arguments. Written only if it says something new: macOS tells the
/// user each time one of these files changes.
pub fn turn_on(file: &Path, command: &[String]) -> io::Result<()> {
    let text = text(command);
    if fs::read_to_string(file).is_ok_and(|now| now == text) {
        return Ok(());
    }
    if let Some(folder) = file.parent() {
        fs::create_dir_all(folder)?;
    }
    fs::write(file, text)
}

pub fn turn_off(file: &Path) -> io::Result<()> {
    match fs::remove_file(file) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// Without KeepAlive: quitting pop_OUT really quits it. "Aqua" is a session with a screen, not one
/// over the network.
fn text(command: &[String]) -> String {
    let command: String = command
        .iter()
        .map(|part| format!("    <string>{}</string>\n", escaped(part)))
        .collect();
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{ID}</string>
  <key>AssociatedBundleIdentifiers</key>
  <string>{ID}</string>
  <key>ProgramArguments</key>
  <array>
{command}  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
</dict>
</plist>
"#
    )
}

fn escaped(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn command(program: &str) -> Vec<String> {
        vec![program.to_string(), "--autostart".to_string()]
    }

    /// A home of its own for each test, taken away at the end.
    struct Home(PathBuf);

    impl Home {
        fn new(name: &str) -> Self {
            let home = std::env::temp_dir().join(format!("popout-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&home);
            Self(home)
        }
    }

    impl Drop for Home {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn the_file_starts_the_program_with_its_arguments_and_only_at_sign_in() {
        let text = text(&command("/Applications/pop_OUT.app/Contents/MacOS/pop_OUT"));
        assert!(text.contains(
            "  <array>\n    <string>/Applications/pop_OUT.app/Contents/MacOS/pop_OUT</string>\n    <string>--autostart</string>\n  </array>"
        ));
        assert!(text.contains("<key>RunAtLoad</key>\n  <true/>"));
        assert!(
            !text.contains("KeepAlive"),
            "quitting it would start it again"
        );
    }

    #[test]
    fn a_path_with_signs_of_xml_stays_a_path() {
        let text = text(&command("/Users/a/R&D <new>/pop_OUT"));
        assert!(text.contains("<string>/Users/a/R&amp;D &lt;new&gt;/pop_OUT</string>"));
    }

    #[test]
    fn it_goes_on_and_off() {
        let home = Home::new("signin");
        let file = file_in(&home.0);
        assert!(file.ends_with("Library/LaunchAgents/io.github.adnanbkz.popout.plist"));
        turn_off(&file).expect("off when it was never on");
        turn_on(&file, &command("/old/pop_OUT")).expect("the folder is made too");
        assert!(file.exists());
        turn_on(&file, &command("/new/pop_OUT")).expect("moved to another place");
        assert!(fs::read_to_string(&file).unwrap().contains("/new/pop_OUT"));
        turn_off(&file).expect("off");
        assert!(!file.exists());
    }

    #[test]
    fn the_same_text_is_not_written_again() {
        let home = Home::new("signin-same");
        let file = file_in(&home.0);
        turn_on(&file, &command("/a/pop_OUT")).unwrap();
        // A file that cannot be written shows that nobody tried.
        let mut only_read = fs::metadata(&file).unwrap().permissions();
        let mut can_write = only_read.clone();
        only_read.set_readonly(true);
        fs::set_permissions(&file, only_read).unwrap();
        let same = turn_on(&file, &command("/a/pop_OUT"));
        #[allow(clippy::permissions_set_readonly_false)]
        can_write.set_readonly(false);
        fs::set_permissions(&file, can_write).unwrap();
        same.expect("nothing to write");
    }

    #[test]
    fn a_copy_that_macos_will_throw_away_cannot_be_started_later() {
        assert!(!will_still_be_there(Path::new(
            "/private/var/folders/x/T/AppTranslocation/1234/d/pop_OUT.app/Contents/MacOS/pop_OUT"
        )));
        assert!(will_still_be_there(Path::new(
            "/Applications/pop_OUT.app/Contents/MacOS/pop_OUT"
        )));
    }
}
