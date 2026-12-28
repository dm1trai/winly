//! Просмотр и установка локальных пакетов .deb.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::Serialize;
use tauri::AppHandle;

use crate::account;
use crate::process::{run_blocking, run_command, run_helper};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebInfo {
    pub path: String,
    pub package: String,
    pub version: String,
    pub architecture: String,
    pub maintainer: String,
    pub depends: String,
    pub description: String,
    pub installed_size_kb: u64,
    pub installed_version: String,
}

/// Проверяет, что путь указывает на обычный файл с расширением .deb.
pub fn validate_deb_path(path: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err("Не выбран файл пакета".to_string());
    }
    if path.contains('\0') {
        return Err("Некорректный путь к пакету".to_string());
    }
    let deb_path = Path::new(path);
    let extension_ok = deb_path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("deb"))
        .unwrap_or(false);
    if !extension_ok {
        return Err("Файл должен иметь расширение .deb".to_string());
    }
    let meta = fs::metadata(deb_path).map_err(|err| format!("Файл пакета недоступен: {err}"))?;
    if !meta.is_file() {
        return Err("Указанный путь не является обычным файлом".to_string());
    }
    Ok(deb_path.to_path_buf())
}

/// Разбирает control-файл пакета (поля RFC822 с продолжениями строк).
pub fn parse_control(text: &str) -> BTreeMap<String, String> {
    let mut fields: BTreeMap<String, String> = BTreeMap::new();
    let mut current: Option<String> = None;
    for raw_line in text.lines() {
        let line = raw_line.trim_end_matches('\r');
        if line.trim().is_empty() {
            continue;
        }
        if line.starts_with(' ') || line.starts_with('\t') {
            if let Some(key) = &current {
                if let Some(value) = fields.get_mut(key) {
                    let continuation = line.trim();
                    if continuation == "." {
                        value.push('\n');
                    } else {
                        if !value.is_empty() {
                            value.push('\n');
                        }
                        value.push_str(continuation);
                    }
                }
            }
            continue;
        }
        if let Some((name, value)) = line.split_once(':') {
            let name = name.trim().to_string();
            if name.is_empty() {
                continue;
            }
            fields.insert(name.clone(), value.trim().to_string());
            current = Some(name);
        }
    }
    fields
}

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

