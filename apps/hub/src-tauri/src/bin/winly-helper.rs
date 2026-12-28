//! winly-helper — привилегированный помощник Winly Hub.
//!
//! Запускается из winly-hub через `pkexec /usr/lib/winly/winly-helper <команда> ...`.
//! Внешние программы вызываются только через `Command::new(program).args([...])`,
//! без shell. stdout/stderr дочерних процессов наследуются и транслируются вызывающему.
//! Коды возврата: 0 — успех, 2 — ошибка использования/валидации, иначе код дочернего процесса.

use std::env;
use std::fs;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus, Stdio};
use std::thread::sleep;
use std::time::Duration;

use serde::Deserialize;

const EXIT_USAGE: i32 = 2;
const EXIT_FAILED: i32 = 1;
const SPAWN_FAILED: i32 = 127;
const APT_LISTS_DIR: &str = "/var/lib/apt/lists";

struct Failure {
    code: i32,
    message: Option<String>,
}

impl Failure {
    fn usage(message: impl Into<String>) -> Self {
        Self {
            code: EXIT_USAGE,
            message: Some(message.into()),
        }
    }

    fn failed(message: impl Into<String>) -> Self {
        Self {
            code: EXIT_FAILED,
            message: Some(message.into()),
        }
    }

    fn spawn(message: String) -> Self {
        Self {
            code: SPAWN_FAILED,
            message: Some(message),
        }
    }

    fn code(code: i32) -> Self {
        Self {
            code: if code == 0 { EXIT_FAILED } else { code },
            message: None,
        }
    }

    fn is_spawn_failure(&self) -> bool {
        self.code == SPAWN_FAILED && self.message.is_some()
    }
}

type Outcome = Result<(), Failure>;

fn main() {
    let mut args = env::args().skip(1);
    let Some(command) = args.next() else {
        eprintln!("Использование: winly-helper <команда> [аргументы]");
        eprintln!(
            "Команды: apt-install, apt-remove, apt-update, apt-upgrade, install-deb, set-wifi-radio, scan-wifi, network-wifi-connect, account-update, oobe-complete, power"
        );
        std::process::exit(EXIT_USAGE);
    };
    let rest: Vec<String> = args.collect();
    let code = match dispatch(&command, &rest) {
        Ok(()) => 0,
        Err(failure) => {
            if let Some(message) = &failure.message {
                if !message.is_empty() {
                    eprintln!("{message}");
                }
            }
            failure.code
        }
    };
    std::process::exit(code);
}

fn dispatch(command: &str, args: &[String]) -> Outcome {
    match command {
        "apt-install" => apt_install(args),
        "apt-remove" => apt_remove(args),
        "apt-update" => apt_update(),
        "apt-upgrade" => apt_upgrade(),
        "install-deb" => install_deb(args),
        "set-wifi-radio" => set_wifi_radio(args),
        "scan-wifi" => scan_wifi(),
        "network-wifi-connect" => network_wifi_connect(),
        "account-update" => account_update(),
        "oobe-complete" => oobe_complete(),
        "power" => power(args),
        other => Err(Failure::usage(format!(
            "winly-helper: неизвестная команда «{other}»"
        ))),
    }
}

/// Дочерний процесс с предсказуемой локалью и неинтерактивным debconf.
fn base_command(program: &str) -> Command {
    let mut command = Command::new(program);
    command
        .env("LC_ALL", "C.UTF-8")
        .env("DEBIAN_FRONTEND", "noninteractive")
        .env("APT_LISTCHANGES_FRONTEND", "none");
    command
}

fn status_code(status: ExitStatus) -> i32 {
    if let Some(code) = status.code() {
        if code != 0 {
            return code;
        }
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::ExitStatusExt;
        if let Some(signal) = status.signal() {
            return 128 + signal;
        }
    }
    EXIT_FAILED
}

