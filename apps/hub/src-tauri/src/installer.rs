//! Установщик Winly: сводка о системе, список дисков и запуск привилегированного helper.
//!
//! Helper (`winly-installer-helper`) получает JSON плана установки на stdin и печатает
//! события в stdout строками `@@WINLY@@{json}`; hub транслирует их в событие `install-log`.

use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

const DEFAULT_INSTALLER_HELPER: &str = "/usr/lib/winly/winly-installer-helper";
const INSTALL_LOG_EVENT: &str = "install-log";
const MIN_LISTED_DISK_BYTES: u64 = 4 * 1024 * 1024 * 1024;
const LOG_TAIL_LINES: usize = 12;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPlan {
    pub disk: String,
    pub firmware: String,
    pub edition: String,
    pub color_mode: String,
    pub accent: String,
    pub locale: String,
    pub keymap: String,
    pub timezone: String,
    pub full_name: String,
    pub username: String,
    pub password: String,
    pub hostname: String,
}

#[derive(Clone, Serialize, Deserialize)]
pub struct InstallLogEvent {
    pub stage: String,
    pub message: String,
    pub percent: u8,
    pub level: String,
}

#[derive(Default)]
pub struct InstallerState {
    busy: Arc<AtomicBool>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallSummary {
    pub efi: bool,
    pub firmware: String,
    pub kernel: String,
    pub live: bool,
    pub memory_kb: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskInfo {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub model: String,
    pub transport: String,
    pub live: bool,
}

/// Сбрасывает флаг занятости установщика при любом выходе из `start_install`.
struct BusyGuard {
    busy: Arc<AtomicBool>,
}

impl Drop for BusyGuard {
    fn drop(&mut self) {
        self.busy.store(false, Ordering::SeqCst);
    }
}

fn read_trimmed(path: &str) -> Option<String> {
    std::fs::read_to_string(path)
        .ok()
        .map(|text| text.trim().to_string())
}

fn efi_present() -> bool {
    Path::new("/sys/firmware/efi").exists()
}

fn live_environment() -> bool {
    Path::new("/run/live/medium").exists()
        || std::env::var("WINLY_LIVE")
            .map(|value| value.trim() == "1")
            .unwrap_or(false)
}

fn kernel_release() -> String {
    if let Ok(output) = Command::new("uname").arg("-r").output() {
        if output.status.success() {
            let value = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !value.is_empty() {
                return value;
            }
        }
    }
    read_trimmed("/proc/sys/kernel/osrelease")
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "неизвестно".to_string())
}

fn memory_total_kb() -> u64 {
    let Ok(text) = std::fs::read_to_string("/proc/meminfo") else {
        return 0;
    };
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("MemTotal:") {
            if let Some(token) = rest.split_whitespace().next() {
                if let Ok(value) = token.parse::<u64>() {
                    return value;
                }
            }
        }
    }
    0
}

#[tauri::command]
pub fn get_install_summary() -> Result<InstallSummary, String> {
    let efi = efi_present();
    Ok(InstallSummary {
        efi,
        firmware: if efi {
            "UEFI".to_string()
        } else {
            "Legacy BIOS".to_string()
        },
        kernel: kernel_release(),
        live: live_environment(),
        memory_kb: memory_total_kb(),
    })
}

/// Имена дисков, которые имеет смысл предлагать установщику: sd*, vd*, xvd*, hd*, nvme*n*, mmcblk*.
fn is_installable_block(name: &str) -> bool {
    if let Some(tail) = name.strip_prefix("mmcblk") {
        return !tail.is_empty() && tail.chars().all(|ch| ch.is_ascii_digit());
    }
    if name.starts_with("nvme") {
        return match name.rsplit_once('n') {
            Some((_, tail)) => {
                !tail.is_empty() && tail.chars().all(|ch| ch.is_ascii_digit())
            }
            None => false,
        };
    }
    for prefix in ["xvd", "sd", "vd", "hd"] {
        if let Some(tail) = name.strip_prefix(prefix) {
            return !tail.is_empty() && tail.chars().all(|ch| ch.is_ascii_lowercase());
        }
    }
    false
}

