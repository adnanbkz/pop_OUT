//! What the Focus Shield may block: domains, IP ranges and apps. Whatever a preset says, Windows
//! itself, this computer and the home network are never on the list.
use crate::js::{is_space, number, trim};
use crate::matching::sorted_set;
use crate::raw::Raw;
use crate::title::{normalize_entry, normalize_process, shares_its_address};
use crate::types::{BlockMode, Preset, Session};
use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Programs that are never minimized, closed or blocked.
const PROTECTED_PROCESSES: [&str; 23] = [
    "explorer.exe",
    "taskmgr.exe",
    "svchost.exe",
    "csrss.exe",
    "winlogon.exe",
    "lsass.exe",
    "dwm.exe",
    "services.exe",
    "smss.exe",
    "wininit.exe",
    "system",
    "registry",
    "conhost.exe",
    "control.exe",
    "mmc.exe",
    "regedit.exe",
    "shellexperiencehost.exe",
    "startmenuexperiencehost.exe",
    "searchhost.exe",
    "lockapp.exe",
    "logonui.exe",
    "pop-out-windows.exe",
    "pop_out.exe",
];

/// Addresses Windows needs to know it is online and to update itself, with everything under them.
const PROTECTED_DOMAINS: [&str; 7] = [
    "localhost",
    "localhost.localdomain",
    "local",
    "msftconnecttest.com",
    "msftncsi.com",
    "windowsupdate.com",
    "update.microsoft.com",
];

/// The addresses behind the words people write in a preset.
fn known_domains(entry: &str) -> Option<&'static [&'static str]> {
    Some(match entry {
        "youtube" | "youtube.com" => &[
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "youtu.be",
        ],
        "youtu.be" => &["youtu.be", "youtube.com", "www.youtube.com"],
        "tiktok" | "tiktok.com" => &["tiktok.com", "www.tiktok.com", "m.tiktok.com"],
        "instagram" | "instagram.com" => &["instagram.com", "www.instagram.com"],
        "reddit" | "reddit.com" => &["reddit.com", "www.reddit.com", "old.reddit.com"],
        "netflix" | "netflix.com" => &["netflix.com", "www.netflix.com"],
        "twitch" | "twitch.tv" => &["twitch.tv", "www.twitch.tv", "m.twitch.tv"],
        "x.com" | "twitter" | "twitter.com" => {
            &["x.com", "www.x.com", "twitter.com", "www.twitter.com"]
        }
        "facebook" | "facebook.com" => &[
            "facebook.com",
            "www.facebook.com",
            "m.facebook.com",
            "fb.com",
        ],
        "prime video" => &["primevideo.com", "www.primevideo.com"],
        "disney+" => &["disneyplus.com", "www.disneyplus.com"],
        "discord" | "discord.exe" => &["discord.com", "www.discord.com"],
        "whatsapp" | "whatsapp.exe" => &["web.whatsapp.com"],
        "telegram" | "telegram.exe" => &["web.telegram.org"],
        "steam" | "steam.exe" => &["store.steampowered.com", "steamcommunity.com"],
        "epicgames" | "epic games" | "epicgameslauncher.exe" => &["store.epicgames.com"],
        "roblox" | "robloxplayerbeta.exe" => &["roblox.com", "www.roblox.com"],
        "spotify" | "spotify.exe" => &["open.spotify.com"],
        _ => return None,
    })
}

/// "example.com": labels of letters, digits and inner hyphens, and an ending of letters only.
fn is_hostname(host: &str) -> bool {
    let is_label = |label: &str| {
        (1..=63).contains(&label.len())
            && label
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            && !label.starts_with('-')
            && !label.ends_with('-')
    };
    let Some((name, ending)) = host.rsplit_once('.') else {
        return false;
    };
    (3..=253).contains(&host.len())
        && name.split('.').all(is_label)
        && (2..=24).contains(&ending.len())
        && ending.bytes().all(|b| b.is_ascii_lowercase())
}

pub fn is_protected_process(process: &str) -> bool {
    PROTECTED_PROCESSES.contains(&normalize_process(process).as_str())
}

