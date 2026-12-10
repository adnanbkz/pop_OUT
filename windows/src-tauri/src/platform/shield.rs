// Safe, reversible Windows Focus Shield (hosts domain blocker + Windows Defender Firewall IP/CIDR blocker).
//
// Core safety guarantees:
// 1. Defense-in-depth validation in Rust: unconditionally refuses localhost, private LAN subnets
//    (10/8, 172.16/12, 192.168/16, fc00::/7), link-local, multicast, overly broad masks (< /8 IPv4,
//    < /32 IPv6), and critical Windows core processes (explorer.exe, taskmgr.exe, svchost.exe, etc.).
// 2. Marker-fenced hosts edits: only inserts/removes lines between exact pop_OUT START/END markers,
//    and stores a clean backup (hosts.pop_out.backup) in %APPDATA% before the first edit.
// 3. Exact Firewall rule isolation: creates only named outbound rules prefixed `pop_OUT_Shield_IPs_`
//    using discrete `netsh` argv arrays (zero shell interpolation, zero `name=all` deletion).
// 4. Single-UAC self-elevation: runs `pop_out.exe --apply-shield` / `--clear-shield` via native
//    Win32 `ShellExecuteExW("runas")` (no temp .bat/.ps1 scripts) and waits for exit status.
// 5. Crash-safe recovery: records active OS rules in `shield_receipt.json` inside %APPDATA% so
//    reboots or crashes are detected immediately on next launch for 1-click restoration.

use crate::platform::now_millis;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::path::{Path, PathBuf};