fn canonical_device_path(name: &str) -> Option<String> {
    std::fs::canonicalize(format!("/sys/block/{name}/device"))
        .ok()
        .map(|path| path.to_string_lossy().into_owned())
}

fn transport_for(name: &str) -> String {
    if name.starts_with("nvme") {
        return "nvme".to_string();
    }
    if name.starts_with("xvd") || name.starts_with("vd") {
        let is_usb = canonical_device_path(name)
            .map(|path| path.contains("/usb"))
            .unwrap_or(false);
        return if is_usb { "usb".to_string() } else { "virtio".to_string() };
    }
    let removable = read_trimmed(&format!("/sys/block/{name}/removable"))
        .map(|value| value == "1")
        .unwrap_or(false);
    if removable {
        return "usb".to_string();
    }
    if let Some(path) = canonical_device_path(name) {
        if path.contains("/usb") {
            return "usb".to_string();
        }
        if path.contains("/ata") {
            return "sata".to_string();
        }
        if path.contains("/ide") {
            return "ide".to_string();
        }
    }
    if name.starts_with("mmcblk") {
        return "mmc".to_string();
    }
    if name.starts_with("hd") {
        return "ide".to_string();
    }
    "sata".to_string()
}

fn strip_partition_suffix(dev: &str) -> String {
    let without_digits = dev.trim_end_matches(|ch: char| ch.is_ascii_digit());
    if without_digits.len() == dev.len() {
        return dev.to_string();
    }
    if let Some(prefix) = without_digits.strip_suffix('p') {
        if prefix
            .chars()
            .last()
            .map(|ch| ch.is_ascii_digit())
            .unwrap_or(false)
        {
            return prefix.to_string();
        }
    }
    if without_digits.is_empty() {
        dev.to_string()
    } else {
        without_digits.to_string()
    }
}

/// Имя блочного диска для раздела или устройства из `/dev`.
fn parent_disk_name(dev: &str) -> String {
    let sys_path = format!("/sys/class/block/{dev}");
    if Path::new(&sys_path).exists() {
        if !Path::new(&format!("{sys_path}/partition")).exists() {
            return dev.to_string();
        }
        if let Ok(real) = std::fs::canonicalize(&sys_path) {
            if let Some(parent) = real.parent().and_then(|path| path.file_name()) {
                let parent = parent.to_string_lossy().into_owned();
                if !parent.is_empty() {
                    return parent;
                }
            }
        }
    }
    strip_partition_suffix(dev)
}

/// Диск, с которого загружена Live-система (источник `/run/live/medium`).
fn live_source_disk() -> Option<String> {
    let output = Command::new("findmnt")
        .args(["-no", "SOURCE", "/run/live/medium"])
        .stdin(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let raw = String::from_utf8_lossy(&output.stdout);
    let source = raw.trim();
    let source = source.split('[').next().unwrap_or(source).trim();
    let dev = source.strip_prefix("/dev/")?;
    if dev.is_empty() {
        return None;
    }
    Some(parent_disk_name(dev))
}

#[tauri::command]
pub fn list_disks() -> Result<Vec<DiskInfo>, String> {
    let entries = std::fs::read_dir("/sys/block")
        .map_err(|err| format!("Не удалось прочитать /sys/block: {err}"))?;
    let live_disk = live_source_disk();
    let mut disks = Vec::new();

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if !is_installable_block(&name) {
            continue;
        }
        let Some(size_bytes) = read_trimmed(&format!("/sys/block/{name}/size"))
            .and_then(|value| value.parse::<u64>().ok())
            .map(|sectors| sectors.saturating_mul(512))
        else {
            continue;
        };
        if size_bytes < MIN_LISTED_DISK_BYTES {
            continue;
        }
        let model = read_trimmed(&format!("/sys/block/{name}/device/model"))
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "Диск".to_string());
        let transport = transport_for(&name);
        let live = live_disk.as_deref() == Some(name.as_str());
        disks.push(DiskInfo {
            path: format!("/dev/{name}"),
            name,
            size_bytes,
            model,
            transport,
            live,
        });
    }

    disks.sort_by(|left, right| left.path.cmp(&right.path));
    Ok(disks)
}

