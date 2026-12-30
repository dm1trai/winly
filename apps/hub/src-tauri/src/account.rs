//! Учётная запись пользователя, имя компьютера и завершение OOBE.

use std::env;
use std::fs;
use std::process::Command;

use serde::Serialize;
use tauri::AppHandle;

use crate::process::{run_blocking, run_helper};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountState {
    pub username: String,
    pub full_name: String,
    pub hostname: String,
    pub groups: Vec<String>,
    pub is_admin: bool,
}

/// Имя текущего пользователя: USER, LOGNAME, затем `id -un`.
pub fn current_username() -> String {
    for key in ["USER", "LOGNAME"] {
        if let Ok(value) = env::var(key) {
            let value = value.trim();
            if !value.is_empty() {
                return value.to_string();
            }
        }
    }
    if let Ok(output) = Command::new("id").arg("-un").output() {
        if output.status.success() {
            let name = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !name.is_empty() {
                return name;
            }
        }
    }
    String::new()
}

/// Поля записи passwd из `getent passwd <username>`.
pub fn passwd_fields(username: &str) -> Option<Vec<String>> {
    if username.is_empty()
        || username.starts_with('-')
        || username.contains(':')
        || username.contains('\0')
        || username.chars().any(char::is_whitespace)
    {
        return None;
    }
    let output = Command::new("getent").args(["passwd", username]).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let line = text.lines().next()?.trim_end_matches('\r');
    let fields: Vec<String> = line.split(':').map(|value| value.to_string()).collect();
    if fields.len() >= 7 {
        Some(fields)
    } else {
        None
    }
}

/// Полное имя из GECOS (поле 5 passwd, часть до первой запятой).
pub fn full_name_for(username: &str) -> String {
    if let Some(fields) = passwd_fields(username) {
        let gecos = fields[4].split(',').next().unwrap_or("").trim();
        if !gecos.is_empty() {
            return gecos.to_string();
        }
    }
    username.to_string()
}

/// Домашний каталог: HOME, затем поле 6 passwd. Пустая строка, если неизвестен.
pub fn home_for(username: &str) -> String {
    if let Ok(home) = env::var("HOME") {
        let home = home.trim();
        if !home.is_empty() {
            return home.to_string();
        }
    }
    if let Some(fields) = passwd_fields(username) {
        let home = fields[5].trim();
        if !home.is_empty() {
            return home.to_string();
        }
    }
    String::new()
}

/// Домашний каталог с гарантированным непустым значением (для путей конфигурации).
pub fn current_home() -> String {
    let username = current_username();
    let home = home_for(&username);
    if home.is_empty() {
        "/".to_string()
    } else {
        home
    }
}

/// Группы пользователя из `id -nG`.
pub fn user_groups(username: &str) -> Vec<String> {
    let output = if !username.is_empty() && !username.starts_with('-') && !username.chars().any(char::is_whitespace) {
        Command::new("id").args(["-nG", username]).output()
    } else {
        Command::new("id").arg("-nG").output()
    };
    match output {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout)
            .split_whitespace()
            .map(|group| group.to_string())
            .collect(),
        _ => Vec::new(),
    }
}

pub fn is_admin_groups(username: &str, groups: &[String]) -> bool {
    username == "root"
        || groups
            .iter()
            .any(|group| matches!(group.as_str(), "sudo" | "wheel" | "admin"))
}

/// Имя компьютера: /proc/sys/kernel/hostname, /etc/hostname, HOSTNAME, `hostname`.
pub fn hostname() -> String {
    for path in ["/proc/sys/kernel/hostname", "/etc/hostname"] {
        if let Ok(text) = fs::read_to_string(path) {
            let value = text.lines().next().unwrap_or("").trim();
            if !value.is_empty() {
                return value.to_string();
            }
        }
    }
    if let Ok(value) = env::var("HOSTNAME") {
        let value = value.trim();
        if !value.is_empty() {
            return value.to_string();
        }
    }
    if let Ok(output) = Command::new("hostname").output() {
        if output.status.success() {
            let value = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !value.is_empty() {
                return value;
            }
        }
    }
    String::new()
}

pub fn current_account_state() -> AccountState {
    let username = current_username();
    let groups = user_groups(&username);
    let full_name = full_name_for(&username);
    let is_admin = is_admin_groups(&username, &groups);
    let hostname = hostname();
    AccountState {
        username,
        full_name,
        hostname,
        groups,
        is_admin,
    }
}

pub fn validate_full_name(input: &str) -> Result<String, String> {
    let full_name = input.trim();
    let len = full_name.chars().count();
    if len < 2 {
        return Err("Имя должно содержать минимум 2 символа".to_string());
    }
    if len > 80 {
        return Err("Имя должно быть не длиннее 80 символов".to_string());
    }
    if full_name
        .chars()
        .any(|ch| ch == '\n' || ch == '\r' || ch == ';' || ch == ':' || ch.is_control())
    {
        return Err("Имя содержит недопустимые символы".to_string());
    }
    Ok(full_name.to_string())
}

pub fn is_valid_hostname(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() < 2 || bytes.len() > 63 {
        return false;
    }
    if !(bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit()) {
        return false;
    }
    if bytes[bytes.len() - 1] == b'-' {
        return false;
    }
    bytes
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'-')
}