/// Запуск с наследованием stdout/stderr (потоковый вывод) и пустым stdin.
fn run_inherit(program: &str, args: &[&str]) -> Outcome {
    let status = base_command(program)
        .args(args)
        .stdin(Stdio::null())
        .status();
    match status {
        Ok(status) if status.success() => Ok(()),
        Ok(status) => Err(Failure::code(status_code(status))),
        Err(err) => Err(Failure::spawn(format!(
            "winly-helper: не удалось запустить {program}: {err}"
        ))),
    }
}

fn read_payload<T: for<'de> Deserialize<'de>>() -> Result<T, Failure> {
    let mut input = String::new();
    io::stdin()
        .read_to_string(&mut input)
        .map_err(|err| Failure::failed(format!("Не удалось прочитать stdin: {err}")))?;
    serde_json::from_str::<T>(&input)
        .map_err(|err| Failure::usage(format!("Некорректные входные данные: {err}")))
}

// ---------------------------------------------------------------------------------------------
// Валидация
// ---------------------------------------------------------------------------------------------

/// Имя пакета Debian: [a-z0-9][a-z0-9+.-]+, минимум 2 символа.
fn is_valid_package(name: &str) -> bool {
    let bytes = name.as_bytes();
    if bytes.len() < 2 || bytes.len() > 256 {
        return false;
    }
    let first = bytes[0];
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        return false;
    }
    bytes
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(*byte, b'+' | b'.' | b'-'))
}

fn require_packages(args: &[String]) -> Result<Vec<String>, Failure> {
    if args.is_empty() {
        return Err(Failure::usage("Не указаны пакеты"));
    }
    for package in args {
        if !is_valid_package(package) {
            return Err(Failure::usage(format!(
                "Некорректное имя пакета: {package}"
            )));
        }
    }
    Ok(args.to_vec())
}

fn valid_username(name: &str) -> bool {
    let bytes = name.as_bytes();
    if bytes.is_empty() || bytes.len() > 32 {
        return false;
    }
    let first = bytes[0];
    if !(first.is_ascii_lowercase() || first == b'_') {
        return false;
    }
    bytes
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'_' || *byte == b'-')
}

fn valid_hostname(hostname: &str) -> bool {
    let bytes = hostname.as_bytes();
    if bytes.len() < 2 || bytes.len() > 63 {
        return false;
    }
    let first = bytes[0];
    if !(first.is_ascii_lowercase() || first.is_ascii_digit()) {
        return false;
    }
    if bytes[bytes.len() - 1] == b'-' {
        return false;
    }
    bytes
        .iter()
        .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'-')
}

fn normalize_full_name(input: &str) -> Result<String, Failure> {
    let trimmed = input.trim();
    let len = trimmed.chars().count();
    if len < 2 || len > 80 {
        return Err(Failure::usage("Имя должно содержать от 2 до 80 символов"));
    }
    if trimmed
        .chars()
        .any(|ch| ch == '\n' || ch == '\r' || ch == ';' || ch == ':' || ch.is_control())
    {
        return Err(Failure::usage("Имя содержит недопустимые символы"));
    }
    // Запятая в GECOS разделяет подполя (room, work phone, ...), поэтому заменяем её пробелом,
    // чтобы полное имя читалось из passwd целиком.
    Ok(trimmed.replace(',', " "))
}