fn is_safe_package(package: &str) -> bool {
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

/// Версия установленного пакета через dpkg-query; пусто, если пакет не установлен.
pub fn installed_version_for(package: &str) -> String {
    if !is_safe_package(package) {
        return String::new();
    }
    let Ok(output) = run_command("dpkg-query", &["-W", "-f", r"${Status}\n${Version}\n", package]) else {
        return String::new();
    };
    let lines: Vec<&str> = output.lines().collect();
    if lines.len() < 2 {
        return String::new();
    }
    if lines[0].trim() != "install ok installed" {
        return String::new();
    }
    lines[1].trim().to_string()
}

pub fn inspect_deb_inner(path: &str) -> Result<DebInfo, String> {
    let deb_path = validate_deb_path(path)?;
    let path_str = deb_path.to_string_lossy().into_owned();
    let control = run_command("dpkg-deb", &["-f", &path_str])?;
    let fields = parse_control(&control);
    let package = fields.get("Package").cloned().unwrap_or_default();
    let version = fields.get("Version").cloned().unwrap_or_default();
    let architecture = fields.get("Architecture").cloned().unwrap_or_default();
    let maintainer = fields.get("Maintainer").cloned().unwrap_or_default();
    let depends = fields.get("Depends").cloned().unwrap_or_default();
    let description = fields.get("Description").cloned().unwrap_or_default();
    let installed_size_kb = fields
        .get("Installed-Size")
        .and_then(|value| value.split_whitespace().next())
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(0);
    let installed_version = installed_version_for(&package);
    Ok(DebInfo {
        path: path.to_string(),
        package,
        version,
        architecture,
        maintainer,
        depends,
        description,
        installed_size_kb,
        installed_version,
    })
}

#[tauri::command]
pub fn inspect_deb(path: String) -> Result<DebInfo, String> {
    inspect_deb_inner(&path)
}

#[tauri::command]
pub async fn install_deb(app: AppHandle, path: String) -> Result<String, String> {
    let deb_path = validate_deb_path(&path)?;
    let absolute = fs::canonicalize(&deb_path).map_err(|err| format!("Файл пакета недоступен: {err}"))?;
    if !absolute.is_file() {
        return Err("Указанный путь не является обычным файлом".to_string());
    }
    let absolute = absolute
        .to_str()
        .ok_or_else(|| "Путь к пакету содержит недопустимые символы".to_string())?
        .to_string();
    run_blocking("Установка .deb", move || {
        run_helper(&app, "install-deb", &[absolute], None)
    })
    .await
}

fn pick_deb_file_blocking() -> Result<Option<String>, String> {
    let home = account::current_home();
    let filename = if home == "/" {
        "/".to_string()
    } else {
        format!("{}/", home.trim_end_matches('/'))
    };
    let filename_arg = format!("--filename={filename}");
    let output = Command::new("zenity")
        .args([
            "--file-selection",
            "--title=Winly — выбор пакета .deb",
            filename_arg.as_str(),
            "--file-filter=Пакеты Debian (*.deb) | *.deb",
            "--file-filter=Все файлы | *",
        ])
        .stdin(Stdio::null())
        .output();
    let output = match output {
        Ok(output) => output,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            return Err("zenity не установлен: укажите путь к пакету вручную".to_string());
        }
        Err(err) => return Err(format!("Не удалось запустить zenity: {err}")),
    };
    match output.status.code() {
        Some(0) => {
            let path = String::from_utf8_lossy(&output.stdout)
                .trim_end_matches(|ch| ch == '\r' || ch == '\n')
                .to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        }
        Some(1) => Ok(None),
        Some(code) => {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
            if stderr.is_empty() {
                Err(format!("zenity завершился с кодом {code}"))
            } else {
                Err(format!("zenity: {stderr}"))
            }
        }
        None => Err("zenity был прерван сигналом".to_string()),
    }
}

#[tauri::command]
pub async fn pick_deb_file() -> Result<Option<String>, String> {
    run_blocking("Выбор файла пакета", pick_deb_file_blocking).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_control_file_with_multiline_description() {
        let control = "\
Package: winly-demo
Version: 1.2.0
Architecture: amd64
Maintainer: Winly Packaging Team <packages@winly.local>
Installed-Size: 8420
Depends: libc6 (>= 2.38),
 libgtk-3-0t64
Description: Демонстрационный пакет
 Длинное описание в несколько строк.
 .
 Второй абзац.
";
        let fields = parse_control(control);
        assert_eq!(fields.get("Package").map(String::as_str), Some("winly-demo"));
        assert_eq!(fields.get("Version").map(String::as_str), Some("1.2.0"));
        assert_eq!(fields.get("Architecture").map(String::as_str), Some("amd64"));
        assert_eq!(
            fields.get("Maintainer").map(String::as_str),
            Some("Winly Packaging Team <packages@winly.local>")
        );
        assert_eq!(
            fields.get("Depends").map(String::as_str),
            Some("libc6 (>= 2.38),\nlibgtk-3-0t64")
        );
        assert_eq!(
            fields.get("Description").map(String::as_str),
            Some("Демонстрационный пакет\nДлинное описание в несколько строк.\n\nВторой абзац.")
        );
        assert_eq!(
            fields
                .get("Installed-Size")
                .and_then(|value| value.parse::<u64>().ok()),
            Some(8420)
        );
    }

    #[test]
    fn validates_deb_extension() {
        assert!(validate_deb_path("").is_err());
        assert!(validate_deb_path("foo.txt").is_err());
        assert!(validate_deb_path("missing.deb").is_err());
        assert!(validate_deb_path("Cargo.toml").is_err());
    }

    #[test]
    fn package_safety() {
        assert!(is_safe_package("winly-demo"));
        assert!(is_safe_package("libc6:amd64"));
        assert!(!is_safe_package("--version"));
        assert!(!is_safe_package("a b"));
    }
}
