//! Сеть: состояние NetworkManager через nmcli, Wi-Fi операции через helper.

use std::collections::HashMap;
use std::process::{Command, Stdio};

use serde::Serialize;
use tauri::AppHandle;

use crate::process::{run_blocking, run_helper};

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDevice {
    pub device: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub state: String,
    pub connection: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiNetwork {
    pub ssid: String,
    pub signal: i64,
    pub security: String,
    pub active: bool,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkState {
    pub available: bool,
    pub wifi_enabled: bool,
    pub connected: bool,
    pub connection: String,
    pub devices: Vec<NetworkDevice>,
    pub wifi_networks: Vec<WifiNetwork>,
    pub error: String,
}

fn nmcli(args: &[&str]) -> Result<String, String> {
    let output = Command::new("nmcli")
        .args(args)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .output()
        .map_err(|err| {
            if err.kind() == std::io::ErrorKind::NotFound {
                "NetworkManager (nmcli) не установлен".to_string()
            } else {
                format!("Не удалось запустить nmcli: {err}")
            }
        })?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !stderr.is_empty() {
            Err(stderr)
        } else if !stdout.is_empty() {
            Err(stdout)
        } else {
            Err(format!(
                "nmcli: код выхода {}",
                output.status.code().unwrap_or(-1)
            ))
        }
    }
}

/// Разбивает строку terse-вывода nmcli по `:` с учётом экранирования `\:` и `\\`.
pub fn split_nmcli_fields(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = line.chars();
    while let Some(ch) = chars.next() {
        match ch {
            '\\' => match chars.next() {
                Some(next) => current.push(next),
                None => current.push('\\'),
            },
            ':' => fields.push(std::mem::take(&mut current)),
            _ => current.push(ch),
        }
    }
    fields.push(current);
    fields
}

fn is_active_state(state: &str) -> bool {
    state == "connected" || state.starts_with("connected ")
}

/// `nmcli -t -f DEVICE,TYPE,STATE,CONNECTION device status`.
pub fn parse_devices(output: &str) -> Vec<NetworkDevice> {
    let mut devices = Vec::new();
    for line in output.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let fields = split_nmcli_fields(line);
        if fields.len() < 4 {
            continue;
        }
        let device = fields[0].trim().to_string();
        let kind = fields[1].trim().to_string();
        let state = fields[2].trim().to_string();
        let mut connection = fields[3].trim().to_string();
        if connection == "--" {
            connection.clear();
        }
        if device.is_empty() || kind == "loopback" || device == "lo" {
            continue;
        }
        devices.push(NetworkDevice {
            device,
            kind,
            state,
            connection,
        });
    }
    devices
}

/// `nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY device wifi list --rescan no`.
/// Дубли SSID схлопываются по максимальному сигналу, активные сети идут первыми.
pub fn parse_wifi_list(output: &str) -> Vec<WifiNetwork> {
    let mut by_ssid: HashMap<String, WifiNetwork> = HashMap::new();
    for line in output.lines() {
        if line.trim().is_empty() {
            continue;
        }
        let fields = split_nmcli_fields(line);
        if fields.len() < 4 {
            continue;
        }
        let in_use = fields[0].trim().to_string();
        let ssid = fields[1].trim().to_string();
        if ssid.is_empty() {
            continue;
        }
        let signal = fields[2]
            .trim()
            .parse::<i64>()
            .unwrap_or(0)
            .clamp(0, 100);
        let security_raw = fields[3].trim();
        let security = if security_raw.is_empty()
            || security_raw == "--"
            || security_raw.eq_ignore_ascii_case("none")
        {
            String::new()
        } else {
            security_raw.to_string()
        };
        let active = in_use.contains('*');
        match by_ssid.get_mut(&ssid) {
            Some(existing) => {
                existing.active = existing.active || active;
                if signal > existing.signal {
                    existing.signal = signal;
                }
                if existing.security.is_empty() && !security.is_empty() {
                    existing.security = security;
                }
            }
            None => {
                by_ssid.insert(
                    ssid.clone(),
                    WifiNetwork {
                        ssid,
                        signal,
                        security,
                        active,
                    },
                );
            }
        }
    }
    let mut networks: Vec<WifiNetwork> = by_ssid.into_values().collect();
    networks.sort_by(|a, b| {
        b.active
            .cmp(&a.active)
            .then(b.signal.cmp(&a.signal))
            .then(a.ssid.cmp(&b.ssid))
    });
    networks
}

fn unavailable(message: String) -> NetworkState {
    NetworkState {
        available: false,
        error: message,
        ..NetworkState::default()
    }
}