fn validate_password(password: &str) -> Result<(), Failure> {
    if password.is_empty() {
        return Ok(());
    }
    let len = password.chars().count();
    if len < 8 || len > 128 {
        return Err(Failure::usage("Пароль должен содержать от 8 до 128 символов"));
    }
    if password.chars().any(|ch| ch == '\n' || ch == '\r' || ch == '\0') {
        return Err(Failure::usage("Пароль содержит недопустимые символы"));
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// APT
// ---------------------------------------------------------------------------------------------

/// Пуст ли /var/lib/apt/lists (нет ни одного файла списков пакетов).
fn apt_lists_are_empty() -> bool {
    let Ok(entries) = fs::read_dir(APT_LISTS_DIR) else {
        return true;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name == "lock"
            || name == "partial"
            || name == "auxfiles"
            || name.ends_with(".lock")
            || name.starts_with('.')
        {
            continue;
        }
        return false;
    }
    true
}

fn apt_update() -> Outcome {
    run_inherit("apt-get", &["update"])
}

fn apt_install(args: &[String]) -> Outcome {
    let packages = require_packages(args)?;
    if apt_lists_are_empty() {
        apt_update()?;
    }
    let mut install_args: Vec<&str> = vec!["install", "-y"];
    install_args.extend(packages.iter().map(String::as_str));
    match run_inherit("apt-get", &install_args) {
        Ok(()) => Ok(()),
        Err(first) if first.is_spawn_failure() => Err(first),
        Err(_) => {
            // Один раз обновляем списки и повторяем установку (устаревшие списки/404).
            apt_update()?;
            run_inherit("apt-get", &install_args)
        }
    }
}

fn apt_remove(args: &[String]) -> Outcome {
    let packages = require_packages(args)?;
    let mut remove_args: Vec<&str> = vec!["remove", "-y"];
    remove_args.extend(packages.iter().map(String::as_str));
    run_inherit("apt-get", &remove_args)
}

fn apt_upgrade() -> Outcome {
    apt_update()?;
    run_inherit("apt-get", &["upgrade", "-y"])
}

fn install_deb(args: &[String]) -> Outcome {
    if args.len() != 1 {
        return Err(Failure::usage(
            "Использование: winly-helper install-deb <путь.deb>",
        ));
    }
    let raw_arg = &args[0];
    if raw_arg.is_empty() || raw_arg.contains('\0') {
        return Err(Failure::usage("Некорректный путь к пакету"));
    }
    let absolute: PathBuf = fs::canonicalize(Path::new(raw_arg))
        .map_err(|err| Failure::failed(format!("Файл пакета недоступен: {err}")))?;
    let extension_ok = absolute
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("deb"))
        .unwrap_or(false);
    if !extension_ok {
        return Err(Failure::usage("Файл должен иметь расширение .deb"));
    }
    let meta = fs::metadata(&absolute)
        .map_err(|err| Failure::failed(format!("Файл пакета недоступен: {err}")))?;
    if !meta.is_file() {
        return Err(Failure::usage("Указанный путь не является обычным файлом"));
    }
    let absolute_str = absolute
        .to_str()
        .ok_or_else(|| Failure::usage("Путь к пакету содержит недопустимые символы"))?
        .to_string();

    if apt_lists_are_empty() {
        apt_update()?;
    }
    let install_args = ["install", "-y", absolute_str.as_str()];
    match run_inherit("apt-get", &install_args) {
        Ok(()) => Ok(()),
        Err(first) if first.is_spawn_failure() => Err(first),
        Err(_) => {
            apt_update()?;
            run_inherit("apt-get", &install_args)
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Сеть
// ---------------------------------------------------------------------------------------------

fn set_wifi_radio(args: &[String]) -> Outcome {
    let mode = match args {
        [one] if one == "on" || one == "off" => one.as_str(),
        _ => return Err(Failure::usage("Использование: winly-helper set-wifi-radio on|off")),
    };
    run_inherit("nmcli", &["radio", "wifi", mode])
}

fn scan_wifi() -> Outcome {
    let output = base_command("nmcli")
        .args(["device", "wifi", "rescan"])
        .stdin(Stdio::null())
        .output();
    match output {
        Ok(output) => {
            if !output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                let stderr = String::from_utf8_lossy(&output.stderr);
                let combined = format!("{stdout}{stderr}").to_ascii_lowercase();
                // Свежий скан уже идёт/только что завершён — список всё равно актуален.
                if !combined.contains("scanning not allowed") {
                    let _ = io::stdout().write_all(&output.stdout);
                    let _ = io::stderr().write_all(&output.stderr);
                    return Err(Failure::code(status_code(output.status)));
                }
            }
            sleep(Duration::from_secs(1));
            Ok(())
        }
        Err(err) => Err(Failure::spawn(format!(
            "winly-helper: не удалось запустить nmcli: {err}"
        ))),
    }
}

#[derive(Deserialize)]
struct WifiConnectPayload {
    ssid: String,
    #[serde(default)]
    password: String,
}

fn network_wifi_connect() -> Outcome {
    let payload: WifiConnectPayload = read_payload()?;
    if payload.ssid.is_empty() {
        return Err(Failure::usage("Не указана сеть Wi-Fi"));
    }
    if payload.ssid.contains('\0') || payload.password.contains('\0') {
        return Err(Failure::usage("Некорректные параметры сети Wi-Fi"));
    }
    let mut nmcli_args: Vec<&str> = vec!["device", "wifi", "connect", payload.ssid.as_str()];
    if !payload.password.is_empty() {
        nmcli_args.push("password");
        nmcli_args.push(payload.password.as_str());
    }
    run_inherit("nmcli", &nmcli_args)
}

// ---------------------------------------------------------------------------------------------
// Учётная запись и OOBE
// ---------------------------------------------------------------------------------------------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountUpdatePayload {
    username: String,
    #[serde(alias = "full_name")]
    full_name: String,
    hostname: String,
    #[serde(default)]
    password: String,
}

fn write_hostname_files(hostname: &str) -> Outcome {
    fs::write("/etc/hostname", format!("{hostname}\n"))
        .map_err(|err| Failure::failed(format!("Не удалось записать /etc/hostname: {err}")))?;

    let hosts_path = Path::new("/etc/hosts");
    let existing = match fs::read_to_string(hosts_path) {
        Ok(text) => text,
        Err(err) if err.kind() == io::ErrorKind::NotFound => String::new(),
        Err(err) => {
            return Err(Failure::failed(format!(
                "Не удалось прочитать /etc/hosts: {err}"
            )));
        }
    };
    let mut lines: Vec<String> = Vec::new();
    let mut replaced = false;
    for line in existing.lines() {
        let first = line.split_whitespace().next().unwrap_or("");
        if first == "127.0.1.1" {
            if !replaced {
                lines.push(format!("127.0.1.1\t{hostname}"));
                replaced = true;
            }
        } else {
            lines.push(line.to_string());
        }
    }
    if !replaced {
        lines.push(format!("127.0.1.1\t{hostname}"));
    }
    let mut content = lines.join("\n");
    content.push('\n');
    fs::write(hosts_path, content)
        .map_err(|err| Failure::failed(format!("Не удалось записать /etc/hosts: {err}")))?;
    Ok(())
}

fn set_password(username: &str, password: &str) -> Outcome {
    let mut child = base_command("chpasswd")
        .stdin(Stdio::piped())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|err| Failure::spawn(format!("winly-helper: не удалось запустить chpasswd: {err}")))?;
    if let Some(mut stdin) = child.stdin.take() {
        let line = format!("{username}:{password}\n");
        if let Err(err) = stdin.write_all(line.as_bytes()) {
            drop(stdin);
            let _ = child.wait();
            return Err(Failure::failed(format!(
                "Не удалось передать пароль в chpasswd: {err}"
            )));
        }
        // stdin закрывается здесь (drop) — chpasswd получает EOF.
    }
    let status = child
        .wait()
        .map_err(|err| Failure::failed(format!("Не удалось дождаться chpasswd: {err}")))?;
    if status.success() {
        Ok(())
    } else {
        Err(Failure::code(status_code(status)))
    }
}

fn account_update() -> Outcome {
    let payload: AccountUpdatePayload = read_payload()?;
    if !valid_username(&payload.username) {
        return Err(Failure::usage("Некорректное имя пользователя"));
    }
    let full_name = normalize_full_name(&payload.full_name)?;
    let hostname = payload.hostname.trim().to_ascii_lowercase();
    if !valid_hostname(&hostname) {
        return Err(Failure::usage("Некорректное имя компьютера"));
    }
    validate_password(&payload.password)?;

    run_inherit("usermod", &["-c", full_name.as_str(), payload.username.as_str()])?;

    write_hostname_files(&hostname)?;

    // hostnamectl не критичен: постоянные файлы уже записаны, ядро обновляем с запасным вариантом.
    let hostnamectl_ok = base_command("hostnamectl")
        .args(["set-hostname", hostname.as_str()])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|status| status.success())
        .unwrap_or(false);
    let kernel_hostname = fs::read_to_string("/proc/sys/kernel/hostname")
        .map(|value| value.trim().to_string())
        .unwrap_or_default();
    if !hostnamectl_ok || kernel_hostname != hostname {
        let _ = base_command("hostname")
            .arg(hostname.as_str())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }

    if !payload.password.is_empty() {
        set_password(&payload.username, &payload.password)?;
    }
    Ok(())
}