fn regex_match(pattern: &str, value: &str) -> bool {
    regex::Regex::new(pattern)
        .map(|re| re.is_match(value))
        .unwrap_or(false)
}

/// Проверка плана установки: те же правила применяет helper перед разметкой диска.
pub fn validate_plan(plan: &InstallPlan) -> Result<(), String> {
    if !regex_match(r"^/dev/[a-zA-Z0-9]+$", &plan.disk) {
        return Err("Некорректный путь к диску".to_string());
    }
    if !matches!(plan.firmware.as_str(), "uefi" | "bios") {
        return Err("Некорректный режим прошивки".to_string());
    }
    if !matches!(plan.edition.as_str(), "11" | "10") {
        return Err("Некорректная редакция Winly".to_string());
    }
    if !matches!(plan.color_mode.as_str(), "light" | "dark") {
        return Err("Некорректная цветовая схема".to_string());
    }
    if !regex_match(r"^#[0-9a-fA-F]{6}$", &plan.accent) {
        return Err("Некорректный цвет акцента".to_string());
    }
    if !matches!(plan.locale.as_str(), "ru_RU.UTF-8" | "en_US.UTF-8") {
        return Err("Неподдерживаемая локаль".to_string());
    }
    if !matches!(plan.keymap.as_str(), "us" | "ru") {
        return Err("Неподдерживаемая раскладка клавиатуры".to_string());
    }
    if !matches!(
        plan.timezone.as_str(),
        "Europe/Moscow" | "Asia/Novosibirsk" | "Europe/Berlin" | "UTC" | "America/New_York"
    ) {
        return Err("Неподдерживаемый часовой пояс".to_string());
    }
    if plan
        .full_name
        .chars()
        .any(|ch| ch == '\n' || ch == '\r' || ch == ':' || ch == '\0')
    {
        return Err("Имя содержит недопустимые символы".to_string());
    }
    let full_name_len = plan.full_name.trim().chars().count();
    if !(2..=80).contains(&full_name_len) {
        return Err("Имя должно содержать от 2 до 80 символов".to_string());
    }
    if !regex_match(r"^[a-z_][a-z0-9_-]{0,31}$", &plan.username) {
        return Err("Некорректное имя пользователя".to_string());
    }
    if plan.username == "root" {
        return Err("Имя пользователя root зарезервировано".to_string());
    }
    if plan
        .password
        .chars()
        .any(|ch| ch == '\n' || ch == '\r' || ch == '\0')
    {
        return Err("Пароль содержит недопустимые символы".to_string());
    }
    let password_len = plan.password.chars().count();
    if !(8..=128).contains(&password_len) {
        return Err("Пароль должен содержать от 8 до 128 символов".to_string());
    }
    if !regex_match(r"^[a-z0-9][a-z0-9-]{1,62}$", &plan.hostname) {
        return Err("Некорректное имя компьютера".to_string());
    }
    if plan.hostname.ends_with('-') {
        return Err("Имя компьютера не может заканчиваться дефисом".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn start_install(
    app: AppHandle,
    state: State<'_, InstallerState>,
    plan: InstallPlan,
) -> Result<String, String> {
    let busy = state.busy.clone();
    if busy
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Установка уже выполняется".to_string());
    }
    let _guard = BusyGuard { busy };

    validate_plan(&plan)?;

    match tauri::async_runtime::spawn_blocking(move || run_installer_helper(&app, &plan)).await {
        Ok(result) => result,
        Err(err) => Err(format!("Задача установки завершилась с ошибкой: {err}")),
    }
}

/// Запускает helper установки (напрямую или через pkexec), передаёт план на stdin,
/// построчно транслирует stdout/stderr в событие `install-log` и возвращает собранный лог.
fn run_installer_helper(app: &AppHandle, plan: &InstallPlan) -> Result<String, String> {
    let helper = std::env::var("WINLY_INSTALLER_HELPER")
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| DEFAULT_INSTALLER_HELPER.to_string());
    let direct = std::env::var("WINLY_HELPER_DIRECT")
        .map(|value| value.trim() == "1")
        .unwrap_or(false);

    let payload = serde_json::to_string(plan)
        .map_err(|err| format!("Не удалось подготовить план установки: {err}"))?;

    let mut command;
    let program_label;
    if direct {
        command = Command::new(&helper);
        program_label = helper.clone();
    } else {
        command = Command::new("pkexec");
        command.arg(&helper);
        program_label = "pkexec".to_string();
    }
    command
        .env("LC_ALL", "C.UTF-8")
        .env("DEBIAN_FRONTEND", "noninteractive")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = command
        .spawn()
        .map_err(|err| format!("Не удалось запустить установщик ({program_label}): {err}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        // Ошибку записи не прерываем: helper мог уже завершиться, причину возьмём из stderr/кода.
        let _ = stdin.write_all(payload.as_bytes());
        let _ = stdin.write_all(b"\n");
        // stdin закрывается здесь (drop) — helper получает EOF.
    }

    let last_percent = Arc::new(AtomicU8::new(0));
    let stdout_thread = child.stdout.take().map(|stream| {
        let app = app.clone();
        let last = last_percent.clone();
        std::thread::spawn(move || collect_stdout(stream, &app, &last))
    });
    let stderr_thread = child.stderr.take().map(|stream| {
        let app = app.clone();
        let last = last_percent.clone();
        std::thread::spawn(move || collect_stderr(stream, &app, &last))
    });

    let status = child.wait();
    let stdout_lines = stdout_thread
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    let stderr_lines = stderr_thread
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    let status = status.map_err(|err| format!("Не удалось дождаться завершения установщика: {err}"))?;

    let mut lines = stdout_lines;
    lines.extend(stderr_lines);

    if status.success() {
        Ok(lines.join("\n"))
    } else {
        let status_text = match status.code() {
            Some(code) => format!("код выхода {code}"),
            None => "процесс завершён сигналом".to_string(),
        };
        let tail_start = lines.len().saturating_sub(LOG_TAIL_LINES);
        let tail = lines[tail_start..].join("\n");
        if tail.is_empty() {
            Err(format!("Установщик завершился с ошибкой ({status_text})"))
        } else {
            Err(format!(
                "Установщик завершился с ошибкой ({status_text}):\n{tail}"
            ))
        }
    }
}

fn raw_event(stage: &str, message: String, last_percent: &Arc<AtomicU8>) -> InstallLogEvent {
    InstallLogEvent {
        stage: stage.to_string(),
        message,
        percent: last_percent.load(Ordering::SeqCst),
        level: if stage == "stderr" {
            "error".to_string()
        } else {
            "info".to_string()
        },
    }
}

fn collect_stdout<R: Read>(stream: R, app: &AppHandle, last_percent: &Arc<AtomicU8>) -> Vec<String> {
    let mut lines = Vec::new();
    let reader = BufReader::new(stream);
    for line in reader.lines() {
        let Ok(line) = line else {
            break;
        };
        if let Some(payload) = line.strip_prefix("@@WINLY@@") {
            match serde_json::from_str::<InstallLogEvent>(payload) {
                Ok(event) => {
                    last_percent.store(event.percent, Ordering::SeqCst);
                    let _ = app.emit(INSTALL_LOG_EVENT, &event);
                    lines.push(event.message);
                }
                Err(_) => {
                    let event = raw_event("log", line, last_percent);
                    let _ = app.emit(INSTALL_LOG_EVENT, &event);
                    lines.push(event.message);
                }
            }
        } else {
            if line.trim().is_empty() {
                continue;
            }
            let event = raw_event("log", line, last_percent);
            let _ = app.emit(INSTALL_LOG_EVENT, &event);
            lines.push(event.message);
        }
    }
    lines
}

fn collect_stderr<R: Read>(stream: R, app: &AppHandle, last_percent: &Arc<AtomicU8>) -> Vec<String> {
    let mut lines = Vec::new();
    let reader = BufReader::new(stream);
    for line in reader.lines() {
        let Ok(line) = line else {
            break;
        };
        if line.trim().is_empty() {
            continue;
        }
        let event = raw_event("stderr", line, last_percent);
        let _ = app.emit(INSTALL_LOG_EVENT, &event);
        lines.push(event.message);
    }
    lines
}
