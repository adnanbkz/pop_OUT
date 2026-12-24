//! Starting when the user signs in: one small file in their own autostart folder, which the desktop
//! reads (XDG autostart). Turning it off deletes the file, so nothing of pop_OUT stays there.
use crate::desktop::Env;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const FILE: &str = "io.github.adnanbkz.popout.desktop";

/// Where the file goes, if this user has a home.
pub fn file(env: impl Env) -> Option<PathBuf> {
    let absolute = |name: &str| env(name).filter(|path| path.starts_with('/'));
    // The specification says to ignore a relative one.
    let config = absolute("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| Some(Path::new(&absolute("HOME")?).join(".config")))?;
    Some(config.join("autostart").join(FILE))
}

/// Whether the desktop will start it. The user can also turn it off in the desktop's own settings,
/// which leaves the file and writes in it.
pub fn is_on(file: &Path) -> bool {
    fs::read_to_string(file).is_ok_and(|text| starts(&text))
}

fn starts(entry: &str) -> bool {
    let is = |name: &str, value: &str| {
        field(entry, name).is_some_and(|found| found.eq_ignore_ascii_case(value))
    };
    field(entry, "Exec").is_some_and(|exec| !exec.is_empty())
        && !is("Hidden", "true")
        && !is("X-GNOME-Autostart-enabled", "false")
}

/// A field of the main part of a desktop entry.
fn field<'a>(entry: &'a str, name: &str) -> Option<&'a str> {
    entry
        .lines()
        .map(str::trim)
        .skip_while(|line| *line != "[Desktop Entry]")
        .skip(1)
        .take_while(|line| !line.starts_with('['))
        .filter_map(|line| line.split_once('='))
        .find(|(key, _)| key.trim_end() == name)
        .map(|(_, value)| value.trim_start())
}

/// Writes the file, or deletes it with None.
pub fn set(file: &Path, command: Option<&[String]>) -> io::Result<()> {
    let Some(command) = command else {
        return match fs::remove_file(file) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        };
    };
    let text = entry(command).ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidInput, "a path no desktop can start")
    })?;
    if let Some(dir) = file.parent() {
        private_dir(dir)?;
    }
    // Written beside it and moved over: the desktop never finds half a file.
    let new = file.with_extension("new");
    let _ = fs::remove_file(&new);
    let written = private_file(&new).and_then(|mut out| out.write_all(text.as_bytes()));
    written
        .and_then(|()| fs::rename(&new, file))
        .inspect_err(|_| {
            let _ = fs::remove_file(&new);
        })
}

/// An AppImage is a file the user moves or replaces with a newer one, and then the desktop would
/// start nothing. If it is on and its program is gone, point it at this one. An entry that works is
/// left as it is: the user may have changed it.
pub fn repair(file: &Path, command: &[String]) {
    let Ok(text) = fs::read_to_string(file) else {
        return;
    };
    let program = field(&text, "TryExec").map(unescape);
    if starts(&text) && program.is_some_and(|program| !Path::new(&program).exists()) {
        let _ = set(file, Some(command));
    }
}

fn private_dir(dir: &Path) -> io::Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(dir)
}

fn private_file(file: &Path) -> io::Result<fs::File> {
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(file)
}

/// The text of the file. None if the program's path cannot be written in one.
fn entry(command: &[String]) -> Option<String> {
    let program = command.first().filter(|program| !program.is_empty())?;
    if command
        .iter()
        .any(|part| part.chars().any(char::is_control))
    {
        return None;
    }
    let exec: Vec<String> = command.iter().map(|part| quote(part)).collect();
    let (exec, program) = (escape(&exec.join(" ")), escape(program));
    Some(format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Name=pop_OUT\n\
         Exec={exec}\n\
         TryExec={program}\n\
         Icon=pop-out-desktop\n\
         Terminal=false\n\
         StartupNotify=false\n\
         X-GNOME-Autostart-enabled=true\n"
    ))
}

/// One part of a command, as the Desktop Entry specification wants it: in quotes if it has anything
/// but plain letters, and "%" doubled because alone it means "put a file here".
fn quote(part: &str) -> String {
    let part = part.replace('%', "%%");
    let is_plain = |c: char| c.is_alphanumeric() || "-_./:=@%+,".contains(c);
    if !part.is_empty() && part.chars().all(is_plain) {
        return part;
    }
    let mut quoted = String::from('"');
    for c in part.chars() {
        if matches!(c, '"' | '`' | '$' | '\\') {
            quoted.push('\\');
        }
        quoted.push(c);
    }
    quoted.push('"');
    quoted
}

/// In the whole file "\" starts a special letter, so a real one is written twice.
fn escape(text: &str) -> String {
    text.replace('\\', "\\\\")
}

