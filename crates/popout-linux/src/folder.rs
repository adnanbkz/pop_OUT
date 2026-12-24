//! Naming a folder for the file manager, and starting one without what is only ours.

/// `file:///home/ada/...`, with anything but plain letters written as its number: a folder can have a
/// space, a "#" or a letter of any alphabet.
pub fn address(path: &[u8]) -> String {
    let mut address = String::from("file://");
    for byte in path {
        if byte.is_ascii_alphanumeric() || b"/-_.~".contains(byte) {
            address.push(char::from(*byte));
        } else {
            address.push_str(&format!("%{byte:02X}"));
        }
    }
    address
}

/// Variables that tell a program where to find its libraries or how to draw. Ours are for pop_OUT:
/// another program started with them could fail to open, above all from inside an AppImage.
pub const ONLY_OURS: [&str; 12] = [
    "GDK_BACKEND",
    "GDK_PIXBUF_MODULEDIR",
    "GDK_PIXBUF_MODULE_FILE",
    "GIO_EXTRA_MODULES",
    "GSETTINGS_SCHEMA_DIR",
    "GTK_DATA_PREFIX",
    "GTK_EXE_PREFIX",
    "GTK_IM_MODULE_FILE",
    "GTK_PATH",
    "GTK_THEME",
    "LD_LIBRARY_PATH",
    "LD_PRELOAD",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn any_folder_has_an_address() {
        assert_eq!(
            address(b"/home/ada/.local/share/x"),
            "file:///home/ada/.local/share/x"
        );
        assert_eq!(
            address("/home/José/a b#c%?".as_bytes()),
            "file:///home/Jos%C3%A9/a%20b%23c%25%3F"
        );
        assert_eq!(address(b"/\xff"), "file:///%FF");
    }
}