pub fn is_protected_domain(domain: &str) -> bool {
    let clean = normalize_entry(domain);
    clean.is_empty()
        || PROTECTED_DOMAINS.iter().any(|protected| {
            clean
                .strip_suffix(protected)
                .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
        })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum IpError {
    Invalid,
    /// It holds this computer, a home network or another reserved address.
    ProtectedLocal,
    TooBroad,
}

impl IpError {
    pub fn as_str(self) -> &'static str {
        match self {
            IpError::Invalid => "invalid",
            IpError::ProtectedLocal => "protected_local",
            IpError::TooBroad => "too_broad",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct IpTarget {
    pub normalized: String,
    pub is_v6: bool,
    pub is_cidr: bool,
}

/// `{ok: true, normalized, family, isCidr}` or `{ok: false, reason}`.
pub struct IpAnswer(pub Result<IpTarget, IpError>);

impl Serialize for IpAnswer {
    fn serialize<S: Serializer>(&self, out: S) -> Result<S::Ok, S::Error> {
        let mut answer = out.serialize_struct("IpAnswer", 4)?;
        answer.serialize_field("ok", &self.0.is_ok())?;
        match &self.0 {
            Ok(ip) => {
                answer.serialize_field("normalized", &ip.normalized)?;
                answer.serialize_field("family", if ip.is_v6 { "v6" } else { "v4" })?;
                answer.serialize_field("isCidr", &ip.is_cidr)?;
            }
            Err(reason) => answer.serialize_field("reason", reason.as_str())?,
        }
        answer.end()
    }
}

/// Ranges the block must never touch: first address and how many bits are fixed. The same list is
/// in `desktop/src-tauri/src/shield.rs`, which checks again before it writes anything.
const RESERVED_IPV4: [([u8; 4], u32); 13] = [
    ([0, 0, 0, 0], 8),       // unspecified
    ([10, 0, 0, 0], 8),      // private network
    ([100, 64, 0, 0], 10),   // shared by phone companies
    ([127, 0, 0, 0], 8),     // this computer
    ([169, 254, 0, 0], 16),  // link-local
    ([172, 16, 0, 0], 12),   // private network
    ([192, 0, 0, 0], 24),    // IETF protocols
    ([192, 0, 2, 0], 24),    // documentation
    ([192, 168, 0, 0], 16),  // private network
    ([198, 18, 0, 0], 15),   // speed tests
    ([198, 51, 100, 0], 24), // documentation
    ([203, 0, 113, 0], 24),  // documentation
    ([224, 0, 0, 0], 3),     // multicast, reserved, broadcast
];

fn parse_ipv4(address: &str) -> Option<[u8; 4]> {
    let mut parts = address.split('.');
    let mut out = [0; 4];
    for slot in &mut out {
        let part = parts.next()?;
        let is_number = (1..=3).contains(&part.len()) && part.bytes().all(|b| b.is_ascii_digit());
        // "010" is 8 for some programs and 10 for others.
        if !is_number || (part.len() > 1 && part.starts_with('0')) {
            return None;
        }
        *slot = part.parse().ok()?;
    }
    parts.next().is_none().then_some(out)
}

/// First and last address of a range, whichever address inside it was typed.
fn ipv4_range(ip: [u8; 4], prefix: u32) -> (u32, u32) {
    let rest = u32::MAX.checked_shr(prefix).unwrap_or(0);
    let first = u32::from_be_bytes(ip) & !rest;
    (first, first | rest)
}

/// Looks at the whole range: 192.0.0.0/8 starts on a public address but holds every home router.
fn touches_reserved_ipv4(ip: [u8; 4], prefix: u32) -> bool {
    let (first, last) = ipv4_range(ip, prefix);
    RESERVED_IPV4.iter().any(|&(base, fixed)| {
        let (reserved_first, reserved_last) = ipv4_range(base, fixed);
        first <= reserved_last && reserved_first <= last
    })
}

fn parse_ipv6(address: &str) -> Option<[u16; 8]> {
    if !address.contains(':') {
        return None;
    }
    let groups = |half: &str| -> Option<Vec<u16>> {
        if half.is_empty() {
            return Some(Vec::new());
        }
        let group = |text: &str| {
            let is_hex =
                (1..=4).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_hexdigit());
            is_hex.then(|| u16::from_str_radix(text, 16).ok())?
        };
        half.split(':').map(group).collect()
    };
    let Some((left, right)) = address.split_once("::") else {
        return groups(address)?.try_into().ok();
    };
    if right.contains("::") {
        return None;
    }
    let (left, right) = (groups(left)?, groups(right)?);
    if left.len() + right.len() > 7 {
        return None;
    }
    let mut out = [0; 8];
    out[..left.len()].copy_from_slice(&left);
    out[8 - right.len()..].copy_from_slice(&right);
    Some(out)
}

/// The public internet is 2000::/3; only the documentation ranges inside it are reserved. Ranges
/// wider than /32 are refused before this, so the first 32 bits decide for the whole range.
fn touches_reserved_ipv6([a, b, ..]: [u16; 8]) -> bool {
    let is_public = a & 0xe000 == 0x2000;
    let is_documentation = (a == 0x2001 && b == 0x0db8) || (a == 0x3fff && b < 0x1000);
    !is_public || is_documentation
}

/// Checks one address or range ("9.9.9.9", "1.1.1.0/24", "2606:4700::1111").
pub fn validate_ip_or_cidr(raw: &str) -> Result<IpTarget, IpError> {
    let text = trim(raw).to_lowercase();
    if text.is_empty() || text.contains(is_space) {
        return Err(IpError::Invalid);
    }
    let (address, mask) = match text.split_once('/') {
        Some((address, mask)) => (address, Some(mask)),
        None => (text.as_str(), None),
    };
    let prefix = match mask {
        Some(mask) if (1..=3).contains(&mask.len()) && mask.bytes().all(|b| b.is_ascii_digit()) => {
            Some(mask.parse::<u32>().map_err(|_| IpError::Invalid)?)
        }
        Some(_) => return Err(IpError::Invalid),
        None => None,
    };
    let (is_v6, all_bits, widest) = if parse_ipv4(address).is_some() {
        (false, 32, 8)
    } else {
        (true, 128, 32)
    };
    let bits = prefix.unwrap_or(all_bits);
    let is_reserved = match (parse_ipv4(address), parse_ipv6(address)) {
        (Some(v4), _) => touches_reserved_ipv4(v4, bits),
        (None, Some(v6)) => touches_reserved_ipv6(v6),
        (None, None) => return Err(IpError::Invalid),
    };
    if bits > all_bits {
        return Err(IpError::Invalid);
    }
    if bits < widest {
        return Err(IpError::TooBroad);
    }
    if is_reserved {
        return Err(IpError::ProtectedLocal);
    }
    let normalized = prefix.map_or(address.to_string(), |bits| format!("{address}/{bits}"));
    Ok(IpTarget {
        normalized,
        is_v6,
        is_cidr: prefix.is_some(),
    })
}

/// The addresses to block for a preset's Blocked list.
pub fn extract_block_domains(blocked_keywords: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for raw in blocked_keywords {
        let entry = normalize_entry(raw);
        if let Some(known) = known_domains(&entry) {
            out.extend(known.iter().map(|domain| domain.to_string()));
            continue;
        }
        // Windows blocks a whole address. For Google Sheets that would take Google Docs too, which may
        // be work, so only its windows are put away, as when it is written "google sheets".
        if entry.ends_with(".exe") || shares_its_address(&entry) {
            continue;
        }
        let host = entry.split(['/', '?', '#', ':']).next().unwrap_or_default();
        if !is_hostname(host) || is_protected_domain(host) {
            continue;
        }
        out.push(host.to_string());
        if host.matches('.').count() == 1 && !host.starts_with("www.") {
            out.push(format!("www.{host}"));
        }
    }
    sorted_set(out)
}

#[derive(Clone, Debug, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShieldPlan {
    pub domains: Vec<String>,
    pub ips: Vec<String>,
    pub blocked_apps: Vec<String>,
    #[serde(serialize_with = "number")]
    pub expires_at_ms: f64,
}

pub fn build_shield_plan(preset: &Preset, expires_at_ms: f64) -> ShieldPlan {
    // An address typed in the Blocked list counts too.
    let typed_ips = preset
        .blocked_ips
        .iter()
        .flatten()
        .chain(&preset.blocked_keywords);
    let ips = typed_ips
        .filter_map(|raw| validate_ip_or_cidr(raw).ok())
        .map(|ip| ip.normalized)
        .collect();
    let apps = preset
        .blocked_keywords
        .iter()
        .map(|raw| normalize_process(raw));
    ShieldPlan {
        domains: extract_block_domains(&preset.blocked_keywords),
        ips: sorted_set(ips),
        blocked_apps: sorted_set(
            apps.filter(|app| app.ends_with(".exe") && !is_protected_process(app))
                .collect(),
        ),
        expires_at_ms,
    }
}

/// How long a plan outlives the session's goal (breaks, a slow last check).
pub const SHIELD_PLAN_MARGIN_MS: f64 = 5.0 * 60_000.0;

/// The network block for a Strict session, or None when there is nothing to block.
pub fn session_shield_plan(preset: &Preset, now: f64, left_ms: f64) -> Option<ShieldPlan> {
    let plan = build_shield_plan(preset, now + left_ms.max(0.0) + SHIELD_PLAN_MARGIN_MS);
    (!plan.domains.is_empty() || !plan.ips.is_empty()).then_some(plan)
}

/// The block to turn back on for a session picked up at the next launch. Only if it was on when it
/// was saved: whoever declined Windows' prompt is not asked again.
pub fn restored_session_shield_plan(
    session: Option<&Session>,
    block_mode: BlockMode,
    os_active: bool,
    preset: Option<&Preset>,
    now: f64,
) -> Option<ShieldPlan> {
    let session = session.filter(|s| !s.done && s.network_block_on == Some(true))?;
    if block_mode != BlockMode::Strict || os_active {
        return None;
    }
    let left_ms = session.goal_min * 60_000.0 - session.focused_ms;
    if left_ms > 0.0 {
        session_shield_plan(preset?, now, left_ms)
    } else {
        None
    }
}

/// One spelling per target, to compare our list with the one Windows reports.
fn ip_key(raw: &str) -> Option<String> {
    let text = trim(raw).to_lowercase();
    let (address, mask) = match text.split_once('/') {
        Some((address, mask)) => (address, format!("/{}", mask.parse::<u64>().unwrap_or(0))),
        None => (text.as_str(), String::new()),
    };
    if let Some(v4) = parse_ipv4(address) {
        return Some(format!("{v4:?}{mask}"));
    }
    parse_ipv6(address).map(|v6| format!("{v6:?}{mask}"))
}

/// The network block that is on right now, as Windows reports it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct InstalledShield {
    pub os_active: bool,
    pub domains: Vec<String>,
    pub ips: Vec<String>,
    pub expires_at_ms: Option<f64>,
}

