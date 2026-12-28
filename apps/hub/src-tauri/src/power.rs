//! Питание: батарея из sysfs, профили power-profiles-daemon, блокировка/выход/перезагрузка.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::Serialize;
use tauri::AppHandle;

use crate::process::{run_blocking, run_command, run_helper};
use crate::theme;

pub const POWER_PROFILES: [&str; 3] = ["performance", "balanced", "power-saver"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryState {
    pub available: bool,
    pub percent: u8,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerState {
    pub battery: BatteryState,
    pub profile: String,
    pub profiles: Vec<String>,
    pub available: bool,
}

fn no_battery() -> BatteryState {
    BatteryState {
        available: false,
        percent: 0,
        status: String::new(),
    }
}

/// Батареи /sys/class/power_supply/BAT*: capacity и status.
pub fn read_battery() -> BatteryState {
    let Ok(entries) = fs::read_dir("/sys/class/power_supply") else {
        return no_battery();
    };
    let mut batteries: Vec<PathBuf> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .map(|name| name.starts_with("BAT"))
                .unwrap_or(false)
        })
        .collect();
    batteries.sort();

    let mut count: u32 = 0;
    let mut sum: u32 = 0;
    let mut status = String::new();
    for path in batteries {
        let Ok(capacity_text) = fs::read_to_string(path.join("capacity")) else {
            continue;
        };
        let Ok(capacity) = capacity_text.trim().parse::<u32>() else {
            continue;
        };
        count += 1;
        sum += capacity.min(100);
        if status.is_empty() {
            if let Ok(text) = fs::read_to_string(path.join("status")) {
                let value = text.trim();
                if !value.is_empty() {
                    status = value.to_string();
                }
            }
        }
    }
    if count == 0 {
        return no_battery();
    }
    BatteryState {
        available: true,
        percent: (sum / count).min(100) as u8,
        status,
    }
}

/// Разбирает `powerprofilesctl list`; возвращает доступные профили в каноническом порядке.
pub fn parse_profile_list(output: &str) -> Vec<String> {
    let mut found = [false; 3];
    for line in output.lines() {
        let trimmed = line.trim();
        let trimmed = trimmed.strip_prefix('*').map(str::trim).unwrap_or(trimmed);
        let name = trimmed.strip_suffix(':').unwrap_or(trimmed).trim();
        for (index, profile) in POWER_PROFILES.iter().enumerate() {
            if name == *profile {
                found[index] = true;
            }
        }
    }
    POWER_PROFILES
        .iter()
        .enumerate()
        .filter(|(index, _)| found[*index])
        .map(|(_, profile)| profile.to_string())
        .collect()
}

pub fn current_power_state() -> PowerState {
    let battery = read_battery();
    let listed = run_command("powerprofilesctl", &["list"])
        .map(|output| parse_profile_list(&output))
        .unwrap_or_default();
    if listed.is_empty() {
        return PowerState {
            battery,
            profile: "balanced".to_string(),
            profiles: vec!["balanced".to_string()],
            available: false,
        };
    }
    let mut profiles = listed;
    let mut profile = run_command("powerprofilesctl", &["get"])
        .map(|output| output.trim().to_string())
        .unwrap_or_default();
    if profile.is_empty() {
        profile = "balanced".to_string();
    }
    if !profiles.contains(&profile) {
        profiles.insert(0, profile.clone());
    }
    PowerState {
        battery,
        profile,
        profiles,
        available: true,
    }
}

#[tauri::command]
pub fn get_power_state() -> PowerState {
    current_power_state()
}

#[tauri::command]
pub fn set_power_profile(profile: String) -> Result<PowerState, String> {
    if !POWER_PROFILES.contains(&profile.as_str()) {
        return Err("Профиль питания недоступен".to_string());
    }
    run_command("powerprofilesctl", &["set", &profile])
        .map_err(|err| format!("Не удалось переключить профиль питания: {err}"))?;
    Ok(current_power_state())
}

fn spawn_lock() -> Result<(), String> {
    let theme = theme::load_theme();
    let wallpaper = format!(
        "/usr/share/backgrounds/winly/win{}-{}.png",
        theme.edition, theme.color_mode
    );
    let mut command = Command::new("i3lock");
    if Path::new(&wallpaper).is_file() {
        command.args(["-i", wallpaper.as_str(), "-n"]);
    } else {
        command.args(["-c", "071426"]);
    }
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    command
        .spawn()
        .map(|_child| ())
        .map_err(|err| format!("Не удалось запустить i3lock: {err}"))
}

fn logout() -> Result<(), String> {
    let session = std::env::var("XDG_SESSION_ID")
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "Не удалось определить идентификатор сеанса".to_string())?;
    if !session
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("Некорректный идентификатор сеанса".to_string());
    }
    run_command("loginctl", &["terminate-session", &session])
        .map_err(|err| format!("Не удалось завершить сеанс: {err}"))?;
    Ok(())
}

fn power_action_blocking(app: &AppHandle, action: &str) -> Result<(), String> {
    match action {
        "lock" => spawn_lock(),
        "logout" => logout(),
        "reboot" | "shutdown" | "suspend" => {
            run_helper(app, "power", &[action.to_string()], None)?;
            Ok(())
        }
        _ => Err("Неизвестное действие питания".to_string()),
    }
}

#[tauri::command]
pub async fn power_action(app: AppHandle, action: String) -> Result<String, String> {
    let label = match action.as_str() {
        "lock" => "Блокировка экрана",
        "logout" => "Выход из сеанса",
        "reboot" => "Перезагрузка",
        "shutdown" => "Завершение работы",
        "suspend" => "Спящий режим",
        _ => return Err("Неизвестное действие питания".to_string()),
    };
    let action_for_task = action.clone();
    run_blocking("Выполнение действия питания", move || {
        power_action_blocking(&app, &action_for_task)
    })
    .await?;
    Ok(format!("{label}: запрошено в Winly"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_profile_list_in_canonical_order() {
        let output = "\
* balanced:
    CpuDriver:  amd_pstate
    PlatformDriver: platform_profile
  power-saver:
    CpuDriver:  amd_pstate
  performance:
    CpuDriver:  amd_pstate
";
        assert_eq!(
            parse_profile_list(output),
            vec!["performance".to_string(), "balanced".to_string(), "power-saver".to_string()]
        );
    }

    #[test]
    fn parses_partial_profile_list() {
        let output = "* balanced:\n    CpuDriver: intel_pstate\n";
        assert_eq!(parse_profile_list(output), vec!["balanced".to_string()]);
        assert!(parse_profile_list("").is_empty());
    }
}
