// Safe, reversible Windows Focus Shield (hosts domain blocker + Windows Defender Firewall IP/CIDR blocker).
//
// Core safety guarantees:
// 1. Defense-in-depth validation in Rust: unconditionally refuses every range that holds even one
//    localhost, private LAN (10/8, 172.16/12, 192.168/16, fc00::/7), link-local, multicast or other
//    reserved address, overly broad masks (< /8 IPv4, < /32 IPv6), and critical Windows core
//    processes (explorer.exe, taskmgr.exe, svchost.exe, etc.).
// 2. Marker-fenced hosts edits on raw bytes: only lines between exact pop_OUT START/END markers are
//    added or removed, every other byte is kept as is (any encoding). A hosts file that can't be
//    read, or is UTF-16, is never written. The new file is written next to the old one and swapped
//    in, with a copy of the previous version kept as `hosts.pop_out.bak` until the block is removed.
//    When a change fails, that copy is deleted only if the hosts file is back as it was.
// 3. Exact Firewall rule isolation: creates only named outbound rules prefixed `pop_OUT_Shield_IPs_`
//    using discrete `netsh` argv arrays (zero shell interpolation, zero `name=all` deletion).
//    Programs are started by their full path in the real System32, never by name: Windows would
//    look next to our own .exe first, where any program can put a fake netsh.exe.
// 4. Self-elevation: runs its own `.exe --apply-shield` / `--clear-shield` via native Win32
//    `ShellExecuteExW("runas")` (no temp .bat/.ps1 scripts) and waits for exit status. The app
//    calls this from a worker thread, so the windows keep responding during the UAC prompt.
// 5. Crash-safe recovery: `shield_receipt.json` in %APPDATA% lists everything that may be active,
//    written before the firewall is touched. After a crash or restart the app removes the block
//    the next time it opens, `pop-out-windows.exe --clear-shield` removes it without opening
//    the app, and the uninstaller runs the same cleanup.