impl InstalledShield {
    pub fn from_raw(raw: &Raw) -> InstalledShield {
        InstalledShield {
            os_active: raw.get("osActive").is_truthy(),
            domains: raw.get("domains").texts(),
            ips: raw.get("ips").texts(),
            expires_at_ms: raw.get("expiresAtMs").number(),
        }
    }
}

/// The preset was just taught to allow something: the block without what it no longer blocks, or
/// None when nothing changes. Nothing is ever added here, so no admin prompt is needed, and what
/// cannot be compared stays blocked.
pub fn shield_plan_after_teaching(
    installed: &InstalledShield,
    preset: &Preset,
    fallback_expires_at_ms: f64,
) -> Option<ShieldPlan> {
    if !installed.os_active {
        return None;
    }
    let wanted = build_shield_plan(preset, 0.0);
    let wanted_ips: Vec<_> = wanted.ips.iter().map(|ip| ip_key(ip)).collect();
    let domains: Vec<_> = installed
        .domains
        .iter()
        .filter(|domain| wanted.domains.contains(domain))
        .cloned()
        .collect();
    let still_blocked = |ip: &&String| {
        let key = ip_key(ip);
        key.is_none() || wanted_ips.contains(&key)
    };
    let ips: Vec<_> = installed
        .ips
        .iter()
        .filter(still_blocked)
        .cloned()
        .collect();
    if domains.len() == installed.domains.len() && ips.len() == installed.ips.len() {
        return None;
    }
    let expires_at_ms = installed
        .expires_at_ms
        .filter(|&at| at != 0.0)
        .unwrap_or(fallback_expires_at_ms);
    Some(ShieldPlan {
        domains,
        ips,
        blocked_apps: wanted.blocked_apps,
        expires_at_ms,
    })
}