fn oobe_complete() -> Outcome {
    for path in [
        "/etc/sddm.conf.d/50-winly-autologin.conf",
        "/etc/sddm.conf.d/winly-autologin.conf",
    ] {
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(err) if err.kind() == io::ErrorKind::NotFound => {}
            Err(err) => {
                return Err(Failure::failed(format!("Не удалось удалить {path}: {err}")));
            }
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Питание
// ---------------------------------------------------------------------------------------------

fn power(args: &[String]) -> Outcome {
    let action = match args {
        [one] => one.as_str(),
        _ => {
            return Err(Failure::usage(
                "Использование: winly-helper power reboot|shutdown|suspend",
            ));
        }
    };
    let verb = match action {
        "reboot" => "reboot",
        "shutdown" => "poweroff",
        "suspend" => "suspend",
        _ => {
            return Err(Failure::usage(format!(
                "Неизвестное действие питания: {action}"
            )));
        }
    };
    run_inherit("systemctl", &[verb])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn package_names_are_validated() {
        assert!(is_valid_package("firefox-esr"));
        assert!(is_valid_package("docker.io"));
        assert!(is_valid_package("g++"));
        assert!(!is_valid_package(""));
        assert!(!is_valid_package("a"));
        assert!(!is_valid_package("-o"));
        assert!(!is_valid_package("foo bar"));
        assert!(!is_valid_package("foo;id"));
        assert!(!is_valid_package("Foo"));
    }

    #[test]
    fn usernames_and_hostnames_are_validated() {
        assert!(valid_username("dmitry"));
        assert!(valid_username("_svc-1"));
        assert!(!valid_username("root;id"));
        assert!(!valid_username("-root"));
        assert!(!valid_username("Dmitry"));
        assert!(valid_hostname("winly-pc"));
        assert!(valid_hostname("pc1"));
        assert!(!valid_hostname("bad-"));
        assert!(!valid_hostname("-bad"));
        assert!(!valid_hostname("bad_host"));
    }

    #[test]
    fn account_payload_parses_camel_case() {
        let payload: AccountUpdatePayload = serde_json::from_str(
            r#"{"username":"dmitry","fullName":"Дмитрий","hostname":"winly-pc","password":""}"#,
        )
        .unwrap();
        assert_eq!(payload.username, "dmitry");
        assert_eq!(payload.full_name, "Дмитрий");
        assert_eq!(payload.hostname, "winly-pc");
        assert!(payload.password.is_empty());
        assert_eq!(normalize_full_name("Ivanov, Ivan").unwrap(), "Ivanov  Ivan");
        assert!(validate_password("").is_ok());
        assert!(validate_password("short").is_err());
        assert!(validate_password("12345678").is_ok());
    }
}