fn unescape(text: &str) -> String {
    text.replace("\\\\", "\\")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::desktop::tests::env;

    fn command(program: &str) -> Vec<String> {
        vec![program.into(), "--autostart".into()]
    }

    fn exec(program: &str) -> String {
        let text = entry(&command(program)).unwrap();
        field(&text, "Exec").unwrap().to_string()
    }

    fn temp(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("popout_linux_{tag}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn the_file_goes_where_the_desktop_looks() {
        let place = |vars| file(env(vars)).map(|p| p.to_string_lossy().replace('\\', "/"));
        let name = "autostart/io.github.adnanbkz.popout.desktop";
        assert_eq!(
            place(&[("HOME", "/home/ada")]),
            Some(format!("/home/ada/.config/{name}"))
        );
        assert_eq!(
            place(&[("HOME", "/home/ada"), ("XDG_CONFIG_HOME", "/cfg")]),
            Some(format!("/cfg/{name}"))
        );
        assert_eq!(
            place(&[("HOME", "/home/ada"), ("XDG_CONFIG_HOME", "cfg")]),
            Some(format!("/home/ada/.config/{name}"))
        );
        assert_eq!(place(&[]), None);
    }

    #[test]
    fn any_path_is_written_so_that_the_desktop_starts_that_one() {
        assert_eq!(
            exec("/usr/bin/pop-out-desktop"),
            "/usr/bin/pop-out-desktop --autostart"
        );
        assert_eq!(
            exec("/home/ada/Mis apps/pop_OUT.AppImage"),
            "\"/home/ada/Mis apps/pop_OUT.AppImage\" --autostart"
        );
        assert_eq!(exec("/a/100%/p"), "/a/100%%/p --autostart");
        assert_eq!(
            exec("/a/$HOME `x`/p"),
            r#""/a/\\$HOME \\`x\\`/p" --autostart"#
        );
        assert_eq!(exec(r#"/a/b\c"d/p"#), r#""/a/b\\\\c\\"d/p" --autostart"#);
        assert_eq!(exec("/home/ñandú/p"), "/home/ñandú/p --autostart");
        // A line break would add lines of its own to the file.
        assert_eq!(entry(&command("/a\nExec=evil")), None);
        assert_eq!(entry(&command("")), None);
        assert_eq!(entry(&[]), None);
    }

    #[test]
    fn it_is_turned_on_and_off_and_nothing_stays() {
        let dir = temp("autostart");
        let file = dir.join("config").join("autostart").join(FILE);
        assert!(!is_on(&file));
        set(&file, None).expect("turning off what is off");
        set(&file, Some(&command("/usr/bin/pop-out-desktop"))).unwrap();
        assert!(is_on(&file));
        set(&file, Some(&command("/opt/other"))).expect("again, with another program");
        assert!(fs::read_to_string(&file)
            .unwrap()
            .contains("Exec=/opt/other"));
        assert!(set(&file, Some(&command("bad\npath"))).is_err());
        assert!(is_on(&file), "the one before stays");
        set(&file, None).unwrap();
        assert!(!is_on(&file));
        assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 0);
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_can_read_it() {
        use std::os::unix::fs::PermissionsExt;
        let dir = temp("autostart_private");
        let file = dir.join("autostart").join(FILE);
        set(&file, Some(&command("/usr/bin/pop-out-desktop"))).unwrap();
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!((mode(file.parent().unwrap()), mode(&file)), (0o700, 0o600));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn turned_off_in_the_settings_of_the_desktop_is_off() {
        let on = entry(&command("/usr/bin/pop-out-desktop")).unwrap();
        assert!(starts(&on));
        assert!(!starts(&format!("{on}Hidden=true\n")));
        assert!(!starts(&on.replace("enabled=true", "enabled=false")));
        assert!(!starts("[Desktop Entry]\nName=x\n"));
        assert!(
            !starts("Exec=x\n[Other]\nExec=x\n"),
            "only its own part counts"
        );
        assert!(starts(
            "# by hand\n[Desktop Entry]\nExec = x\n[Other]\nHidden=true\n"
        ));
        assert!(!starts(""));
    }

    #[test]
    fn an_appimage_that_was_replaced_is_found_again() {
        let dir = temp("autostart_repair");
        let file = dir.join(FILE);
        let new = dir.join("pop_OUT_0.5.AppImage");
        let gone = dir.join("pop_OUT_0.4.AppImage");
        let as_command = |path: &Path| command(&path.to_string_lossy());
        repair(&file, &as_command(&new));
        assert!(!is_on(&file), "off stays off");

        set(&file, Some(&as_command(&gone))).unwrap();
        fs::write(&new, "").unwrap();
        repair(&file, &as_command(&new));
        assert!(fs::read_to_string(&file).unwrap().contains("0.5.AppImage"));

        // It works, and somebody added a line: not ours to change.
        let edited = fs::read_to_string(&file).unwrap() + "X-GNOME-Autostart-Delay=9\n";
        fs::write(&file, &edited).unwrap();
        repair(&file, &as_command(&gone));
        assert_eq!(fs::read_to_string(&file).unwrap(), edited);
        let _ = fs::remove_dir_all(&dir);
    }
}
