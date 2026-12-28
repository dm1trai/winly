//! Обновления системы: `apt list --upgradable`, `dpkg-query`, refresh/upgrade через helper.

use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use regex::Regex;
use serde::Serialize;
use tauri::AppHandle;

use crate::process::{run_blocking, run_command, run_helper};

pub const UPDATES_SOURCE: &str = "Debian 13 trixie · security + updates";
const UPDATE_STAMP: &str = "/var/lib/apt/periodic/update-success-stamp";
const APT_LISTS_DIR: &str = "/var/lib/apt/lists";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateItem {
    pub package: String,
    pub new_version: String,
    pub old_version: String,
    pub description: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdatesState {
    pub items: Vec<UpdateItem>,
    pub checked_at: Option<String>,
    pub source: String,
}

fn upgradable_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^(\S+)/\S+\s+(\S+)\s+(?:\S+\s+)?\[upgradable from:\s*([^\]]+)\]")
            .expect("upgradable regex is valid")
    })
}

/// Разбирает строки `apt list --upgradable` (LC_ALL=C):
/// `pkg/suite new_version arch [upgradable from: old_version]`.
pub fn parse_upgradable(output: &str) -> Vec<(String, String, String)> {
    let mut items = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for line in output.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Some(caps) = upgradable_regex().captures(line) else {
            continue;
        };
        let package = caps.get(1).map(|m| m.as_str()).unwrap_or("").trim();
        let new_version = caps.get(2).map(|m| m.as_str()).unwrap_or("").trim();
        let old_version = caps.get(3).map(|m| m.as_str()).unwrap_or("").trim();
        if package.is_empty() || new_version.is_empty() {
            continue;
        }
        if !seen.insert(package.to_string()) {
            continue;
        }
        items.push((
            package.to_string(),
            new_version.to_string(),
            old_version.to_string(),
        ));
    }
    items
}

/// Имя пакета для dpkg-query: `name` или `name:arch`.
fn is_safe_package_token(package: &str) -> bool {
    fn name_ok(value: &str) -> bool {
        let bytes = value.as_bytes();
        if bytes.len() < 2 {
            return false;
        }
        if !(bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit()) {
            return false;
        }
        bytes
            .iter()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(*b, b'+' | b'.' | b'-'))
    }
    match package.split_once(':') {
        Some((name, arch)) => {
            name_ok(name)
                && !arch.is_empty()
                && arch
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        }
        None => name_ok(package),
    }
}

/// Краткое описание пакета из dpkg-query `${binary:Summary}`; при неудаче — имя пакета.
pub fn package_summary(package: &str) -> String {
    if !is_safe_package_token(package) {
        return package.to_string();
    }
    match run_command("dpkg-query", &["-W", "-f", r"${binary:Summary}", package]) {
        Ok(text) => {
            let summary = text.trim();
            if summary.is_empty() {
                package.to_string()
            } else {
                summary.to_string()
            }
        }
        Err(_) => package.to_string(),
    }
}

fn civil_from_days(days_since_epoch: i64) -> (i64, u32, u32) {
    let z = days_since_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    (year, month as u32, day as u32)
}

/// Unix-время в UTC RFC3339: `YYYY-MM-DDTHH:MM:SSZ`.
pub fn format_rfc3339_utc(unix_secs: u64) -> String {
    let days = (unix_secs / 86_400) as i64;
    let secs_of_day = unix_secs % 86_400;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}Z",
        secs_of_day / 3600,
        (secs_of_day % 3600) / 60,
        secs_of_day % 60
    )
}

fn mtime_rfc3339(path: &Path) -> Option<String> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    let secs = modified.duration_since(UNIX_EPOCH).ok()?.as_secs();
    Some(format_rfc3339_utc(secs))
}