/// Полное состояние сети. Никогда не паникует: при недоступном nmcli возвращает available=false.
pub fn current_network_state() -> NetworkState {
    let wifi = match nmcli(&["-t", "-f", "WIFI", "general"]) {
        Ok(output) => output,
        Err(err) => return unavailable(err),
    };
    let wifi_enabled = wifi
        .lines()
        .any(|line| line.trim().eq_ignore_ascii_case("enabled"));

    let mut error = String::new();
    let devices = match nmcli(&[
        "-t",
        "-f",
        "DEVICE,TYPE,STATE,CONNECTION",
        "device",
        "status",
    ]) {
        Ok(output) => parse_devices(&output),
        Err(err) => {
            error = err;
            Vec::new()
        }
    };

    let active_device = devices
        .iter()
        .find(|d| d.kind == "wifi" && is_active_state(&d.state) && !d.connection.is_empty())
        .or_else(|| {
            devices
                .iter()
                .find(|d| is_active_state(&d.state) && !d.connection.is_empty())
        })
        .or_else(|| devices.iter().find(|d| is_active_state(&d.state)));
    let connected = active_device.is_some();
    let connection = active_device
        .map(|d| d.connection.clone())
        .unwrap_or_default();

    let mut wifi_networks = Vec::new();
    if wifi_enabled {
        match nmcli(&[
            "-t",
            "-f",
            "IN-USE,SSID,SIGNAL,SECURITY",
            "device",
            "wifi",
            "list",
            "--rescan",
            "no",
        ]) {
            Ok(output) => wifi_networks = parse_wifi_list(&output),
            Err(err) => {
                if error.is_empty() {
                    error = err;
                }
            }
        }
    }

    NetworkState {
        available: true,
        wifi_enabled,
        connected,
        connection,
        devices,
        wifi_networks,
        error,
    }
}

async fn helper_then_state(
    app: AppHandle,
    label: &'static str,
    subcommand: &'static str,
    args: Vec<String>,
    stdin_data: Option<String>,
) -> Result<NetworkState, String> {
    run_blocking(label, move || {
        run_helper(&app, subcommand, &args, stdin_data.as_deref())
    })
    .await?;
    let state = tauri::async_runtime::spawn_blocking(current_network_state)
        .await
        .map_err(|err| format!("Не удалось прочитать состояние сети: {err}"))?;
    Ok(state)
}

#[tauri::command]
pub async fn get_network_state() -> NetworkState {
    match tauri::async_runtime::spawn_blocking(current_network_state).await {
        Ok(state) => state,
        Err(err) => unavailable(format!("Не удалось получить состояние сети: {err}")),
    }
}

#[tauri::command]
pub async fn set_wifi_radio(app: AppHandle, enabled: bool) -> Result<NetworkState, String> {
    let arg = if enabled { "on" } else { "off" };
    helper_then_state(
        app,
        "Переключение Wi-Fi",
        "set-wifi-radio",
        vec![arg.to_string()],
        None,
    )
    .await
}

#[tauri::command]
pub async fn scan_wifi(app: AppHandle) -> Result<NetworkState, String> {
    helper_then_state(app, "Сканирование Wi-Fi", "scan-wifi", Vec::new(), None).await
}

#[tauri::command]
pub async fn connect_wifi(
    app: AppHandle,
    ssid: String,
    password: String,
) -> Result<NetworkState, String> {
    if ssid.is_empty() {
        return Err("Не выбрана сеть".to_string());
    }
    if ssid.contains('\0') || password.contains('\0') {
        return Err("Некорректные параметры сети".to_string());
    }
    let payload = serde_json::json!({
        "ssid": ssid,
        "password": password,
    })
    .to_string();
    helper_then_state(
        app,
        "Подключение к Wi-Fi",
        "network-wifi-connect",
        Vec::new(),
        Some(payload),
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_escaped_terse_fields() {
        assert_eq!(
            split_nmcli_fields(r"*:Cafe\:Free:72:WPA2"),
            vec!["*".to_string(), "Cafe:Free".to_string(), "72".to_string(), "WPA2".to_string()]
        );
        assert_eq!(
            split_nmcli_fields(r" :Back\\slash:40:"),
            vec![" ".to_string(), r"Back\slash".to_string(), "40".to_string(), String::new()]
        );
        assert_eq!(split_nmcli_fields("plain"), vec!["plain".to_string()]);
    }

    #[test]
    fn parses_devices_and_skips_loopback() {
        let output = "\
wlan0:wifi:connected:Winly-Lab
eth0:ethernet:unavailable:
lo:loopback:connected (externally):lo
eth1:ethernet:connected:Wired\\: work
";
        let devices = parse_devices(output);
        assert_eq!(devices.len(), 3);
        assert_eq!(devices[0].device, "wlan0");
        assert_eq!(devices[0].kind, "wifi");
        assert_eq!(devices[0].state, "connected");
        assert_eq!(devices[0].connection, "Winly-Lab");
        assert_eq!(devices[1].connection, "");
        assert_eq!(devices[2].connection, "Wired: work");
    }

    #[test]
    fn dedupes_wifi_by_max_signal_and_sorts() {
        let output = "\
 :Guest:51:
 :Home_5G:70:WPA2
*:Winly-Lab:60:WPA2
 :Winly-Lab:88:WPA2
 :Home_5G:74:WPA2
:Cafe\\:Free:43:
 ::10:WPA2
";
        let networks = parse_wifi_list(output);
        assert_eq!(networks.len(), 4);
        assert_eq!(networks[0].ssid, "Winly-Lab");
        assert_eq!(networks[0].signal, 88);
        assert!(networks[0].active);
        assert_eq!(networks[1].ssid, "Home_5G");
        assert_eq!(networks[1].signal, 74);
        assert!(!networks[1].active);
        assert_eq!(networks[2].ssid, "Guest");
        assert_eq!(networks[2].security, "");
        assert_eq!(networks[3].ssid, "Cafe:Free");
    }
}