use crate::platform::now_millis;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{self, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The block needs the hosts file, netsh and administrator rights, which pop_OUT asks for on Windows
/// and nowhere else. On the other systems nothing offers it.
pub const IS_HERE: bool = cfg!(windows);

pub const HOSTS_START_MARKER: &str = "# >>> pop_OUT Focus Shield START (auto-cleaned)";
pub const HOSTS_END_MARKER: &str = "# <<< pop_OUT Focus Shield END";
pub const FIREWALL_RULE_PREFIX: &str = "pop_OUT_Shield_IPs_";
const RECEIPT_FILE: &str = "shield_receipt.json";
/// The temp copy a receipt save goes through (storage::write_file_atomic's name for it).
const RECEIPT_TEMP_FILE: &str = "shield_receipt.json.tmp";
/// Copy of the hosts file before our last change, kept next to it (only admins can write there).
pub const HOSTS_BACKUP_NAME: &str = "hosts.pop_out.bak";
const HOSTS_TEMP_NAME: &str = "hosts.pop_out.tmp";
/// Unused since the backup moved next to the hosts file; deleted when found.
#[cfg_attr(not(windows), allow(dead_code))]
const OLD_APPDATA_BACKUP: &str = "hosts.pop_out.backup";
/// The plan the app hands to its admin helper (`--apply-shield`); deleted as soon as it is read.
const PENDING_PLAN_FILE: &str = "shield_pending_plan.json";
/// Tauri's app data folder name (%APPDATA%\<identifier>), for the command-line cleanup.
#[cfg(windows)]
const APP_IDENTIFIER: &str = "io.github.adnanbkz.popout";
const IPS_PER_FIREWALL_RULE: usize = 40;
/// Fixed rule names swept when the receipt was lost (more rules than this means > 400 IPs).
const SWEEP_RULE_SLOTS: usize = 10;

/// One OS shield change at a time: a Stop during a pending Start, or Quit during a Restore,
/// waits for the first one instead of racing on the hosts file.
static SHIELD_OP: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ShieldPlan {
    #[serde(default)]
    pub domains: Vec<String>,
    #[serde(default)]
    pub ips: Vec<String>,
    #[serde(default)]
    pub blocked_apps: Vec<String>,
    #[serde(default)]
    pub expires_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ShieldStatus {
    pub os_active: bool,
    pub domains_count: usize,
    pub ips_count: usize,
    pub domains: Vec<String>,
    pub ips: Vec<String>,
    pub expires_at_ms: Option<u64>,
    pub stale_recovery: bool,
    pub is_elevated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShieldApplyResult {
    pub ok: bool,
    pub cancelled: bool,
    pub message: String,
    pub status: ShieldStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct ShieldReceipt {
    #[serde(default)]
    domains: Vec<String>,
    #[serde(default)]
    ips: Vec<String>,
    /// Every firewall rule that may exist: written before rules are added, so a crash halfway
    /// through still leaves a full list to remove.
    #[serde(default)]
    rule_names: Vec<String>,
    #[serde(default)]
    expires_at_ms: u64,
}

/// Processes that pop_OUT must NEVER minimize, close, or interfere with.
pub fn is_protected_process(proc_name: &str) -> bool {
    let lower = proc_name
        .trim()
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or("")
        .to_lowercase();
    matches!(
        lower.as_str(),
        "" | "explorer.exe"
            | "taskmgr.exe"
            | "svchost.exe"
            | "csrss.exe"
            | "winlogon.exe"
            | "lsass.exe"
            | "dwm.exe"
            | "services.exe"
            | "smss.exe"
            | "wininit.exe"
            | "system"
            | "registry"
            | "conhost.exe"
            | "control.exe"
            | "mmc.exe"
            | "regedit.exe"
            | "shellexperiencehost.exe"
            | "startmenuexperiencehost.exe"
            | "searchhost.exe"
            | "searchapp.exe"
            | "lockapp.exe"
            | "logonui.exe"
            | "pop-out-windows.exe"
            | "pop_out.exe"
    )
}

/// Strictly validate a public DNS hostname for safe hosts-file blocking.
pub fn validate_domain(raw: &str) -> Option<String> {
    let d = raw.trim().to_lowercase();
    if d.len() < 3 || d.len() > 253 || !d.contains('.') {
        return None;
    }
    // Same list as in popout-core's shield.rs: each address and everything under it.
    let is_protected = [
        "localhost",
        "localhost.localdomain",
        "local",
        "msftconnecttest.com",
        "msftncsi.com",
        "windowsupdate.com",
        "update.microsoft.com",
    ]
    .iter()
    .any(|protected| {
        d.strip_suffix(protected)
            .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
    });
    if is_protected {
        return None;
    }

    let labels: Vec<&str> = d.split('.').collect();
    if labels.len() < 2 {
        return None;
    }
    let tld = *labels.last()?;
    if tld.len() < 2 || tld.len() > 24 || !tld.bytes().all(|b| b.is_ascii_lowercase()) {
        return None;
    }
    for label in labels {
        if label.is_empty() || label.len() > 63 {
            return None;
        }
        let bytes = label.as_bytes();
        if !bytes[0].is_ascii_alphanumeric() || !bytes[bytes.len() - 1].is_ascii_alphanumeric() {
            return None;
        }
        if !bytes
            .iter()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-')
        {
            return None;
        }
    }
    Some(d)
}

/// IPv4 ranges the block must never touch: first address and prefix. Same list as in shield.ts.
const RESERVED_IPV4: [(Ipv4Addr, u8); 13] = [
    (Ipv4Addr::new(0, 0, 0, 0), 8),       // unspecified
    (Ipv4Addr::new(10, 0, 0, 0), 8),      // private LAN
    (Ipv4Addr::new(100, 64, 0, 0), 10),   // carrier-grade NAT
    (Ipv4Addr::new(127, 0, 0, 0), 8),     // loopback
    (Ipv4Addr::new(169, 254, 0, 0), 16),  // link-local
    (Ipv4Addr::new(172, 16, 0, 0), 12),   // private LAN
    (Ipv4Addr::new(192, 0, 0, 0), 24),    // IETF protocols
    (Ipv4Addr::new(192, 0, 2, 0), 24),    // documentation
    (Ipv4Addr::new(192, 168, 0, 0), 16),  // private LAN
    (Ipv4Addr::new(198, 18, 0, 0), 15),   // benchmarking
    (Ipv4Addr::new(198, 51, 100, 0), 24), // documentation
    (Ipv4Addr::new(203, 0, 113, 0), 24),  // documentation
    (Ipv4Addr::new(224, 0, 0, 0), 3),     // multicast, reserved, broadcast
];

/// First and last address of a range, whichever address inside it was typed.
fn ipv4_range(ip: Ipv4Addr, prefix: u8) -> (u32, u32) {
    let host_bits = u32::MAX.checked_shr(prefix.into()).unwrap_or(0);
    let first = u32::from(ip) & !host_bits;
    (first, first | host_bits)
}

/// Looks at the whole range, not only the typed address: 192.0.0.0/8 starts on a public address
/// but holds every 192.168.x.x home router.
fn touches_reserved_ipv4(ip: Ipv4Addr, prefix: u8) -> bool {
    let (first, last) = ipv4_range(ip, prefix);
    RESERVED_IPV4.iter().any(|&(base, base_prefix)| {
        let (reserved_first, reserved_last) = ipv4_range(base, base_prefix);
        first <= reserved_last && reserved_first <= last
    })
}

/// The public IPv6 internet is 2000::/3. Loopback, private (fc00::/7), link-local, multicast and
/// IPv4-mapped addresses are all outside it; only the documentation ranges are inside. Ranges
/// wider than /32 are refused before this, so the first 32 bits decide for the whole range.
fn touches_reserved_ipv6(ip: Ipv6Addr) -> bool {
    let [a, b, ..] = ip.segments();
    let public = a & 0xe000 == 0x2000;
    let documentation = (a == 0x2001 && b == 0x0db8) || (a == 0x3fff && b < 0x1000);
    !public || documentation
}

/// One to three digits, as in the app (Rust's own parser would also take "+24").
fn parse_prefix(raw: &str) -> Option<u8> {
    if raw.len() > 3 || !raw.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    raw.parse().ok()
}

/// Strictly validate a public IPv4/IPv6 address or safe CIDR range for Windows Firewall.
pub fn validate_ip_or_cidr(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(char::is_whitespace) {
        return None;
    }
    let (addr_str, mask_opt) = match trimmed.split_once('/') {
        Some((a, m)) => (a, Some(m)),
        None => (trimmed, None),
    };
    let ip: IpAddr = addr_str.parse().ok()?;
    let safe = match ip {
        IpAddr::V4(v4) => {
            let prefix = mask_opt.map_or(Some(32), parse_prefix)?;
            (8..=32).contains(&prefix) && !touches_reserved_ipv4(v4, prefix)
        }
        IpAddr::V6(v6) => {
            let prefix = mask_opt.map_or(Some(128), parse_prefix)?;
            // The app can't read the mixed form ("::ffff:1.2.3.4"), so it is refused here too.
            (32..=128).contains(&prefix) && !addr_str.contains('.') && !touches_reserved_ipv6(v6)
        }
    };
    if !safe {
        return None;
    }
    Some(match mask_opt.and_then(parse_prefix) {
        Some(prefix) => format!("{ip}/{prefix}"),
        None => ip.to_string(),
    })
}

/// Sanitize and deduplicate a ShieldPlan into guaranteed-safe domains & IPs.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn sanitize_plan(plan: &ShieldPlan) -> (Vec<String>, Vec<String>) {
    let domains: BTreeSet<String> = plan
        .domains
        .iter()
        .filter_map(|d| validate_domain(d))
        .collect();
    let ips: BTreeSet<String> = plan
        .ips
        .iter()
        .filter_map(|ip| validate_ip_or_cidr(ip))
        .collect();
    (domains.into_iter().collect(), ips.into_iter().collect())
}

// ==================== HOSTS FILE (raw bytes) ====================
//
// The hosts file is edited as bytes, not text: it may be saved in the user's ANSI code page
// (accented comments in Spanish or French), and reading it as UTF-8 would fail. Our markers and
// lines are plain ASCII, so they can be found and added without decoding anything else.

/// Lines of `bytes`, each still ending with its own "\n" or "\r\n".
fn split_lines(bytes: &[u8]) -> Vec<&[u8]> {
    bytes.split_inclusive(|b| *b == b'\n').collect()
}

fn is_marker(line: &[u8], marker: &str) -> bool {
    line.trim_ascii() == marker.as_bytes()
}

fn is_blank(line: &[u8]) -> bool {
    line.trim_ascii().is_empty()
}

/// Line index ranges (inclusive) of complete pop_OUT blocks: a START line, then an END line.
/// A START with no END after it is left alone, together with everything after it: those
/// lines may be the user's, and guessing would risk deleting them.
fn block_spans(lines: &[&[u8]]) -> Vec<(usize, usize)> {
    let mut spans = Vec::new();
    let mut i = 0;
    while i < lines.len() {
        if is_marker(lines[i], HOSTS_START_MARKER) {
            match lines[i + 1..]
                .iter()
                .position(|l| is_marker(l, HOSTS_END_MARKER))
            {
                Some(offset) => {
                    let end = i + 1 + offset;
                    spans.push((i, end));
                    i = end + 1;
                    continue;
                }
                None => break,
            }
        }
        i += 1;
    }
    spans
}

/// True when the hosts content holds a complete pop_OUT block.
pub fn has_hosts_block(existing: &[u8]) -> bool {
    !block_spans(&split_lines(existing)).is_empty()
}

/// Remove every complete pop_OUT block (and the blank line we put before it). All other bytes,
/// in any encoding, stay exactly as they were.
pub fn strip_hosts_block(existing: &[u8]) -> Vec<u8> {
    let lines = split_lines(existing);
    let spans = block_spans(&lines);
    if spans.is_empty() {
        return existing.to_vec();
    }
    let mut kept: Vec<&[u8]> = Vec::with_capacity(lines.len());
    let mut next = 0;
    for (start, end) in spans {
        let mut from = start;
        // rewrite_hosts_content adds one blank line before the block; take it away again.
        if from > next && is_blank(lines[from - 1]) {
            from -= 1;
        }
        kept.extend_from_slice(&lines[next..from]);
        next = end + 1;
    }
    kept.extend_from_slice(&lines[next..]);
    kept.concat()
}

/// The file's own line ending; Windows' CRLF for an empty file or a CRLF file.
fn line_ending_for(bytes: &[u8]) -> &'static [u8] {
    let has_lf = bytes.contains(&b'\n');
    let has_crlf = bytes.windows(2).any(|w| w == b"\r\n");
    if has_lf && !has_crlf {
        b"\n"
    } else {
        b"\r\n"
    }
}

/// UTF-16 can't take our ASCII lines without being damaged (and Windows can't read a UTF-16
/// hosts file anyway), so pop_OUT refuses to edit one.
fn check_hosts_encoding(bytes: &[u8]) -> Result<(), String> {
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) || bytes.contains(&0) {
        return Err(
            "the hosts file is saved as UTF-16, which pop_OUT does not edit; it was left untouched"
                .to_string(),
        );
    }
    Ok(())
}

/// Windows hosts content with the validated domains inside one fenced pop_OUT block at the end.
/// An empty `domains` list just removes the block.
pub fn rewrite_hosts_content(existing: &[u8], domains: &[String]) -> Result<Vec<u8>, String> {
    check_hosts_encoding(existing)?;
    let mut out = strip_hosts_block(existing);
    if domains.is_empty() {
        return Ok(out);
    }
    let le = line_ending_for(existing);
    if !out.is_empty() {
        if !out.ends_with(b"\n") {
            out.extend_from_slice(le);
        }
        out.extend_from_slice(le);
    }
    let mut push_line = |line: &str| {
        out.extend_from_slice(line.as_bytes());
        out.extend_from_slice(le);
    };
    push_line(HOSTS_START_MARKER);
    for d in domains {
        push_line(&format!("0.0.0.0 {d}"));
        push_line(&format!(":: {d}"));
    }
    push_line(HOSTS_END_MARKER);
    Ok(out)
}

/// Replace `path` with `updated` without ever leaving it half-written: save a copy of the old
/// content, write the new content to a temporary file in the same folder, then swap it in.
/// If what landed on disk is not what we wrote, the old content is put back the same way.
pub fn replace_file_safely(
    path: &Path,
    original: &[u8],
    updated: &[u8],
    backup: &Path,
) -> Result<(), String> {
    replace_file_safely_with(path, original, updated, backup, |from, to| {
        fs::rename(from, to)
    })
}

/// `rename` is fs::rename, except in tests that make it fail or land the wrong bytes.
fn replace_file_safely_with(
    path: &Path,
    original: &[u8],
    updated: &[u8],
    backup: &Path,
    mut rename: impl FnMut(&Path, &Path) -> io::Result<()>,
) -> Result<(), String> {
    let dir = path
        .parent()
        .ok_or_else(|| "the hosts file has no folder".to_string())?;
    if let Err(e) = write_synced(backup, original) {
        // The hosts file was not touched, and a partly written copy is of no use.
        let _ = fs::remove_file(backup);
        return Err(format!(
            "could not save a copy of the hosts file ({e}); it was left untouched"
        ));
    }
    let tmp = dir.join(HOSTS_TEMP_NAME);
    if let Err(e) = swap_in(&tmp, path, updated, &mut rename) {
        return Err(after_failed_change(
            path,
            original,
            backup,
            &format!("could not write the new hosts file ({e})"),
        ));
    }
    if fs::read(path).is_ok_and(|now| now == updated) {
        return Ok(());
    }
    let _ = swap_in(&tmp, path, original, &mut rename);
    Err(after_failed_change(
        path,
        original,
        backup,
        "the hosts file did not save correctly",
    ))
}

/// Write `bytes` to the file at `path` and flush it to disk before going on.
fn write_synced(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = File::create(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

/// Put `bytes` in place of `path` through the temp file `tmp`, which never stays behind.
fn swap_in(
    tmp: &Path,
    path: &Path,
    bytes: &[u8],
    rename: &mut impl FnMut(&Path, &Path) -> io::Result<()>,
) -> io::Result<()> {
    let res = write_synced(tmp, bytes).and_then(|()| rename(tmp, path));
    if res.is_err() {
        let _ = fs::remove_file(tmp);
    }
    res
}

/// A change failed. The copy of the previous hosts file is deleted only when the file on disk is
/// known to hold that previous content again; otherwise the copy is the way back, so it stays and
/// the message says where it is.
fn after_failed_change(path: &Path, original: &[u8], backup: &Path, what: &str) -> String {
    if fs::read(path).is_ok_and(|now| now == original) {
        let _ = fs::remove_file(backup);
        format!("{what}; the hosts file was left as it was")
    } else {
        format!(
            "{what}, and the hosts file may not be as it was: its previous version is next to it as {HOSTS_BACKUP_NAME}"
        )
    }
}

fn backup_path_for(hosts: &Path) -> PathBuf {
    hosts.with_file_name(HOSTS_BACKUP_NAME)
}

/// Put the domains block into the hosts file. Refuses (and writes nothing) when the file can't
/// be read: an unreadable file must never be replaced by one holding only our block.
pub fn update_hosts_file(path: &Path, domains: &[String]) -> Result<(), String> {
    let existing = fs::read(path)
        .map_err(|e| format!("could not read the hosts file ({e}); it was left untouched"))?;
    let updated = rewrite_hosts_content(&existing, domains)?;
    if updated == existing {
        return Ok(());
    }
    replace_file_safely(path, &existing, &updated, &backup_path_for(path))
}

/// Take our block out of the hosts file, then delete the backup copy (it is no longer needed).
pub fn clean_hosts_file(path: &Path) -> Result<(), String> {
    let backup = backup_path_for(path);
    let existing = fs::read(path)
        .map_err(|e| format!("could not read the hosts file ({e}); it was left untouched"))?;
    if has_hosts_block(&existing) {
        let cleaned = strip_hosts_block(&existing);
        replace_file_safely(path, &existing, &cleaned, &backup)?;
    }
    let _ = fs::remove_file(&backup);
    Ok(())
}

/// Partition validated IPs into deterministic, locale-independent Windows Firewall rule chunks.
pub fn chunk_firewall_rules(ips: &[String]) -> Vec<(String, String)> {
    ips.chunks(IPS_PER_FIREWALL_RULE)
        .enumerate()
        .map(|(idx, chunk)| (format!("{FIREWALL_RULE_PREFIX}{idx}"), chunk.join(",")))
        .collect()
}

fn receipt_path(data_dir: &Path) -> PathBuf {
    data_dir.join(RECEIPT_FILE)
}

fn read_receipt(data_dir: &Path) -> Option<ShieldReceipt> {
    let raw = fs::read_to_string(receipt_path(data_dir)).ok()?;
    serde_json::from_str(&raw).ok()
}

/// Save the receipt the way state.json is saved: through a temp file flushed to disk, so it is
/// never half-written, and with no temp copy left when the save fails (it lists blocked sites).
#[cfg_attr(not(windows), allow(dead_code))]
fn write_receipt(data_dir: &Path, receipt: &ShieldReceipt) -> Result<(), String> {
    let json = serde_json::to_string_pretty(receipt)
        .map_err(|e| format!("serialize receipt failed: {e}"))?;
    crate::storage::write_file_atomic(data_dir, RECEIPT_FILE, &json)
}

/// Files a shield change cut short (the app or the PC stopped halfway) can leave in the data
/// folder. They list blocked sites and are never read again, so they go when the app starts.
pub fn remove_leftover_files(data_dir: &Path) {
    let _ = fs::remove_file(data_dir.join(RECEIPT_TEMP_FILE));
    // Left when pop_OUT was closed while Windows was still asking for admin rights.
    let _ = fs::remove_file(data_dir.join(PENDING_PLAN_FILE));
}

/// The admin helper's half of the hand-over: read the plan the app wrote, and delete the file
/// right away. It lists the blocked sites and programs, and nothing needs it after this; the app
/// deletes it too, but not when it was closed while Windows was still asking. Only pop_OUT's own
/// plan file is deleted, never another file named on the command line.
#[cfg_attr(not(windows), allow(dead_code))]
fn take_pending_plan(plan_path: &Path) -> Option<ShieldPlan> {
    let raw = fs::read_to_string(plan_path).ok();
    if plan_path
        .file_name()
        .is_some_and(|name| name == PENDING_PLAN_FILE)
    {
        let _ = fs::remove_file(plan_path);
    }
    serde_json::from_str(&raw?).ok()
}

/// What is really still blocked, from the receipt and the hosts file as it is now (`None` when
/// it can't be read). Returns the status and whether the receipt is out of date (nothing it
/// lists is left), in which case it can simply be deleted, with no admin rights needed.
fn live_status(
    receipt: Option<&ShieldReceipt>,
    hosts: Option<&[u8]>,
    now: u64,
    is_elevated: bool,
) -> (ShieldStatus, bool) {
    let inactive = ShieldStatus {
        is_elevated,
        ..ShieldStatus::default()
    };
    match receipt {
        Some(r) => {
            // An unreadable hosts file proves nothing: trust the receipt.
            let hosts_block = hosts.is_none_or(has_hosts_block);
            let domains_live = !r.domains.is_empty() && hosts_block;
            let rules_live = !r.rule_names.is_empty();
            if !domains_live && !rules_live {
                return (inactive, true);
            }
            let status = ShieldStatus {
                os_active: true,
                domains_count: if domains_live { r.domains.len() } else { 0 },
                ips_count: if rules_live { r.ips.len() } else { 0 },
                domains: if domains_live {
                    r.domains.clone()
                } else {
                    Vec::new()
                },
                ips: if rules_live {
                    r.ips.clone()
                } else {
                    Vec::new()
                },
                expires_at_ms: Some(r.expires_at_ms),
                stale_recovery: r.expires_at_ms > 0 && now > r.expires_at_ms,
                is_elevated,
            };
            (status, false)
        }
        // A block in the hosts file with no receipt: left by a session whose receipt was lost.
        None if hosts.is_some_and(has_hosts_block) => (
            ShieldStatus {
                os_active: true,
                stale_recovery: true,
                is_elevated,
                ..ShieldStatus::default()
            },
            false,
        ),
        None => (inactive, false),
    }
}

/// The real System32, asked from Windows itself: variables like SystemRoot and PATH can be
/// changed by any program running as the user, and the helper trusts this folder as admin.
#[cfg(windows)]
fn system_directory() -> Result<PathBuf, String> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::System::SystemInformation::GetSystemDirectoryW;
    let mut buf = [0u16; 260];
    let len = unsafe { GetSystemDirectoryW(buf.as_mut_ptr(), buf.len() as u32) } as usize;
    // 0 is a failure; anything past the buffer is the size it would have needed.
    if len == 0 || len >= buf.len() {
        return Err("Windows did not say where its system folder is".to_string());
    }
    Ok(PathBuf::from(std::ffi::OsString::from_wide(&buf[..len])))
}

/// Full path of a program that must be in `dir`; an error (so nothing runs) when it is not.
#[cfg_attr(not(windows), allow(dead_code))]
fn program_in(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let path = dir.join(name);
    if path.is_absolute() && path.is_file() {
        Ok(path)
    } else {
        Err(format!("{name} is not in the Windows system folder"))
    }
}

#[cfg(windows)]
fn system_program(name: &str) -> Result<PathBuf, String> {
    program_in(&system_directory()?, name)
}

/// The file explorer is not in System32 but in the folder above it.
#[cfg(windows)]
pub(super) fn explorer_program() -> Result<PathBuf, String> {
    let system = system_directory()?;
    program_in(system.parent().unwrap_or(&system), "explorer.exe")
}

#[cfg(windows)]
fn hosts_file_path() -> Result<PathBuf, String> {
    Ok(system_directory()?
        .join("drivers")
        .join("etc")
        .join("hosts"))
}

fn read_hosts_now() -> Option<Vec<u8>> {
    #[cfg(windows)]
    {
        fs::read(hosts_file_path().ok()?).ok()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// True when this process runs with full admin rights (its token is elevated).
#[cfg(windows)]
pub fn is_elevated() -> bool {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut len: u32 = 0;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            (&mut elevation as *mut TOKEN_ELEVATION).cast(),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut len,
        );
        CloseHandle(token);
        ok != 0 && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(windows))]
pub fn is_elevated() -> bool {
    false
}

/// Live Focus Shield state, from the receipt checked against the hosts file. A receipt that
/// lists nothing still active is deleted here, so the app doesn't ask for admin rights to
/// remove a block that is already gone.
pub fn get_shield_status(data_dir: &Path) -> ShieldStatus {
    let receipt = read_receipt(data_dir);
    let hosts = read_hosts_now();
    let (status, receipt_is_stale) = live_status(
        receipt.as_ref(),
        hosts.as_deref(),
        now_millis(),
        is_elevated(),
    );
    if receipt_is_stale {
        let _ = fs::remove_file(receipt_path(data_dir));
    }
    status
}

/// Firewall rule names to delete when removing the block: the receipt's list, or (receipt lost)
/// every fixed slot pop_OUT could have used.
fn rules_to_remove(receipt: Option<&ShieldReceipt>) -> Vec<String> {
    match receipt {
        Some(r) => r
            .rule_names
            .iter()
            .filter(|n| n.starts_with(FIREWALL_RULE_PREFIX))
            .cloned()
            .collect(),
        None => (0..SWEEP_RULE_SLOTS)
            .map(|idx| format!("{FIREWALL_RULE_PREFIX}{idx}"))
            .collect(),
    }
}

/// Firewall rule names to delete before adding the new ones: the previous session's rules and
/// the names about to be reused (netsh happily adds a second rule with the same name).
fn rules_to_replace(previous: Option<&ShieldReceipt>, planned: &[String]) -> Vec<String> {
    let mut names: BTreeSet<String> = planned.iter().cloned().collect();
    if let Some(r) = previous {
        names.extend(
            r.rule_names
                .iter()
                .filter(|n| n.starts_with(FIREWALL_RULE_PREFIX))
                .cloned(),
        );
    }
    names.into_iter().collect()
}

/// Deletes the firewall rules called `names` and returns the ones that are still there. netsh fails
/// just the same when there is no such rule, so a failed delete only counts if the rule exists.
#[cfg_attr(not(windows), allow(dead_code))]
fn delete_rules(
    names: &[String],
    mut delete: impl FnMut(&str) -> bool,
    mut exists: impl FnMut(&str) -> bool,
) -> Vec<String> {
    names
        .iter()
        .filter(|name| !delete(name) && exists(name))
        .cloned()
        .collect()
}

#[cfg(windows)]
mod win_impl {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use windows_sys::Win32::Foundation::{
        CloseHandle, GetLastError, ERROR_CANCELLED, WAIT_OBJECT_0,
    };
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    /// More than the helper ever needs: a few runs of netsh, each well under a second.
    const HELPER_WAIT_MS: u32 = 120_000;

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn quote_arg(s: &str) -> String {
        format!("\"{}\"", s.replace('"', "\\\""))
    }

    fn run_netsh(netsh: &Path, args: &[&str]) -> bool {
        Command::new(netsh)
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }

    /// Only a nicety: without it, blocked sites stay reachable until the DNS cache expires.
    fn flush_dns() {
        if let Ok(ipconfig) = system_program("ipconfig.exe") {
            let _ = Command::new(ipconfig)
                .arg("/flushdns")
                .creation_flags(CREATE_NO_WINDOW)
                .status();
        }
    }

    /// Fails if a rule is still there, so nobody forgets its name or says the block is off.
    fn delete_firewall_rules(netsh: &Path, names: &[String]) -> Result<(), String> {
        let ask = |verb: &str, name: &str| {
            let name_arg = format!("name={name}");
            run_netsh(netsh, &["advfirewall", "firewall", verb, "rule", &name_arg])
        };
        let left = delete_rules(names, |name| ask("delete", name), |name| ask("show", name));
        if left.is_empty() {
            return Ok(());
        }
        Err(format!(
            "Windows Defender Firewall kept rule {}",
            left.join(", ")
        ))
    }

    /// The elevated part of "turn the network block on". Order matters for safety:
    /// 0. find netsh: without it the block can't be finished or undone, so nothing is changed;
    /// 1. hosts first (refuses, changing nothing, if the file can't be read or is UTF-16);
    /// 2. the receipt, listing every rule that may exist from here on;
    /// 3. the firewall; 4. the final receipt with exactly what was created.
    pub fn apply_in_process(data_dir: &Path, plan: &ShieldPlan) -> Result<(), String> {
        let (domains, ips) = sanitize_plan(plan);
        let netsh = system_program("netsh.exe")?;
        let _ = fs::remove_file(data_dir.join(OLD_APPDATA_BACKUP));
        let previous = read_receipt(data_dir);

        update_hosts_file(&hosts_file_path()?, &domains)?;

        let chunks = chunk_firewall_rules(&ips);
        let planned: Vec<String> = chunks.iter().map(|(name, _)| name.clone()).collect();
        let replaced = rules_to_replace(previous.as_ref(), &planned);
        write_receipt(
            data_dir,
            &ShieldReceipt {
                domains: domains.clone(),
                ips: ips.clone(),
                rule_names: replaced.clone(),
                expires_at_ms: plan.expires_at_ms,
            },
        )?;

        delete_firewall_rules(&netsh, &replaced)?;
        let mut created_rules: Vec<String> = Vec::with_capacity(chunks.len());
        for (rule_name, remote_ips) in chunks {
            let name_arg = format!("name={rule_name}");
            let ip_arg = format!("remoteip={remote_ips}");
            let ok = run_netsh(
                &netsh,
                &[
                    "advfirewall",
                    "firewall",
                    "add",
                    "rule",
                    &name_arg,
                    "dir=out",
                    "action=block",
                    &ip_arg,
                    "enable=yes",
                ],
            );
            if !ok {
                return Err(format!(
                    "Windows Defender Firewall rejected rule {rule_name}"
                ));
            }
            created_rules.push(rule_name);
        }

        // Make blocked domains take effect now instead of after the DNS cache expires.
        flush_dns();

        if domains.is_empty() && created_rules.is_empty() {
            let _ = fs::remove_file(receipt_path(data_dir));
            return Ok(());
        }
        write_receipt(
            data_dir,
            &ShieldReceipt {
                domains,
                ips,
                rule_names: created_rules,
                expires_at_ms: plan.expires_at_ms,
            },
        )
    }

    /// The elevated part of "turn the network block off". The firewall is cleaned even if the
    /// hosts file can't be; the receipt is kept in that case, so the app still shows the block
    /// as active and the user can try again. The same goes for rules Windows did not delete.
    pub fn clear_in_process(data_dir: &Path) -> Result<(), String> {
        let _ = fs::remove_file(data_dir.join(OLD_APPDATA_BACKUP));
        // A receipt save cut short; the receipt itself is what lists the block.
        let _ = fs::remove_file(data_dir.join(RECEIPT_TEMP_FILE));
        let receipt = read_receipt(data_dir);
        let hosts = hosts_file_path().and_then(|path| clean_hosts_file(&path));
        let rules = rules_to_remove(receipt.as_ref());
        let firewall = if rules.is_empty() {
            Ok(())
        } else {
            system_program("netsh.exe").and_then(|netsh| delete_firewall_rules(&netsh, &rules))
        };
        flush_dns();
        // The rules are still there, and only the receipt knows their names: keep it whole.
        firewall?;
        match hosts {
            Ok(()) => {
                let _ = fs::remove_file(receipt_path(data_dir));
                Ok(())
            }
            Err(e) => {
                if let Some(r) = receipt {
                    // The firewall rules are gone; only the hosts entries are left.
                    let _ = write_receipt(
                        data_dir,
                        &ShieldReceipt {
                            rule_names: Vec::new(),
                            ips: Vec::new(),
                            ..r
                        },
                    );
                }
                Err(e)
            }
        }
    }

    /// Run our own binary with admin rights (Windows asks through UAC) and wait for it.
    /// Called from a worker thread: the wait covers the UAC prompt and the netsh runs.
    fn run_elevated_self(params: &str) -> Result<(), (bool, String)> {
        let exe =
            std::env::current_exe().map_err(|e| (false, format!("current_exe failed: {e}")))?;
        let verb_w = to_wide_null("runas");
        let file_w = to_wide_null(&exe.to_string_lossy());
        let params_w = to_wide_null(params);

        let mut sei: SHELLEXECUTEINFOW = unsafe { std::mem::zeroed() };
        sei.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        sei.fMask = SEE_MASK_NOCLOSEPROCESS;
        sei.lpVerb = verb_w.as_ptr();
        sei.lpFile = file_w.as_ptr();
        sei.lpParameters = params_w.as_ptr();
        sei.nShow = SW_HIDE;

        let launched = unsafe { ShellExecuteExW(&mut sei) };
        if launched == 0 {
            let err = unsafe { GetLastError() };
            if err == ERROR_CANCELLED {
                return Err((true, "UAC permission cancelled".to_string()));
            }
            return Err((false, format!("ShellExecuteExW failed (code {err})")));
        }

        if !sei.hProcess.is_null() {
            unsafe {
                let waited = WaitForSingleObject(sei.hProcess, HELPER_WAIT_MS);
                let mut exit_code: u32 = 1;
                GetExitCodeProcess(sei.hProcess, &mut exit_code);
                CloseHandle(sei.hProcess);
                if waited != WAIT_OBJECT_0 {
                    return Err((
                        false,
                        "the elevated shield helper has not finished yet".to_string(),
                    ));
                }
                if exit_code != 0 {
                    return Err((
                        false,
                        format!("elevated shield helper exited with code {exit_code}"),
                    ));
                }
            }
        }

        Ok(())
    }

    fn finish(data_dir: &Path, res: Result<(), (bool, String)>, done: &str) -> ShieldApplyResult {
        let (ok, cancelled, message) = match res {
            Ok(()) => (true, false, done.to_string()),
            Err((cancelled, msg)) => (false, cancelled, msg),
        };
        ShieldApplyResult {
            ok,
            cancelled,
            message,
            status: get_shield_status(data_dir),
        }
    }

    pub fn apply_os_shield(data_dir: &Path, plan: ShieldPlan) -> ShieldApplyResult {
        let (domains, ips) = sanitize_plan(&plan);
        if domains.is_empty() && ips.is_empty() {
            return finish(data_dir, Ok(()), "No domains or IPs to block");
        }

        let clean_plan = ShieldPlan {
            domains,
            ips,
            blocked_apps: plan.blocked_apps,
            expires_at_ms: plan.expires_at_ms,
        };

        if is_elevated() {
            let res = apply_in_process(data_dir, &clean_plan).map_err(|e| (false, e));
            return finish(data_dir, res, "OS shield applied");
        }

        let _ = fs::create_dir_all(data_dir);
        let plan_path = data_dir.join(PENDING_PLAN_FILE);
        let res = serde_json::to_string(&clean_plan)
            .map_err(|e| (false, format!("serialize plan failed: {e}")))
            .and_then(|json| {
                fs::write(&plan_path, json.as_bytes())
                    .map_err(|e| (false, format!("write pending plan failed: {e}")))
            })
            .and_then(|()| {
                run_elevated_self(&format!(
                    "--apply-shield {} {}",
                    quote_arg(&data_dir.to_string_lossy()),
                    quote_arg(&plan_path.to_string_lossy())
                ))
            });
        // The helper deletes it once read; this covers a declined prompt (the helper never ran).
        let _ = fs::remove_file(&plan_path);
        finish(data_dir, res, "OS shield applied")
    }

    /// Remove the block. `force` skips the "already clean" shortcut, for the command line:
    /// it then also sweeps firewall rules a lost receipt could have left behind.
    pub fn clear_os_shield(data_dir: &Path, force: bool) -> ShieldApplyResult {
        if !force && !get_shield_status(data_dir).os_active {
            return finish(data_dir, Ok(()), "Already clean");
        }
        let res = if is_elevated() {
            clear_in_process(data_dir).map_err(|e| (false, e))
        } else {
            run_elevated_self(&format!(
                "--clear-shield {}",
                quote_arg(&data_dir.to_string_lossy())
            ))
        };
        finish(data_dir, res, "OS shield cleared")
    }

    /// %APPDATA%\io.github.adnanbkz.popout, the folder Tauri gives the app.
    pub fn default_data_dir() -> Option<PathBuf> {
        std::env::var_os("APPDATA").map(|dir| PathBuf::from(dir).join(APP_IDENTIFIER))
    }
}

/// Turn the network block on. Blocks while UAC is shown and netsh runs: call it off the UI thread.
pub fn apply_os_shield(data_dir: &Path, plan: ShieldPlan) -> ShieldApplyResult {
    let _one_at_a_time = SHIELD_OP.lock().unwrap_or_else(|e| e.into_inner());
    #[cfg(windows)]
    {
        win_impl::apply_os_shield(data_dir, plan)
    }
    #[cfg(not(windows))]
    {
        let _ = (data_dir, plan);
        ShieldApplyResult {
            ok: false,
            cancelled: false,
            message: "Windows OS shield is only available on Windows".to_string(),
            status: ShieldStatus::default(),
        }
    }
}

/// Turn the network block off. Blocks while UAC is shown and netsh runs: call it off the UI thread.
pub fn clear_os_shield(data_dir: &Path) -> ShieldApplyResult {
    let _one_at_a_time = SHIELD_OP.lock().unwrap_or_else(|e| e.into_inner());
    #[cfg(windows)]
    {
        win_impl::clear_os_shield(data_dir, false)
    }
    #[cfg(not(windows))]
    {
        let _ = data_dir;
        ShieldApplyResult {
            ok: true,
            cancelled: false,
            message: "Already clean".to_string(),
            status: ShieldStatus::default(),
        }
    }
}

/// Returns when no change is under way: Windows may be waiting for the person's permission.
pub fn wait_for_change() {
    drop(SHIELD_OP.lock());
}

/// What the command line asked for, before the GUI starts.
#[derive(Debug, PartialEq, Eq)]
#[cfg_attr(not(windows), allow(dead_code))]
enum CliCommand {
    /// Elevated helper started by the app: `--apply-shield <data dir> <plan file>`.
    Apply(PathBuf, PathBuf),
    /// Elevated helper started by the app: `--clear-shield <data dir>`.
    ClearElevated(PathBuf),
    /// Run by hand to remove the block without opening the app: `--clear-shield`.
    Restore,
    /// Run by the uninstaller: remove the block, only if one is still active.
    UninstallCleanup,
    /// A helper call with missing arguments: exit instead of opening the app (possibly as admin).
    Invalid,
}

fn parse_cli(args: &[String]) -> Option<CliCommand> {
    match args.get(1).map(String::as_str)? {
        "--apply-shield" => Some(match (args.get(2), args.get(3)) {
            (Some(dir), Some(plan)) => CliCommand::Apply(PathBuf::from(dir), PathBuf::from(plan)),
            _ => CliCommand::Invalid,
        }),
        "--clear-shield" => Some(match args.get(2) {
            Some(dir) => CliCommand::ClearElevated(PathBuf::from(dir)),
            None => CliCommand::Restore,
        }),
        "--uninstall-cleanup" => Some(CliCommand::UninstallCleanup),
        _ => None,
    }
}

/// Handle the shield command-line modes before launching the GUI.
/// Returns `Some(exit_code)` when one ran; `None` for a normal launch.
///
/// Exit codes: 0 done (or nothing to do), 1 UAC declined, 2 bad arguments or plan file, 4 apply failed,
/// 5 removal failed, 6 no app data folder.
pub fn maybe_handle_cli_shield_args() -> Option<i32> {
    let args: Vec<String> = std::env::args().collect();
    let command = parse_cli(&args)?;
    #[cfg(windows)]
    {
        let code = match command {
            CliCommand::Invalid => 2,
            CliCommand::Apply(data_dir, plan_path) => match take_pending_plan(&plan_path) {
                None => 2,
                Some(plan) => match win_impl::apply_in_process(&data_dir, &plan) {
                    Ok(()) => 0,
                    Err(_) => 4,
                },
            },
            CliCommand::ClearElevated(data_dir) => match win_impl::clear_in_process(&data_dir) {
                Ok(()) => 0,
                Err(_) => 5,
            },
            CliCommand::Restore | CliCommand::UninstallCleanup => {
                let Some(data_dir) = win_impl::default_data_dir() else {
                    return Some(6);
                };
                // The uninstaller only asks for admin rights when a block is really left.
                let force = command == CliCommand::Restore;
                let res = win_impl::clear_os_shield(&data_dir, force);
                if res.ok {
                    0
                } else if res.cancelled {
                    1
                } else {
                    5
                }
            }
        };
        Some(code)
    }
    #[cfg(not(windows))]
    {
        let _ = command;
        Some(0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_public_ips_and_rejects_local_or_broad_ranges() {
        assert_eq!(validate_ip_or_cidr(" 9.9.9.9 ").as_deref(), Some("9.9.9.9"));
        assert_eq!(
            validate_ip_or_cidr("1.1.1.0/24").as_deref(),
            Some("1.1.1.0/24")
        );
        assert_eq!(
            validate_ip_or_cidr("2606:4700:0::0001").as_deref(),
            Some("2606:4700::1")
        );
        assert_eq!(
            validate_ip_or_cidr("2606:4700::/32").as_deref(),
            Some("2606:4700::/32")
        );

        for unsafe_ip in [
            "127.0.0.1",
            "127.0.0.0/8",
            "192.168.1.1",
            "10.0.0.1",
            "172.16.0.1",
            "169.254.1.1",
            "0.0.0.0",
            "255.255.255.255",
            "::1",
            "fe80::1",
            "fc00::1",
            "198.51.100.0/4",
            "2001:db8::/16",
            "1.2.3.4; whoami",
        ] {
            assert_eq!(
                validate_ip_or_cidr(unsafe_ip),
                None,
                "Expected {unsafe_ip} to be rejected"
            );
        }
    }

    // The same table as in desktop/tests/shield.test.ts, which checks that the two copies match:
    // what the app accepts and what the admin helper accepts must never drift apart.
    const IP_CASES: &str = r#"
8.8.8.8 -> ok
8.8.8.8/32 -> ok
1.1.1.0/24 -> ok
8.8.8.8/24 -> ok
8.0.0.0/8 -> ok
11.0.0.0/8 -> ok
100.0.0.0/10 -> ok
100.128.0.0/9 -> ok
169.255.0.0/16 -> ok
172.0.0.0/12 -> ok
172.15.255.255 -> ok
172.32.0.0/11 -> ok
192.0.3.0/24 -> ok
192.160.0.0/13 -> ok
192.169.0.0/16 -> ok
198.20.0.0/16 -> ok
203.0.114.0/24 -> ok
223.0.0.0/8 -> ok
2606:4700:4700::1111 -> ok
2606:4700:4700::1111/128 -> ok
2606:4700::/32 -> ok
2001:4860:4860::8888/48 -> ok
2001:DB7::/32 -> ok
2001:db9::/32 -> ok
3fff:1000::/32 -> ok
0.0.0.0 -> protected_local
0.0.0.0/8 -> protected_local
10.0.0.1 -> protected_local
10.0.0.0/8 -> protected_local
10.255.255.255/9 -> protected_local
100.64.0.1 -> protected_local
100.0.0.0/8 -> protected_local
100.0.0.0/9 -> protected_local
127.0.0.1 -> protected_local
127.0.0.0/8 -> protected_local
169.254.1.1 -> protected_local
169.0.0.0/8 -> protected_local
169.255.0.0/15 -> protected_local
172.16.0.1 -> protected_local
172.31.255.255 -> protected_local
172.0.0.0/8 -> protected_local
172.200.1.1/8 -> protected_local
172.0.0.0/11 -> protected_local
192.168.1.1 -> protected_local
192.168.0.0/16 -> protected_local
192.0.0.0/8 -> protected_local
192.160.0.0/11 -> protected_local
192.160.0.0/12 -> protected_local
192.169.0.0/15 -> protected_local
192.0.0.8 -> protected_local
192.0.2.1 -> protected_local
192.0.0.0/22 -> protected_local
198.18.0.0/15 -> protected_local
198.16.0.0/14 -> protected_local
198.51.100.14 -> protected_local
198.0.0.0/8 -> protected_local
203.0.113.0/24 -> protected_local
203.0.112.0/22 -> protected_local
224.0.0.1 -> protected_local
239.0.0.0/8 -> protected_local
240.0.0.0/8 -> protected_local
255.255.255.255 -> protected_local
:: -> protected_local
::1 -> protected_local
::/32 -> protected_local
::/96 -> protected_local
::ffff:808:808 -> protected_local
::ffff:c0a8:101 -> protected_local
::ffff:0:0/96 -> protected_local
64:ff9b::a00:1 -> protected_local
fc00::1 -> protected_local
fc00::/32 -> protected_local
fd12:3456::/48 -> protected_local
fe80::1 -> protected_local
fe80::/64 -> protected_local
febf::1 -> protected_local
ff02::1 -> protected_local
ff00::/32 -> protected_local
2001:db8::1 -> protected_local
2001:0DB8::/32 -> protected_local
3fff::1 -> protected_local
3fff:fff::/32 -> protected_local
0.0.0.0/0 -> too_broad
0.0.0.0/1 -> too_broad
128.0.0.0/1 -> too_broad
160.0.0.0/3 -> too_broad
8.0.0.0/7 -> too_broad
198.51.100.0/4 -> too_broad
::/0 -> too_broad
::/1 -> too_broad
2000::/3 -> too_broad
2001:db8::/16 -> too_broad
2606:4700::/31 -> too_broad
8.8.8.8/33 -> invalid
8.8.8.8/256 -> invalid
8.8.8.8/-1 -> invalid
8.8.8.0/+24 -> invalid
8.8.8.0/0024 -> invalid
8.8.8.0/ -> invalid
8.8.8.0/24/24 -> invalid
08.8.8.8 -> invalid
8.8.8 -> invalid
256.1.1.1 -> invalid
1.1.1.1,9.9.9.9 -> invalid
1.1.1.1-9.9.9.9 -> invalid
2606:4700::/129 -> invalid
2606:4700::1::1 -> invalid
::ffff:192.168.1.1 -> invalid
2001:4860::8.8.8.8 -> invalid
fe80::1%eth0 -> invalid
any -> invalid
LocalSubnet -> invalid
example.com -> invalid
1.2.3.4; whoami -> invalid
"#;

    #[test]
    fn ip_rules_match_the_table_shared_with_the_app() {
        let wrong: Vec<&str> = IP_CASES
            .trim()
            .lines()
            .filter(|line| {
                let (input, verdict) = line.rsplit_once(" -> ").expect("input -> verdict");
                validate_ip_or_cidr(input).is_some() != (verdict == "ok")
            })
            .collect();
        assert!(wrong.is_empty(), "wrong verdict for: {wrong:#?}");
    }

    #[test]
    fn no_range_around_a_reserved_address_is_accepted() {
        for (base, base_prefix) in RESERVED_IPV4 {
            let (first, last) = ipv4_range(base, base_prefix);
            for ip in [first, last].map(Ipv4Addr::from) {
                assert_eq!(validate_ip_or_cidr(&ip.to_string()), None, "{ip}");
                for prefix in 0..=32 {
                    let range = format!("{ip}/{prefix}");
                    assert_eq!(validate_ip_or_cidr(&range), None, "{range}");
                }
            }
        }
    }

    #[test]
    fn a_saved_plan_with_unsafe_ranges_keeps_only_the_safe_ones() {
        let plan = ShieldPlan {
            ips: [
                "192.0.0.0/8",
                "",
                "garbage",
                "::/1",
                "8.8.8.0/24",
                "10.0.0.1",
            ]
            .map(String::from)
            .to_vec(),
            ..ShieldPlan::default()
        };
        assert_eq!(sanitize_plan(&plan).1, vec!["8.8.8.0/24"]);
    }

    #[test]
    fn a_program_missing_from_the_system_folder_is_refused() {
        let dir = temp_dir("programs");
        let system = dir.join("System32");
        fs::create_dir_all(&system).unwrap();
        // A planted copy outside the system folder is never a substitute.
        fs::write(dir.join("netsh.exe"), b"planted").unwrap();
        assert!(program_in(&system, "netsh.exe").is_err());

        // Neither is a folder with that name.
        fs::create_dir_all(system.join("netsh.exe")).unwrap();
        assert!(program_in(&system, "netsh.exe").is_err());
        fs::remove_dir_all(system.join("netsh.exe")).unwrap();

        fs::write(system.join("netsh.exe"), b"real").unwrap();
        assert_eq!(
            program_in(&system, "netsh.exe"),
            Ok(system.join("netsh.exe"))
        );

        // A relative folder would depend on where the app was started from.
        assert!(program_in(Path::new("src"), "main.rs").is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn helper_programs_and_the_hosts_file_are_in_the_real_system_folder() {
        let system = system_directory().unwrap();
        assert!(system.is_absolute());
        for name in ["netsh.exe", "ipconfig.exe"] {
            assert_eq!(system_program(name), Ok(system.join(name)));
        }
        assert!(hosts_file_path().unwrap().starts_with(&system));
    }

    // Any program running as the user can change these variables, so the test above runs again in
    // a copy of this process where they point to a folder of the user's: nothing may move.
    #[cfg(windows)]
    #[test]
    fn the_system_folder_does_not_follow_environment_variables() {
        let elsewhere = temp_dir("fake-windows");
        let output = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "platform::shield::tests::helper_programs_and_the_hosts_file_are_in_the_real_system_folder",
            ])
            .env("SystemRoot", &elsewhere)
            .env("windir", &elsewhere)
            .env("PATH", &elsewhere)
            .output()
            .unwrap();
        let _ = fs::remove_dir_all(&elsewhere);
        let report = String::from_utf8_lossy(&output.stdout);
        assert!(
            output.status.success() && report.contains("1 passed"),
            "{report}"
        );
    }

    /// Every .rs file under `dir`.
    fn rust_sources(dir: &Path) -> Vec<PathBuf> {
        let mut found = Vec::new();
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                found.extend(rust_sources(&path));
            } else if path.extension().is_some_and(|ext| ext == "rs") {
                found.push(path);
            }
        }
        found
    }

    // Windows looks for a bare "netsh" next to our own .exe first, a folder any program can write
    // to, and the helper runs as administrator. Every start outside the tests is listed here, so
    // a new one (a name in a constant too) fails until someone checks that it is a full path.
    #[test]
    fn no_program_is_started_by_a_bare_name() {
        // From system_program() and explorer_program().
        let full_paths = ["netsh)", "ipconfig)", "explorer)"];
        let mut unknown = Vec::new();
        for path in rust_sources(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src")) {
            let source = fs::read_to_string(&path).unwrap();
            let app_code = source.split("#[cfg(test)]").next().unwrap();
            for start in app_code.split("Command::new(").skip(1) {
                let start = start.trim_start();
                if !full_paths.iter().any(|known| start.starts_with(known)) {
                    let line = start.lines().next().unwrap_or("").to_string();
                    unknown.push((path.clone(), line));
                }
            }
        }
        assert!(unknown.is_empty(), "not a known full path: {unknown:?}");
    }

    #[test]
    fn protects_critical_windows_processes_and_domains() {
        assert!(is_protected_process("explorer.exe"));
        assert!(is_protected_process("C:\\Windows\\System32\\taskmgr.exe"));
        assert!(is_protected_process("pop_out.exe"));
        assert!(!is_protected_process("steam.exe"));

        assert_eq!(validate_domain("localhost"), None);
        assert_eq!(validate_domain("msftconnecttest.com"), None);
        assert_eq!(validate_domain("dev.local"), None);
        assert_eq!(validate_domain("download.windowsupdate.com"), None);
        assert_eq!(validate_domain("fe2.update.microsoft.com"), None);
        assert!(validate_domain("notwindowsupdate.com").is_some());
        assert!(validate_domain("microsoft.com").is_some());
        assert_eq!(validate_domain("bad host.com"), None);
        assert_eq!(
            validate_domain("YouTube.COM").as_deref(),
            Some("youtube.com")
        );
    }

    #[test]
    fn a_firewall_rule_windows_did_not_delete_is_not_forgotten() {
        let names = ["gone", "never_was", "stuck"].map(String::from);
        let left = delete_rules(&names, |name| name == "gone", |name| name == "stuck");
        assert_eq!(left, ["stuck"]);
    }

    #[test]
    fn chunks_firewall_rules_with_deterministic_prefix() {
        let ips: Vec<String> = (1..=45).map(|i| format!("198.51.100.{i}")).collect();
        let rules = chunk_firewall_rules(&ips);
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].0, "pop_OUT_Shield_IPs_0");
        assert_eq!(rules[1].0, "pop_OUT_Shield_IPs_1");
        assert_eq!(rules[0].1.split(',').count(), 40);
        assert_eq!(rules[1].1.split(',').count(), 5);
    }

    /// A fresh, empty folder for one test (removed again by the test).
    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "popout-shield-{name}-{}-{}",
            std::process::id(),
            now_millis()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn yt() -> Vec<String> {
        vec!["youtube.com".to_string(), "www.youtube.com".to_string()]
    }

    #[test]
    fn hosts_rewriter_preserves_user_lines_and_strips_cleanly() {
        let orig: &[u8] = b"# Windows default hosts\r\n127.0.0.1 my-local-dev.test\r\n";

        let blocked = rewrite_hosts_content(orig, &yt()).unwrap();
        let text = String::from_utf8(blocked.clone()).unwrap();
        assert!(text.starts_with("# Windows default hosts\r\n127.0.0.1 my-local-dev.test\r\n"));
        assert!(text.contains(HOSTS_START_MARKER));
        assert!(text.contains("0.0.0.0 youtube.com\r\n"));
        assert!(text.contains(":: www.youtube.com\r\n"));
        assert!(text.contains(HOSTS_END_MARKER));

        // Applying twice never duplicates markers
        let blocked_again = rewrite_hosts_content(&blocked, &yt()).unwrap();
        assert_eq!(blocked_again, blocked);

        // Stripping restores the exact original bytes
        assert_eq!(strip_hosts_block(&blocked_again), orig);
        assert_eq!(rewrite_hosts_content(&blocked, &[]).unwrap(), orig);
    }

    #[test]
    fn hosts_rewriter_keeps_bytes_that_are_not_utf8() {
        // Windows-1252 "Configuración" (0xF3), as Notepad saves it in an ANSI code page.
        let orig: &[u8] = b"# Configuraci\xf3n de red\r\n10.0.0.5 intranet\r\n";
        let blocked = rewrite_hosts_content(orig, &yt()).unwrap();
        assert!(blocked.starts_with(orig));
        assert!(has_hosts_block(&blocked));
        assert_eq!(strip_hosts_block(&blocked), orig);
    }

    #[test]
    fn hosts_rewriter_refuses_utf16_files() {
        let utf16: Vec<u8> = [0xFF, 0xFE]
            .into_iter()
            .chain("127.0.0.1 x".encode_utf16().flat_map(u16::to_le_bytes))
            .collect();
        assert!(rewrite_hosts_content(&utf16, &yt()).is_err());
        let no_bom: Vec<u8> = "127.0.0.1 x"
            .encode_utf16()
            .flat_map(u16::to_le_bytes)
            .collect();
        assert!(rewrite_hosts_content(&no_bom, &yt()).is_err());
        // Nothing of ours can be in such a file, so removing is a no-op.
        assert_eq!(strip_hosts_block(&utf16), utf16);
    }

    #[test]
    fn strip_keeps_every_line_after_a_start_marker_without_end() {
        let damaged = format!("a\n{HOSTS_START_MARKER}\nb\nc\n");
        assert!(!has_hosts_block(damaged.as_bytes()));
        assert_eq!(strip_hosts_block(damaged.as_bytes()), damaged.as_bytes());
    }

    #[test]
    fn strip_removes_a_block_in_the_middle_and_keeps_lines_after_it() {
        let file = format!(
            "a\r\n\r\n{HOSTS_START_MARKER}\r\n0.0.0.0 x.com\r\n{HOSTS_END_MARKER}\r\nb\r\n"
        );
        assert_eq!(strip_hosts_block(file.as_bytes()), b"a\r\nb\r\n");
    }

    #[test]
    fn lf_files_stay_lf_and_empty_files_get_crlf() {
        let blocked = rewrite_hosts_content(b"a\n", &yt()).unwrap();
        assert!(!blocked.windows(2).any(|w| w == b"\r\n"));
        assert_eq!(strip_hosts_block(&blocked), b"a\n");

        let fresh = rewrite_hosts_content(b"", &yt()).unwrap();
        assert!(fresh.starts_with(format!("{HOSTS_START_MARKER}\r\n").as_bytes()));
        assert_eq!(strip_hosts_block(&fresh), b"");
    }

    #[test]
    fn update_refuses_when_the_hosts_file_cannot_be_read() {
        let dir = temp_dir("unreadable");
        let missing = dir.join("hosts");
        assert!(update_hosts_file(&missing, &yt()).is_err());
        assert!(
            !missing.exists(),
            "must never create a hosts file holding only our block"
        );
        assert!(!dir.join(HOSTS_BACKUP_NAME).exists());

        // A folder where the file should be can't be read either.
        fs::create_dir_all(&missing).unwrap();
        assert!(update_hosts_file(&missing, &yt()).is_err());
        assert!(missing.is_dir());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn update_and_clean_round_trip_on_disk_with_a_backup() {
        let dir = temp_dir("roundtrip");
        let hosts = dir.join("hosts");
        let orig: &[u8] = b"# Configuraci\xf3n\r\n10.0.0.5 intranet\r\n";
        fs::write(&hosts, orig).unwrap();

        update_hosts_file(&hosts, &yt()).unwrap();
        let blocked = fs::read(&hosts).unwrap();
        assert!(has_hosts_block(&blocked));
        assert!(blocked.starts_with(orig));
        assert_eq!(fs::read(dir.join(HOSTS_BACKUP_NAME)).unwrap(), orig);
        assert!(!dir.join(HOSTS_TEMP_NAME).exists());

        clean_hosts_file(&hosts).unwrap();
        assert_eq!(fs::read(&hosts).unwrap(), orig);
        assert!(
            !dir.join(HOSTS_BACKUP_NAME).exists(),
            "backup is removed with the block"
        );

        // Cleaning an unreadable file is an error, never a write.
        assert!(clean_hosts_file(&dir.join("nope")).is_err());
        assert!(!dir.join("nope").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    fn held(_: &Path, _: &Path) -> io::Result<()> {
        Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "held by another program",
        ))
    }

    /// A swap that "works" but leaves other bytes in place of the file.
    fn garble(from: &Path, to: &Path) -> io::Result<()> {
        fs::write(to, b"\0garbled")?;
        fs::remove_file(from)
    }

    // Final review round 2 (F-3): hosts.pop_out.bak was written first, and stayed next to the hosts
    // file when the temp write, the swap or the check after it failed, even with the hosts file
    // untouched. It goes now, but only when the hosts file is known to be as it was.
    #[test]
    fn a_failed_hosts_change_keeps_the_copy_only_when_it_is_needed() {
        let dir = temp_dir("failed-swap");
        let hosts = dir.join("hosts");
        let backup = dir.join(HOSTS_BACKUP_NAME);
        let tmp = dir.join(HOSTS_TEMP_NAME);
        let orig: &[u8] = b"127.0.0.1 my-dev.test\r\n";
        let new = rewrite_hosts_content(orig, &yt()).unwrap();
        fs::write(&hosts, orig).unwrap();

        // The temp file can't be written (a folder is in its place): hosts untouched, no copy.
        fs::create_dir_all(tmp.join("x")).unwrap();
        let err = update_hosts_file(&hosts, &yt()).unwrap_err();
        assert!(err.contains("left as it was"), "{err}");
        assert_eq!(fs::read(&hosts).unwrap(), orig);
        assert!(!backup.exists());
        fs::remove_dir_all(&tmp).unwrap();

        // The swap fails (antivirus holding the file): same.
        assert!(replace_file_safely_with(&hosts, orig, &new, &backup, held).is_err());
        assert_eq!(fs::read(&hosts).unwrap(), orig);
        assert!(!backup.exists());
        assert!(!tmp.exists());

        // Other bytes landed, and putting the old ones back worked: no copy either.
        let mut swaps = 0;
        let garbles_once = |from: &Path, to: &Path| {
            swaps += 1;
            if swaps == 1 {
                garble(from, to)
            } else {
                fs::rename(from, to)
            }
        };
        let err = replace_file_safely_with(&hosts, orig, &new, &backup, garbles_once).unwrap_err();
        assert!(err.contains("left as it was"), "{err}");
        assert_eq!(fs::read(&hosts).unwrap(), orig);
        assert!(!backup.exists());
        assert!(!tmp.exists());

        // Putting them back failed too: the hosts file is damaged, so the copy stays as the way
        // back, and the message says where it is.
        let err = replace_file_safely_with(&hosts, orig, &new, &backup, garble).unwrap_err();
        assert!(err.contains(HOSTS_BACKUP_NAME), "{err}");
        assert_eq!(fs::read(&backup).unwrap(), orig);
        assert!(!tmp.exists());

        // A change that works keeps the copy while the block is on, as before.
        fs::write(&hosts, orig).unwrap();
        update_hosts_file(&hosts, &yt()).unwrap();
        assert_eq!(fs::read(&hosts).unwrap(), new);
        assert_eq!(fs::read(&backup).unwrap(), orig);
        let _ = fs::remove_dir_all(&dir);
    }

    // Final review round 2 (F-1): when the receipt's rename failed, shield_receipt.json.tmp (blocked
    // domains, IPs and rule names) stayed in the data folder for good.
    #[test]
    fn a_failed_receipt_save_leaves_no_temp_copy() {
        let dir = temp_dir("receipt");
        let r = receipt(&["youtube.com"], &["pop_OUT_Shield_IPs_0"], 5);
        write_receipt(&dir, &r).unwrap();
        assert_eq!(read_receipt(&dir), Some(r.clone()));
        assert_eq!(
            crate::storage::temp_path(&dir, RECEIPT_FILE),
            dir.join(RECEIPT_TEMP_FILE),
            "the temp name write_file_atomic uses"
        );
        assert!(!dir.join(RECEIPT_TEMP_FILE).exists());

        // The receipt can't be replaced (a folder is in its place): an error, and no temp copy.
        fs::remove_file(receipt_path(&dir)).unwrap();
        fs::create_dir_all(receipt_path(&dir).join("x")).unwrap();
        assert!(write_receipt(&dir, &r).is_err());
        assert!(!dir.join(RECEIPT_TEMP_FILE).exists());

        // A temp copy left by a save cut short goes when the app starts.
        fs::write(
            dir.join(RECEIPT_TEMP_FILE),
            r#"{"domains":["youtube.com"]}"#,
        )
        .unwrap();
        remove_leftover_files(&dir);
        assert!(!dir.join(RECEIPT_TEMP_FILE).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    // Final review round 2 (F-2): shield_pending_plan.json (blocked domains, IPs, programs) was
    // deleted only by the app after the admin helper returned. Closing pop_OUT during the UAC
    // prompt left it for good.
    #[test]
    fn the_admin_helper_deletes_the_plan_once_read() {
        let dir = temp_dir("plan");
        let plan_path = dir.join(PENDING_PLAN_FILE);
        fs::write(
            &plan_path,
            r#"{"domains":["youtube.com"],"ips":["198.51.100.14"],"blockedApps":["steam.exe"],"expiresAtMs":5}"#,
        )
        .unwrap();
        let plan = take_pending_plan(&plan_path).expect("a readable plan");
        assert_eq!(plan.domains, vec!["youtube.com"]);
        assert_eq!(plan.blocked_apps, vec!["steam.exe"]);
        assert!(!plan_path.exists(), "deleted right after reading");

        // A damaged plan is deleted too, and nothing is applied.
        fs::write(&plan_path, r#"{"domains":"#).unwrap();
        assert!(take_pending_plan(&plan_path).is_none());
        assert!(!plan_path.exists());
        assert!(take_pending_plan(&plan_path).is_none(), "already gone");

        // Any other file named on the command line is never deleted.
        let other = dir.join("notes.json");
        fs::write(&other, r#"{"domains":[]}"#).unwrap();
        assert!(take_pending_plan(&other).is_some());
        assert!(other.exists());

        // A plan left by an app closed during the prompt goes when the app starts.
        fs::write(&plan_path, r#"{"domains":["youtube.com"]}"#).unwrap();
        remove_leftover_files(&dir);
        assert!(!plan_path.exists());
        assert!(other.exists());
        let _ = fs::remove_dir_all(&dir);
    }

    fn receipt(domains: &[&str], rules: &[&str], expires_at_ms: u64) -> ShieldReceipt {
        ShieldReceipt {
            domains: domains.iter().map(|s| s.to_string()).collect(),
            ips: if rules.is_empty() {
                Vec::new()
            } else {
                vec!["198.51.100.14".to_string()]
            },
            rule_names: rules.iter().map(|s| s.to_string()).collect(),
            expires_at_ms,
        }
    }

    #[test]
    fn status_reflects_what_is_really_still_blocked() {
        let with_block = rewrite_hosts_content(b"a\r\n", &yt()).unwrap();
        let without: &[u8] = b"a\r\n";
        let domains_only = receipt(&["youtube.com"], &[], 0);
        let rules = receipt(&["youtube.com"], &["pop_OUT_Shield_IPs_0"], 0);

        // Hosts block still there: active.
        let (s, stale) = live_status(Some(&domains_only), Some(&with_block), 10, false);
        assert!(s.os_active && !stale);
        assert_eq!(s.domains_count, 1);

        // Hosts block already gone (removed by hand): nothing to do, receipt is stale.
        let (s, stale) = live_status(Some(&domains_only), Some(without), 10, false);
        assert!(!s.os_active && stale);

        // Hosts unreadable: trust the receipt.
        let (s, stale) = live_status(Some(&domains_only), None, 10, false);
        assert!(s.os_active && !stale);

        // Firewall rules can't be checked without admin rights: they count as active.
        let (s, stale) = live_status(Some(&rules), Some(without), 10, false);
        assert!(s.os_active && !stale);
        assert_eq!((s.domains_count, s.ips_count), (0, 1));

        // A block with no receipt (receipt lost) is reported for recovery.
        let (s, stale) = live_status(None, Some(&with_block), 10, true);
        assert!(s.os_active && s.stale_recovery && s.is_elevated && !stale);

        let (s, stale) = live_status(None, Some(without), 10, false);
        assert_eq!(s, ShieldStatus::default());
        assert!(!stale);

        // Past its expiry: still active, flagged for the app.
        let expired = receipt(&["youtube.com"], &[], 5);
        let (s, _) = live_status(Some(&expired), Some(&with_block), 10, false);
        assert!(s.os_active && s.stale_recovery);
    }

    #[test]
    fn firewall_cleanup_uses_the_receipt_and_sweeps_only_without_one() {
        // A domain-only block touches no firewall rules at all.
        assert!(rules_to_remove(Some(&receipt(&["youtube.com"], &[], 0))).is_empty());
        assert!(rules_to_replace(None, &[]).is_empty());

        let one = receipt(&[], &["pop_OUT_Shield_IPs_0", "someone_elses_rule"], 0);
        assert_eq!(rules_to_remove(Some(&one)), vec!["pop_OUT_Shield_IPs_0"]);

        // Lost receipt: sweep every slot pop_OUT could have used.
        let swept = rules_to_remove(None);
        assert_eq!(swept.len(), SWEEP_RULE_SLOTS);
        assert!(swept.iter().all(|n| n.starts_with(FIREWALL_RULE_PREFIX)));

        // New rules replace the old ones and any same-named leftovers.
        let prev = receipt(&[], &["pop_OUT_Shield_IPs_0", "pop_OUT_Shield_IPs_1"], 0);
        assert_eq!(
            rules_to_replace(Some(&prev), &["pop_OUT_Shield_IPs_0".to_string()]),
            vec!["pop_OUT_Shield_IPs_0", "pop_OUT_Shield_IPs_1"]
        );
    }

    #[test]
    fn parses_shield_command_lines() {
        let args = |list: &[&str]| -> Vec<String> { list.iter().map(|s| s.to_string()).collect() };
        assert_eq!(parse_cli(&args(&["pop_OUT.exe"])), None);
        assert_eq!(parse_cli(&args(&["pop_OUT.exe", "--minimized"])), None);
        assert_eq!(
            parse_cli(&args(&["pop_OUT.exe", "--clear-shield"])),
            Some(CliCommand::Restore)
        );
        assert_eq!(
            parse_cli(&args(&["pop_OUT.exe", "--clear-shield", "C:\\data"])),
            Some(CliCommand::ClearElevated(PathBuf::from("C:\\data")))
        );
        assert_eq!(
            parse_cli(&args(&[
                "pop_OUT.exe",
                "--apply-shield",
                "C:\\data",
                "C:\\plan.json"
            ])),
            Some(CliCommand::Apply(
                PathBuf::from("C:\\data"),
                PathBuf::from("C:\\plan.json")
            ))
        );
        // A helper call with a missing argument exits instead of opening the app as admin.
        assert_eq!(
            parse_cli(&args(&["pop_OUT.exe", "--apply-shield", "C:\\data"])),
            Some(CliCommand::Invalid)
        );
        assert_eq!(
            parse_cli(&args(&["pop_OUT.exe", "--uninstall-cleanup"])),
            Some(CliCommand::UninstallCleanup)
        );
    }
}