pub fn validate_hostname(input: &str) -> Result<String, String> {
    let hostname = input.trim().to_ascii_lowercase();
    if is_valid_hostname(&hostname) {
        Ok(hostname)
    } else {
        Err("Некорректное имя компьютера".to_string())
    }
}

/// Пустая строка допустима (пароль не меняется), иначе 8..128 символов без переводов строк.
pub fn validate_password(password: &str) -> Result<(), String> {
    if password.is_empty() {
        return Ok(());
    }
    let len = password.chars().count();
    if len < 8 {
        return Err("Пароль должен быть не короче 8 символов".to_string());
    }
    if len > 128 {
        return Err("Пароль должен быть не длиннее 128 символов".to_string());
    }
    if password.chars().any(|ch| ch == '\n' || ch == '\r' || ch == '\0') {
        return Err("Пароль содержит недопустимые символы".to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn get_account_state() -> AccountState {
    current_account_state()
}

#[tauri::command]
pub async fn update_account(
    app: AppHandle,
    full_name: String,
    hostname: String,
    password: String,
) -> Result<AccountState, String> {
    let full_name = validate_full_name(&full_name)?;
    let hostname = validate_hostname(&hostname)?;
    validate_password(&password)?;
    let username = current_username();
    if username.is_empty() {
        return Err("Не удалось определить текущего пользователя".to_string());
    }
    let payload = serde_json::json!({
        "username": username,
        "fullName": full_name,
        "hostname": hostname,
        "password": password,
    });
    let stdin_data = serde_json::to_string(&payload)
        .map_err(|err| format!("Не удалось подготовить запрос: {err}"))?;
    run_blocking("Обновление учётной записи", move || {
        run_helper(&app, "account-update", &[], Some(&stdin_data))
    })
    .await?;
    Ok(current_account_state())
}

pub fn validate_username(input: &str) -> Result<String, String> {
    let username = input.trim().to_ascii_lowercase();
    let bytes = username.as_bytes();
    let valid = !bytes.is_empty()
        && bytes.len() <= 32
        && (bytes[0].is_ascii_lowercase() || bytes[0] == b'_')
        && bytes
            .iter()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'_' || *byte == b'-')
        && username != "root";
    if valid {
        Ok(username)
    } else {
        Err("Имя пользователя: строчные латинские буквы, цифры, _ и - (до 32 символов), не root".to_string())
    }
}

/// Первичная настройка учётной записи в OOBE: создаёт настоящего пользователя
/// вместо временной учётки установщика, задаёт пароль, имя и имя компьютера.
#[tauri::command]
pub async fn oobe_apply_account(
    app: AppHandle,
    full_name: String,
    username: String,
    hostname: String,
    password: String,
) -> Result<AccountState, String> {
    let full_name = validate_full_name(&full_name)?;
    let username = validate_username(&username)?;
    let hostname = validate_hostname(&hostname)?;
    if password.is_empty() {
        return Err("Придумайте пароль не короче 8 символов".to_string());
    }
    validate_password(&password)?;
    let payload = serde_json::json!({
        "fullName": full_name,
        "username": username,
        "hostname": hostname,
        "password": password,
    });
    let stdin_data = serde_json::to_string(&payload)
        .map_err(|err| format!("Не удалось подготовить запрос: {err}"))?;
    run_blocking("Настройка учётной записи", move || {
        run_helper(&app, "oobe-account", &[], Some(&stdin_data))
    })
    .await?;
    Ok(current_account_state())
}

/// Завершает OOBE через helper: снимает временные права и перезапускает SDDM
/// с автовходом уже под настоящим пользователем.
#[tauri::command]
pub async fn finish_oobe(app: AppHandle) -> Result<bool, String> {
    run_blocking("Завершение первичной настройки", move || {
        run_helper(&app, "oobe-complete", &[], None)
    })
    .await?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_name_validation() {
        assert!(validate_full_name("Дмитрий").is_ok());
        assert!(validate_full_name("  A  ").is_err());
        assert!(validate_full_name("").is_err());
        assert!(validate_full_name("Ivan\nPetrov").is_err());
        assert!(validate_full_name("Ivan;rm -rf").is_err());
        assert!(validate_full_name("Ivan:root").is_err());
        assert!(validate_full_name(&"x".repeat(81)).is_err());
        assert!(validate_full_name(&"x".repeat(80)).is_ok());
    }

    #[test]
    fn hostname_validation() {
        assert_eq!(validate_hostname("  Winly-PC ").unwrap(), "winly-pc");
        assert!(validate_hostname("a").is_err());
        assert!(validate_hostname("-bad").is_err());
        assert!(validate_hostname("bad-").is_err());
        assert!(validate_hostname("bad_host").is_err());
        assert!(validate_hostname("bad host").is_err());
        assert!(validate_hostname(&"a".repeat(64)).is_err());
        assert!(validate_hostname(&"a".repeat(63)).is_ok());
        assert!(validate_hostname("pc1").is_ok());
    }

    #[test]
    fn password_validation() {
        assert!(validate_password("").is_ok());
        assert!(validate_password("short").is_err());
        assert!(validate_password("12345678").is_ok());
        assert!(validate_password("line\nbreak").is_err());
        assert!(validate_password(&"x".repeat(129)).is_err());
        assert!(validate_password(&"x".repeat(128)).is_ok());
    }
}