/// Время последней успешной проверки обновлений:
/// mtime /var/lib/apt/periodic/update-success-stamp, иначе самый свежий файл /var/lib/apt/lists.
pub fn updates_checked_at() -> Option<String> {
    let stamp = Path::new(UPDATE_STAMP);
    if let Some(value) = mtime_rfc3339(stamp) {
        return Some(value);
    }
    let entries = fs::read_dir(APT_LISTS_DIR).ok()?;
    let mut newest: Option<(SystemTime, String)> = None;
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name == "lock" || name == "partial" || name == "auxfiles" || name.starts_with('.') || name.ends_with(".lock") {
            continue;
        }
        let path = entry.path();
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let Ok(modified) = meta.modified() else {
            continue;
        };
        if newest.as_ref().map(|(time, _)| modified > *time).unwrap_or(true) {
            newest = Some((modified, path.to_string_lossy().into_owned()));
        }
    }
    let (_, path) = newest?;
    mtime_rfc3339(Path::new(&path))
}

pub fn collect_updates() -> UpdatesState {
    let mut items: Vec<UpdateItem> = Vec::new();
    if let Ok(output) = run_command("apt", &["list", "--upgradable"]) {
        for (package, new_version, old_version) in parse_upgradable(&output) {
            let description = package_summary(&package);
            items.push(UpdateItem {
                package,
                new_version,
                old_version,
                description,
            });
        }
    }
    items.sort_by(|a, b| a.package.cmp(&b.package));
    UpdatesState {
        items,
        checked_at: updates_checked_at(),
        source: UPDATES_SOURCE.to_string(),
    }
}

#[tauri::command]
pub async fn get_updates() -> UpdatesState {
    match tauri::async_runtime::spawn_blocking(collect_updates).await {
        Ok(state) => state,
        Err(_) => UpdatesState {
            items: Vec::new(),
            checked_at: None,
            source: UPDATES_SOURCE.to_string(),
        },
    }
}

#[tauri::command]
pub async fn refresh_updates(app: AppHandle) -> Result<String, String> {
    run_blocking("Обновление списков пакетов", move || {
        run_helper(&app, "apt-update", &[], None)
    })
    .await
}

#[tauri::command]
pub async fn install_updates(app: AppHandle) -> Result<String, String> {
    run_blocking("Установка обновлений", move || {
        run_helper(&app, "apt-upgrade", &[], None)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_apt_list_output() {
        let output = "\
Listing...
firefox-esr/stable-security 140.6.0esr-1~deb13u1 amd64 [upgradable from: 140.5.0esr-1~deb13u1]
libwebkit2gtk-4.1-0/stable 2.52.7-1~deb13u1 amd64 [upgradable from: 2.52.6-1~deb13u1]
vlc/stable 3.0.21-0+deb13u2 i386 [upgradable from: 3.0.21-0+deb13u1]
dpkg/stable 1.22.21 amd64 [upgradable from: 1.22.20]
garbage line
";
        let items = parse_upgradable(output);
        assert_eq!(items.len(), 4);
        assert_eq!(
            items[0],
            ("firefox-esr".into(), "140.6.0esr-1~deb13u1".into(), "140.5.0esr-1~deb13u1".into())
        );
        assert_eq!(items[2].0, "vlc");
        assert_eq!(items[3].0, "dpkg");
    }

    #[test]
    fn formats_rfc3339_utc() {
        assert_eq!(format_rfc3339_utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(format_rfc3339_utc(1_700_000_000), "2023-11-14T22:13:20Z");
        assert_eq!(format_rfc3339_utc(1_709_164_800), "2024-02-29T00:00:00Z");
        assert_eq!(format_rfc3339_utc(1_735_689_599), "2024-12-31T23:59:59Z");
    }

    #[test]
    fn package_token_safety() {
        assert!(is_safe_package_token("firefox-esr"));
        assert!(is_safe_package_token("libc6:amd64"));
        assert!(!is_safe_package_token("--help"));
        assert!(!is_safe_package_token("foo;bar"));
        assert!(!is_safe_package_token("Foo"));
    }
}