pub const HOSTS_START_MARKER: &str = "# >>> pop_OUT Focus Shield START (auto-cleaned)";
pub const HOSTS_END_MARKER: &str = "# <<< pop_OUT Focus Shield END";
pub const FIREWALL_RULE_PREFIX: &str = "pop_OUT_Shield_IPs_";
const RECEIPT_FILE: &str = "shield_receipt.json";
#[cfg(windows)]
const PENDING_PLAN_FILE: &str = "shield_pending_plan.json";
#[cfg(windows)]
const HOSTS_BACKUP_FILE: &str = "hosts.pop_out.backup";
const IPS_PER_FIREWALL_RULE: usize = 40;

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

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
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

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ShieldReceipt {
    domains: Vec<String>,
    ips: Vec<String>,
    #[allow(dead_code)]
    rule_names: Vec<String>,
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
    if matches!(
        d.as_str(),
        "localhost"
            | "localhost.localdomain"
            | "local"
            | "msftconnecttest.com"
            | "www.msftconnecttest.com"
            | "msftncsi.com"
            | "www.msftncsi.com"
            | "windowsupdate.com"
            | "update.microsoft.com"
    ) || d.ends_with(".local")
        || d.ends_with(".localhost")
    {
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

fn is_protected_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_unspecified()
        || a == 0
        || (a == 100 && (64..=127).contains(&b))
        || a >= 224
}

fn is_protected_ipv6(ip: Ipv6Addr) -> bool {
    let seg0 = ip.segments()[0];
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (seg0 & 0xfe00) == 0xfc00
        || (seg0 & 0xffc0) == 0xfe80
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
    match ip {
        IpAddr::V4(v4) => {
            if is_protected_ipv4(v4) {
                return None;
            }
            if let Some(m_str) = mask_opt {
                let mask: u8 = m_str.parse().ok()?;
                if !(8..=32).contains(&mask) {
                    return None;
                }
                Some(format!("{v4}/{mask}"))
            } else {
                Some(v4.to_string())
            }
        }
        IpAddr::V6(v6) => {
            if is_protected_ipv6(v6) {
                return None;
            }
            if let Some(m_str) = mask_opt {
                let mask: u8 = m_str.parse().ok()?;
                if !(32..=128).contains(&mask) {
                    return None;
                }
                Some(format!("{v6}/{mask}"))
            } else {
                Some(v6.to_string())
            }
        }
    }
}

/// Sanitize and deduplicate a ShieldPlan into guaranteed-safe domains & IPs.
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

/// Remove any pop_OUT fenced block from Windows hosts content without touching user lines.
pub fn strip_hosts_block(existing: &str) -> String {
    let line_ending = if existing.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let mut kept: Vec<&str> = Vec::new();
    let mut inside = false;
    for raw_line in existing.lines() {
        let trimmed = raw_line.trim();
        if trimmed == HOSTS_START_MARKER {
            inside = true;
            continue;
        }
        if trimmed == HOSTS_END_MARKER {
            inside = false;
            continue;
        }
        if !inside {
            kept.push(raw_line);
        }
    }
    while kept.last().is_some_and(|l| l.trim().is_empty()) {
        kept.pop();
    }
    if kept.is_empty() {
        String::new()
    } else {
        format!("{}{}", kept.join(line_ending), line_ending)
    }
}

/// Rewrite Windows hosts content placing validated blocked domains strictly inside fenced markers.
pub fn rewrite_hosts_content(existing: &str, domains: &[String]) -> String {
    let clean = strip_hosts_block(existing);
    if domains.is_empty() {
        return clean;
    }
    let line_ending = if existing.contains("\r\n") || cfg!(windows) {
        "\r\n"
    } else {
        "\n"
    };

    let mut block: Vec<String> = Vec::with_capacity(domains.len() * 2 + 2);
    block.push(HOSTS_START_MARKER.to_string());
    for d in domains {
        block.push(format!("0.0.0.0 {d}"));
        block.push(format!(":: {d}"));
    }
    block.push(HOSTS_END_MARKER.to_string());

    if clean.is_empty() {
        format!("{}{}", block.join(line_ending), line_ending)
    } else {
        format!("{clean}{line_ending}{}{line_ending}", block.join(line_ending))
    }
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

#[cfg(windows)]
fn hosts_file_path() -> PathBuf {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".to_string());
    PathBuf::from(root)
        .join("System32")
        .join("drivers")
        .join("etc")
        .join("hosts")
}

#[cfg(windows)]
pub fn is_elevated() -> bool {
    fs::OpenOptions::new()
        .append(true)
        .open(hosts_file_path())
        .is_ok()
}

#[cfg(not(windows))]
pub fn is_elevated() -> bool {
    false
}

/// Inspect local receipt (and Windows hosts markers) to report live Focus Shield state.
pub fn get_shield_status(data_dir: &Path) -> ShieldStatus {
    let now = now_millis();
    let elevated = is_elevated();
    if let Some(receipt) = read_receipt(data_dir) {
        let stale = receipt.expires_at_ms > 0 && now > receipt.expires_at_ms;
        return ShieldStatus {
            os_active: !receipt.domains.is_empty() || !receipt.ips.is_empty(),
            domains_count: receipt.domains.len(),
            ips_count: receipt.ips.len(),
            domains: receipt.domains,
            ips: receipt.ips,
            expires_at_ms: Some(receipt.expires_at_ms),
            stale_recovery: stale,
            is_elevated: elevated,
        };
    }

    #[cfg(windows)]
    if fs::read_to_string(hosts_file_path())
        .map(|content| content.contains(HOSTS_START_MARKER))
        .unwrap_or(false)
    {
        return ShieldStatus {
            os_active: true,
            domains_count: 0,
            ips_count: 0,
            domains: Vec::new(),
            ips: Vec::new(),
            expires_at_ms: None,
            stale_recovery: true,
            is_elevated: elevated,
        };
    }

    ShieldStatus {
        is_elevated: elevated,
        ..ShieldStatus::default()
    }
}

#[cfg(windows)]
mod win_impl {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, ERROR_CANCELLED};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject};
    use windows_sys::Win32::UI::Shell::{
        ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn quote_arg(s: &str) -> String {
        format!("\"{}\"", s.replace('"', "\\\""))
    }

    fn run_netsh(args: &[&str]) -> bool {
        Command::new("netsh")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }

    fn flush_dns() {
        let _ = Command::new("ipconfig")
            .arg("/flushdns")
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }

    fn delete_firewall_rules(rule_names: &[String]) {
        let mut names: BTreeSet<String> = rule_names
            .iter()
            .filter(|n| n.starts_with(FIREWALL_RULE_PREFIX))
            .cloned()
            .collect();
        // Also sweep deterministic slots 0..9 in case receipt was ever lost.
        for idx in 0..10 {
            names.insert(format!("{FIREWALL_RULE_PREFIX}{idx}"));
        }
        for name in names {
            let name_arg = format!("name={name}");
            let _ = run_netsh(&["advfirewall", "firewall", "delete", "rule", &name_arg]);
        }
    }

    pub fn apply_in_process(data_dir: &Path, plan: &ShieldPlan) -> Result<(), String> {
        let (domains, ips) = sanitize_plan(plan);
        let hosts_path = hosts_file_path();

        fs::create_dir_all(data_dir).map_err(|e| format!("create_dir_all failed: {e}"))?;
        let existing_hosts = fs::read_to_string(&hosts_path).unwrap_or_default();

        // Save a one-time clean hosts backup in %APPDATA% before our first edit.
        let backup_path = data_dir.join(HOSTS_BACKUP_FILE);
        if !backup_path.exists() {
            let clean_backup = strip_hosts_block(&existing_hosts);
            let _ = fs::write(&backup_path, clean_backup);
        }

        // 1. Update hosts file inside pop_OUT markers.
        let updated_hosts = rewrite_hosts_content(&existing_hosts, &domains);
        if updated_hosts != existing_hosts {
            fs::write(&hosts_path, updated_hosts.as_bytes())
                .map_err(|e| format!("failed to update Windows hosts file: {e}"))?;
        }

        // 2. Replace only pop_OUT_Shield_IPs_* outbound Windows Defender Firewall rules.
        let prev_rules = read_receipt(data_dir)
            .map(|r| r.rule_names)
            .unwrap_or_default();
        delete_firewall_rules(&prev_rules);

        let chunks = chunk_firewall_rules(&ips);
        let mut created_rules: Vec<String> = Vec::with_capacity(chunks.len());
        for (rule_name, remote_ips) in chunks {
            let name_arg = format!("name={rule_name}");
            let ip_arg = format!("remoteip={remote_ips}");
            let ok = run_netsh(&[
                "advfirewall",
                "firewall",
                "add",
                "rule",
                &name_arg,
                "dir=out",
                "action=block",
                &ip_arg,
                "enable=yes",
            ]);
            if !ok {
                return Err(format!(
                    "Windows Defender Firewall rejected rule {rule_name}"
                ));
            }
            created_rules.push(rule_name);
        }

        // 3. Flush Windows DNS cache so blocked domains take effect immediately.
        flush_dns();

        // 4. Write crash-recovery receipt atomically.
        if domains.is_empty() && created_rules.is_empty() {
            let _ = fs::remove_file(receipt_path(data_dir));
        } else {
            let receipt = ShieldReceipt {
                domains,
                ips,
                rule_names: created_rules,
                expires_at_ms: plan.expires_at_ms,
            };
            let json = serde_json::to_string_pretty(&receipt)
                .map_err(|e| format!("serialize receipt failed: {e}"))?;
            let tmp = data_dir.join("shield_receipt.json.tmp");
            fs::write(&tmp, json.as_bytes()).map_err(|e| format!("write receipt failed: {e}"))?;
            let dest = receipt_path(data_dir);
            if dest.exists() {
                let _ = fs::remove_file(&dest);
            }
            fs::rename(&tmp, &dest).map_err(|e| format!("rename receipt failed: {e}"))?;
        }

        Ok(())
    }

    pub fn clear_in_process(data_dir: &Path) -> Result<(), String> {
        let hosts_path = hosts_file_path();
        if let Ok(existing) = fs::read_to_string(&hosts_path) {
            let cleaned = strip_hosts_block(&existing);
            if cleaned != existing {
                fs::write(&hosts_path, cleaned.as_bytes())
                    .map_err(|e| format!("failed to clean Windows hosts file: {e}"))?;
            }
        }

        let prev_rules = read_receipt(data_dir)
            .map(|r| r.rule_names)
            .unwrap_or_default();
        delete_firewall_rules(&prev_rules);
        flush_dns();
        let _ = fs::remove_file(receipt_path(data_dir));
        Ok(())
    }

    /// Invoke our own compiled pop_OUT binary with Windows UAC (`runas`), hidden window.
    fn run_elevated_self(params: &str) -> Result<(), (bool, String)> {
        let exe = std::env::current_exe().map_err(|e| (false, format!("current_exe failed: {e}")))?;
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
                WaitForSingleObject(sei.hProcess, 60_000);
                let mut exit_code: u32 = 1;
                GetExitCodeProcess(sei.hProcess, &mut exit_code);
                CloseHandle(sei.hProcess);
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

    pub fn apply_os_shield(data_dir: &Path, plan: ShieldPlan) -> ShieldApplyResult {
        let (domains, ips) = sanitize_plan(&plan);
        if domains.is_empty() && ips.is_empty() {
            return ShieldApplyResult {
                ok: true,
                cancelled: false,
                message: "No domains or IPs to block".to_string(),
                status: get_shield_status(data_dir),
            };
        }

        let clean_plan = ShieldPlan {
            domains,
            ips,
            blocked_apps: plan.blocked_apps,
            expires_at_ms: plan.expires_at_ms,
        };

        if is_elevated() {
            return match apply_in_process(data_dir, &clean_plan) {
                Ok(()) => ShieldApplyResult {
                    ok: true,
                    cancelled: false,
                    message: "OS shield applied".to_string(),
                    status: get_shield_status(data_dir),
                },
                Err(err) => ShieldApplyResult {
                    ok: false,
                    cancelled: false,
                    message: err,
                    status: get_shield_status(data_dir),
                },
            };
        }

        let _ = fs::create_dir_all(data_dir);
        let plan_path = data_dir.join(PENDING_PLAN_FILE);
        let json = match serde_json::to_string(&clean_plan) {
            Ok(j) => j,
            Err(e) => {
                return ShieldApplyResult {
                    ok: false,
                    cancelled: false,
                    message: format!("serialize plan failed: {e}"),
                    status: get_shield_status(data_dir),
                };
            }
        };
        if let Err(e) = fs::write(&plan_path, json.as_bytes()) {
            return ShieldApplyResult {
                ok: false,
                cancelled: false,
                message: format!("write pending plan failed: {e}"),
                status: get_shield_status(data_dir),
            };
        }

        let params = format!(
            "--apply-shield {} {}",
            quote_arg(&data_dir.to_string_lossy()),
            quote_arg(&plan_path.to_string_lossy())
        );
        let res = run_elevated_self(&params);
        let _ = fs::remove_file(&plan_path);

        match res {
            Ok(()) => ShieldApplyResult {
                ok: true,
                cancelled: false,
                message: "OS shield applied".to_string(),
                status: get_shield_status(data_dir),
            },
            Err((cancelled, msg)) => ShieldApplyResult {
                ok: false,
                cancelled,
                message: msg,
                status: get_shield_status(data_dir),
            },
        }
    }

    pub fn clear_os_shield(data_dir: &Path) -> ShieldApplyResult {
        let current = get_shield_status(data_dir);
        if !current.os_active {
            return ShieldApplyResult {
                ok: true,
                cancelled: false,
                message: "Already clean".to_string(),
                status: current,
            };
        }

        if is_elevated() {
            return match clear_in_process(data_dir) {
                Ok(()) => ShieldApplyResult {
                    ok: true,
                    cancelled: false,
                    message: "OS shield cleared".to_string(),
                    status: get_shield_status(data_dir),
                },
                Err(err) => ShieldApplyResult {
                    ok: false,
                    cancelled: false,
                    message: err,
                    status: get_shield_status(data_dir),
                },
            };
        }

        let params = format!("--clear-shield {}", quote_arg(&data_dir.to_string_lossy()));
        match run_elevated_self(&params) {
            Ok(()) => ShieldApplyResult {
                ok: true,
                cancelled: false,
                message: "OS shield cleared".to_string(),
                status: get_shield_status(data_dir),
            },
            Err((cancelled, msg)) => ShieldApplyResult {
                ok: false,
                cancelled,
                message: msg,
                status: get_shield_status(data_dir),
            },
        }
    }
}

pub fn apply_os_shield(data_dir: &Path, plan: ShieldPlan) -> ShieldApplyResult {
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

pub fn clear_os_shield(data_dir: &Path) -> ShieldApplyResult {
    #[cfg(windows)]
    {
        win_impl::clear_os_shield(data_dir)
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

/// Handle elevated CLI subcommands (`--apply-shield`, `--clear-shield`) before launching GUI.
/// Returns `Some(exit_code)` when invoked as an elevated helper; `None` for normal GUI launch.
pub fn maybe_handle_cli_shield_args() -> Option<i32> {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 3 {
        return None;
    }
    match args[1].as_str() {
        "--apply-shield" if args.len() >= 4 => {
            #[cfg(windows)]
            {
                let data_dir = PathBuf::from(&args[2]);
                let plan_path = PathBuf::from(&args[3]);
                let plan_raw = match fs::read_to_string(&plan_path) {
                    Ok(s) => s,
                    Err(_) => return Some(2),
                };
                let plan: ShieldPlan = match serde_json::from_str(&plan_raw) {
                    Ok(p) => p,
                    Err(_) => return Some(3),
                };
                match win_impl::apply_in_process(&data_dir, &plan) {
                    Ok(()) => Some(0),
                    Err(_) => Some(4),
                }
            }
            #[cfg(not(windows))]
            {
                Some(0)
            }
        }
        "--clear-shield" => {
            #[cfg(windows)]
            {
                let data_dir = PathBuf::from(&args[2]);
                match win_impl::clear_in_process(&data_dir) {
                    Ok(()) => Some(0),
                    Err(_) => Some(5),
                }
            }
            #[cfg(not(windows))]
            {
                Some(0)
            }
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_public_ips_and_rejects_local_or_broad_ranges() {
        assert_eq!(
            validate_ip_or_cidr("198.51.100.14").as_deref(),
            Some("198.51.100.14")
        );
        assert_eq!(
            validate_ip_or_cidr("203.0.113.0/24").as_deref(),
            Some("203.0.113.0/24")
        );
        assert_eq!(
            validate_ip_or_cidr("2001:db8::1").as_deref(),
            Some("2001:db8::1")
        );
        assert_eq!(
            validate_ip_or_cidr("2001:db8::/32").as_deref(),
            Some("2001:db8::/32")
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

    #[test]
    fn protects_critical_windows_processes_and_domains() {
        assert!(is_protected_process("explorer.exe"));
        assert!(is_protected_process("C:\\Windows\\System32\\taskmgr.exe"));
        assert!(is_protected_process("pop_out.exe"));
        assert!(!is_protected_process("steam.exe"));

        assert_eq!(validate_domain("localhost"), None);
        assert_eq!(validate_domain("msftconnecttest.com"), None);
        assert_eq!(validate_domain("dev.local"), None);
        assert_eq!(validate_domain("bad host.com"), None);
        assert_eq!(
            validate_domain("YouTube.COM").as_deref(),
            Some("youtube.com")
        );
    }

    #[test]
    fn hosts_rewriter_preserves_user_lines_and_strips_cleanly() {
        let orig = "# Windows default hosts\r\n127.0.0.1 my-local-dev.test\r\n";
        let domains = vec!["youtube.com".to_string(), "www.youtube.com".to_string()];

        let blocked = rewrite_hosts_content(orig, &domains);
        assert!(blocked.contains("127.0.0.1 my-local-dev.test"));
        assert!(blocked.contains(HOSTS_START_MARKER));
        assert!(blocked.contains("0.0.0.0 youtube.com"));
        assert!(blocked.contains(":: www.youtube.com"));
        assert!(blocked.contains(HOSTS_END_MARKER));

        // Applying twice never duplicates markers
        let blocked_again = rewrite_hosts_content(&blocked, &domains);
        assert_eq!(blocked_again.matches(HOSTS_START_MARKER).count(), 1);

        // Stripping restores exact user lines
        let restored = strip_hosts_block(&blocked_again);
        assert_eq!(restored, orig);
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
}
