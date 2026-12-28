//! winly-installer-helper — привилегированный помощник установки Winly на диск.
//!
//! Запускается из winly-hub через `pkexec /usr/lib/winly/winly-installer-helper`
//! (или напрямую при WINLY_HELPER_DIRECT=1). Получает JSON плана установки на stdin,
//! печатает события в stdout строками `@@WINLY@@{json}` и дублирует их в
//! `/var/log/winly-install.log`. Внешние команды вызываются только через
//! `Command::new(program).args([...])`, без shell.

use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::unix::fs::{symlink, FileTypeExt};
use std::path::Path;
use std::process::{Command, Output, Stdio};
use std::thread::sleep;
use std::time::Duration;

use serde::{Deserialize, Serialize};

const TARGET: &str = "/mnt/winly-target";
const LOG_PATH: &str = "/var/log/winly-install.log";
const MIN_TARGET_DISK_BYTES: u64 = 16 * 1024 * 1024 * 1024;
const SWAP_LARGE_ROOT_BYTES: u64 = 24 * 1024 * 1024 * 1024;

const REQUIRED_TOOLS: [&str; 7] = [
    "parted",
    "mkfs.vfat",
    "mkfs.ext4",
    "rsync",
    "blkid",
    "chroot",
    "grub-install",
];

const USER_GROUPS: [&str; 7] = ["sudo", "audio", "video", "netdev", "plugdev", "input", "render"];

const RSYNC_EXCLUDES: &[&str] = &[
    "--exclude=/proc/*",
    "--exclude=/sys/*",
    "--exclude=/dev/*",
    "--exclude=/run/*",
    "--exclude=/tmp/*",
    "--exclude=/mnt/*",
    "--exclude=/media/*",
    "--exclude=/lost+found",
    "--exclude=/home/winly",
    "--exclude=/etc/fstab",
    "--exclude=/etc/machine-id",
    "--exclude=/var/lib/dbus/machine-id",
    "--exclude=/etc/sddm.conf.d/10-winly-live.conf",
    "--exclude=/etc/sddm.conf.d/50-winly-autologin.conf",
    "--exclude=/etc/sddm.conf",
    "--exclude=/etc/polkit-1/rules.d/50-winly-live.rules",
    "--exclude=/etc/sudoers.d/winly-live",
    "--exclude=/etc/sudoers.d/live",
    "--exclude=/usr/share/polkit-1/rules.d/sudo_on_live.rules",
    "--exclude=/etc/profile.d/zz-live-config_xinit.sh",
    "--exclude=/var/lib/live",
    "--exclude=/var/log/live",
    "--exclude=/etc/live",
    "--exclude=/lib/live",
    "--exclude=/usr/lib/live",
    "--exclude=/var/cache/apt/archives/*.deb",
    "--exclude=/var/lib/apt/lists/*",
    "--exclude=/swapfile",
    "--exclude=/var/log/winly-install.log",
    "--exclude=/etc/systemd/system/serial-getty@ttyS0.service.d/*",
    "--exclude=/etc/systemd/system/serial-getty@ttyS0.service.d",
];

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct InstallPlan {
    disk: String,
    firmware: String,
    edition: String,
    color_mode: String,
    accent: String,
    locale: String,
    keymap: String,
    timezone: String,
    full_name: String,
    username: String,
    password: String,
    hostname: String,
}

#[derive(Clone, Serialize, Deserialize)]
struct InstallLogEvent {
    stage: String,
    message: String,
    percent: u8,
    level: String,
}

/// Пишет события в stdout протоколом `@@WINLY@@{json}` и в лог-файл.
struct Reporter {
    file: Option<File>,
    percent: u8,
}

impl Reporter {
    fn new() -> Self {
        let file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(LOG_PATH)
            .ok();
        Self { file, percent: 0 }
    }

    fn emit(&mut self, stage: &str, message: &str, percent: u8, level: &str) {
        let percent = percent.min(100);
        self.percent = percent;
        let event = InstallLogEvent {
            stage: stage.to_string(),
            message: message.to_string(),
            percent,
            level: level.to_string(),
        };
        if let Ok(json) = serde_json::to_string(&event) {
            let mut stdout = io::stdout().lock();
            let _ = writeln!(stdout, "@@WINLY@@{json}");
            let _ = stdout.flush();
        }
        if let Some(file) = self.file.as_mut() {
            let _ = writeln!(file, "[{stage}] {message}");
            let _ = file.flush();
        }
    }

    fn info(&mut self, stage: &str, message: &str, percent: u8) {
        self.emit(stage, message, percent, "info");
    }

    fn success(&mut self, stage: &str, message: &str, percent: u8) {
        self.emit(stage, message, percent, "success");
    }

    fn warn(&mut self, stage: &str, message: &str) {
        let percent = self.percent;
        self.emit(stage, message, percent, "warn");
    }

    fn error(&mut self, message: &str) {
        let percent = self.percent;
        self.emit("error", message, percent, "error");
    }
}

fn regex_match(pattern: &str, value: &str) -> bool {
    regex::Regex::new(pattern)
        .map(|re| re.is_match(value))
        .unwrap_or(false)
}

/// Те же правила, что и в winly-hub (`installer::validate_plan`).
fn validate_plan(plan: &InstallPlan) -> Result<(), String> {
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

fn command_error(program: &str, output: &Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let status_text = match output.status.code() {
        Some(code) => format!("код выхода {code}"),
        None => "процесс прерван сигналом".to_string(),
    };
    if stderr.is_empty() {
        format!("{program}: {status_text}")
    } else {
        format!("{program}: {stderr}")
    }
}

/// Запуск внешней команды без shell. Возвращает stdout при успехе,
/// при ошибке — текст stderr (или код выхода, если stderr пуст).
fn run(program: &str, args: &[&str]) -> Result<String, String> {
    run_with_input(program, args, None)
}

fn run_with_input(program: &str, args: &[&str], input: Option<&str>) -> Result<String, String> {
    let mut command = Command::new(program);
    command
        .args(args)
        .env("LC_ALL", "C.UTF-8")
        .env("DEBIAN_FRONTEND", "noninteractive")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if input.is_some() {
        command.stdin(Stdio::piped());
    } else {
        command.stdin(Stdio::null());
    }
    let mut child = command
        .spawn()
        .map_err(|err| format!("Не удалось запустить {program}: {err}"))?;
    if let Some(data) = input {
        if let Some(mut stdin) = child.stdin.take() {
            // Ошибку записи не прерываем: команда могла завершиться раньше, статус скажет причину.
            let _ = stdin.write_all(data.as_bytes());
        }
    }
    let output = child
        .wait_with_output()
        .map_err(|err| format!("Не удалось дождаться завершения {program}: {err}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(command_error(program, &output))
    }
}

/// rsync с допуском кода 24 («файлы исчезли во время копирования»).
/// Возвращает (stdout, был_ли_код_24).
fn run_rsync(args: &[&str]) -> Result<(String, bool), String> {
    let output = Command::new("rsync")
        .args(args)
        .env("LC_ALL", "C.UTF-8")
        .env("DEBIAN_FRONTEND", "noninteractive")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|err| format!("Не удалось запустить rsync: {err}"))?;
    if output.status.success() {
        Ok((String::from_utf8_lossy(&output.stdout).into_owned(), false))
    } else if output.status.code() == Some(24) {
        Ok((String::from_utf8_lossy(&output.stdout).into_owned(), true))
    } else {
        Err(command_error("rsync", &output))
    }
}

fn write_file(path: &str, content: &str) -> Result<(), String> {
    if let Some(parent) = Path::new(path).parent() {
        fs::create_dir_all(parent)
            .map_err(|err| format!("Не удалось создать каталог {}: {err}", parent.display()))?;
    }
    fs::write(path, content).map_err(|err| format!("Не удалось записать {path}: {err}"))
}

/// Удаляет файл, ссылку или каталог; отсутствие файла ошибкой не считается.
fn remove_any(path: &str) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) => {
            if meta.file_type().is_dir() {
                fs::remove_dir_all(path).map_err(|err| format!("Не удалось удалить {path}: {err}"))
            } else {
                fs::remove_file(path).map_err(|err| format!("Не удалось удалить {path}: {err}"))
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(format!("Не удалось проверить {path}: {err}")),
    }
}

fn have_tool(name: &str) -> bool {
    if let Some(paths) = env::var_os("PATH") {
        for dir in env::split_paths(&paths) {
            if dir.join(name).is_file() {
                return true;
            }
        }
    }
    for dir in ["/usr/sbin", "/usr/bin", "/sbin", "/bin"] {
        if Path::new(dir).join(name).is_file() {
            return true;
        }
    }
    false
}

/// Источник, смонтированный в `/run/live/medium` (например `/dev/sr0` или `/dev/sdb1`).
fn live_source() -> Option<String> {
    let output = Command::new("findmnt")
        .args(["-no", "SOURCE", "/run/live/medium"])
        .stdin(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let raw = String::from_utf8_lossy(&output.stdout);
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let value = trimmed.split('[').next().unwrap_or(trimmed).trim();
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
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

/// Имя блочного диска для раздела (`sdb1` → `sdb`, `nvme0n1p1` → `nvme0n1`).
fn parent_disk_name(dev: &str) -> String {
    let sys_path = format!("/sys/class/block/{dev}");
    if Path::new(&sys_path).exists() {
        if !Path::new(&format!("{sys_path}/partition")).exists() {
            return dev.to_string();
        }
        if let Ok(real) = fs::canonicalize(&sys_path) {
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

fn live_source_disk() -> Option<String> {
    let source = live_source()?;
    let dev = source.strip_prefix("/dev/")?;
    if dev.is_empty() {
        return None;
    }
    Some(parent_disk_name(dev))
}

fn unescape_mount(value: &str) -> String {
    value
        .replace("\\040", " ")
        .replace("\\011", "\t")
        .replace("\\012", "\n")
        .replace("\\134", "\\")
}

/// Относится ли устройство-источник (`/dev/sda1`, `/dev/nvme0n1p2`) к диску (`/dev/sda`, `/dev/nvme0n1`).
fn source_on_disk(source: &str, disk: &str) -> bool {
    if source == disk {
        return true;
    }
    let Some(rest) = source.strip_prefix(disk) else {
        return false;
    };
    if rest.is_empty() {
        return true;
    }
    if rest.chars().all(|ch| ch.is_ascii_digit()) {
        return true;
    }
    if let Some(tail) = rest.strip_prefix('p') {
        return !tail.is_empty() && tail.chars().all(|ch| ch.is_ascii_digit());
    }
    false
}

fn mounted_sources_on_disk(disk: &str) -> Vec<(String, String)> {
    let Ok(text) = fs::read_to_string("/proc/mounts") else {
        return Vec::new();
    };
    let mut found = Vec::new();
    for line in text.lines() {
        let mut fields = line.split_whitespace();
        let Some(source) = fields.next() else {
            continue;
        };
        let Some(mountpoint) = fields.next() else {
            continue;
        };
        let source = unescape_mount(source);
        if source_on_disk(&source, disk) {
            found.push((source, unescape_mount(mountpoint)));
        }
    }
    found
}

fn is_protected_mount(source: &str, mountpoint: &str, live: Option<&str>) -> bool {
    mountpoint == "/"
        || mountpoint == "/run/live"
        || mountpoint.starts_with("/run/live/")
        || live == Some(source)
}

/// Отмонтирует всё, что смонтировано с целевого диска (кроме live/root), иначе ошибка.
fn ensure_unmounted(reporter: &mut Reporter, disk: &str) -> Result<(), String> {
    let live = live_source();
    let active = mounted_sources_on_disk(disk);
    for (source, mountpoint) in &active {
        if is_protected_mount(source, mountpoint, live.as_deref()) {
            continue;
        }
        let percent = reporter.percent;
        reporter.info(
            "validate",
            &format!("Отмонтирование {mountpoint} ({source})…"),
            percent,
        );
        run("umount", &[mountpoint.as_str()])
            .map_err(|err| format!("Не удалось отмонтировать {mountpoint}: {err}"))?;
    }
    let remaining: Vec<(String, String)> = mounted_sources_on_disk(disk)
        .into_iter()
        .filter(|(source, mountpoint)| {
            !is_protected_mount(source, mountpoint, live.as_deref())
        })
        .collect();
    if let Some((source, mountpoint)) = remaining.first() {
        return Err(format!(
            "Точка монтирования {mountpoint} ({source}) всё ещё занята. Закройте использующие диск программы и повторите установку"
        ));
    }
    Ok(())
}

fn validate_target_disk(reporter: &mut Reporter, disk: &str, firmware: &str) -> Result<(), String> {
    let meta = fs::metadata(disk).map_err(|err| format!("Диск {disk} недоступен: {err}"))?;
    if !meta.file_type().is_block_device() {
        return Err(format!("{disk} не является блочным устройством"));
    }
    let size_text = run("blockdev", &["--getsize64", disk])
        .map_err(|err| format!("Не удалось определить размер диска {disk}: {err}"))?;
    let size_bytes: u64 = size_text
        .trim()
        .parse()
        .map_err(|_| format!("Не удалось определить размер диска {disk}"))?;
    if size_bytes < MIN_TARGET_DISK_BYTES {
        return Err(format!(
            "Диск {disk} слишком мал: для установки требуется не менее 16 GiB"
        ));
    }
    if let Some(name) = disk.strip_prefix("/dev/") {
        if live_source_disk().as_deref() == Some(name) {
            return Err(
                "Нельзя установить систему на диск, с которого загружена Live-система".to_string(),
            );
        }
    }
    ensure_unmounted(reporter, disk)?;
    if firmware == "uefi" && !Path::new("/sys/firmware/efi").exists() {
        return Err(
            "Установка в режиме UEFI невозможна: система загружена без EFI".to_string(),
        );
    }
    Ok(())
}

fn partition_path(disk: &str, number: u8) -> String {
    if disk.ends_with(|ch: char| ch.is_ascii_digit()) {
        format!("{disk}p{number}")
    } else {
        format!("{disk}{number}")
    }
}

/// Учёт смонтированных точек: cleanup размонтирует их в обратном порядке и делает sync.
#[derive(Default)]
struct Cleanup {
    mounts: Vec<String>,
}

impl Cleanup {
    fn mount(&mut self, args: &[&str], mountpoint: &str) -> Result<(), String> {
        run("mount", args)?;
        self.mounts.push(mountpoint.to_string());
        Ok(())
    }

    fn release(&mut self, reporter: &mut Reporter) {
        let mounts: Vec<String> = self.mounts.drain(..).collect();
        for mountpoint in mounts.into_iter().rev() {
            if run("umount", &[mountpoint.as_str()]).is_err()
                && run("umount", &["-l", mountpoint.as_str()]).is_err()
            {
                reporter.warn("cleanup", &format!("Не удалось отмонтировать {mountpoint}"));
            }
        }
        let _ = run("sync", &[]);
    }
}

fn blkid_uuid(part: &str) -> Result<String, String> {
    let text = run("blkid", &["-s", "UUID", "-o", "value", part])
        .map_err(|err| format!("Не удалось получить UUID для {part}: {err}"))?;
    let uuid = text.trim().to_string();
    if uuid.is_empty() || uuid.chars().any(|ch| ch.is_whitespace()) {
        return Err(format!("Не удалось определить UUID раздела {part}"));
    }
    Ok(uuid)
}

/// fstab, hostname, hosts, locale, timezone, localtime и keyboard в целевой системе.
fn configure_system(
    reporter: &mut Reporter,
    plan: &InstallPlan,
    root_part: &str,
    esp_part: &str,
) -> Result<(), String> {
    reporter.info("configure", "Запись /etc/fstab…", 58);
    let root_uuid = blkid_uuid(root_part)?;
    let esp_uuid = blkid_uuid(esp_part)?;
    let fstab = format!(
        "UUID={root_uuid} / ext4 defaults,noatime,errors=remount-ro 0 1\nUUID={esp_uuid} /boot/efi vfat umask=0077 0 2\n/swapfile none swap sw 0 0\n"
    );
    write_file(&format!("{TARGET}/etc/fstab"), &fstab)?;

    reporter.info("configure", "Настройка имени компьютера и /etc/hosts…", 60);
    write_file(
        &format!("{TARGET}/etc/hostname"),
        &format!("{}\n", plan.hostname),
    )?;
    let hosts = format!(
        "127.0.0.1 localhost\n127.0.1.1 {}\n::1 localhost ip6-localhost ip6-loopback\n",
        plan.hostname
    );
    write_file(&format!("{TARGET}/etc/hosts"), &hosts)?;

    reporter.info(
        "configure",
        "Настройка локали, часового пояса и клавиатуры…",
        62,
    );
    write_file(
        &format!("{TARGET}/etc/default/locale"),
        &format!("LANG={}\n", plan.locale),
    )?;
    write_file(
        &format!("{TARGET}/etc/timezone"),
        &format!("{}\n", plan.timezone),
    )?;
    let zoneinfo = format!("/usr/share/zoneinfo/{}", plan.timezone);
    if !Path::new(&format!("{TARGET}{zoneinfo}")).exists() {
        return Err(format!("В системе отсутствует файл часового пояса {zoneinfo}"));
    }
    let localtime = format!("{TARGET}/etc/localtime");
    remove_any(&localtime)?;
    symlink(&zoneinfo, &localtime)
        .map_err(|err| format!("Не удалось создать ссылку {localtime}: {err}"))?;

    let layout = if plan.keymap == "ru" { "ru,us" } else { "us,ru" };
    let keyboard = format!(
        "XKBMODEL=\"pc105\"\nXKBLAYOUT=\"{layout}\"\nXKBOPTIONS=\"grp:win_space_toggle\"\n"
    );
    write_file(&format!("{TARGET}/etc/default/keyboard"), &keyboard)?;
    reporter.info("configure", "Базовая конфигурация записана", 64);
    Ok(())
}

/// Bind-монтирование /dev, /dev/pts, /proc, /sys и /run в целевую систему.
fn bind_mounts(cleanup: &mut Cleanup) -> Result<(), String> {
    for dir in ["dev", "dev/pts", "proc", "sys", "run"] {
        let path = format!("{TARGET}/{dir}");
        fs::create_dir_all(&path).map_err(|err| format!("Не удалось создать {path}: {err}"))?;
    }
    let dev = format!("{TARGET}/dev");
    let dev_pts = format!("{TARGET}/dev/pts");
    let proc_dir = format!("{TARGET}/proc");
    let sys_dir = format!("{TARGET}/sys");
    let run_dir = format!("{TARGET}/run");
    cleanup.mount(&["--bind", "/dev", dev.as_str()], &dev)?;
    cleanup.mount(&["--bind", "/dev/pts", dev_pts.as_str()], &dev_pts)?;
    cleanup.mount(&["-t", "proc", "proc", proc_dir.as_str()], &proc_dir)?;
    cleanup.mount(&["-t", "sysfs", "sysfs", sys_dir.as_str()], &sys_dir)?;
    cleanup.mount(&["--bind", "/run", run_dir.as_str()], &run_dir)?;
    Ok(())
}

fn chroot_command() -> Command {
    let mut command = Command::new("chroot");
    command
        .arg(TARGET)
        .arg("/usr/bin/env")
        .arg("DEBIAN_FRONTEND=noninteractive")
        .env("LC_ALL", "C.UTF-8")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    command
}

fn chroot_run(program: &str, args: &[&str]) -> Result<String, String> {
    let output = chroot_command()
        .arg(program)
        .args(args)
        .stdin(Stdio::null())
        .output()
        .map_err(|err| format!("Не удалось запустить chroot {program}: {err}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(command_error(program, &output))
    }
}

fn chroot_run_input(program: &str, args: &[&str], input: &str) -> Result<String, String> {
    let mut child = chroot_command()
        .arg(program)
        .args(args)
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|err| format!("Не удалось запустить chroot {program}: {err}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(input.as_bytes());
    }
    let output = child
        .wait_with_output()
        .map_err(|err| format!("Не удалось дождаться завершения chroot {program}: {err}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(command_error(program, &output))
    }
}

/// Настройка целевой системы из chroot: локаль, удаление live-пакетов, initramfs,
/// учётная запись, оформление и автовход SDDM.
fn configure_chroot(reporter: &mut Reporter, plan: &InstallPlan) -> Result<(), String> {
    reporter.info(
        "chroot",
        &format!("Генерация локали {}…", plan.locale),
        66,
    );
    chroot_run("locale-gen", &[plan.locale.as_str()])
        .map_err(|err| format!("Не удалось сгенерировать локаль: {err}"))?;

    reporter.info("chroot", "Удаление пакетов Live-режима…", 68);
    let purge_args = [
        "purge",
        "-y",
        "live-boot",
        "live-boot-initramfs-tools",
        "live-config",
        "live-config-systemd",
        "live-tools",
    ];
    if let Err(err) = chroot_run("apt-get", &purge_args) {
        reporter.warn(
            "chroot",
            &format!("Не удалось удалить пакеты live-режима (продолжаем): {err}"),
        );
    }

    reporter.info("chroot", "Обновление initramfs…", 70);
    let initramfs_usr_sbin = format!("{TARGET}/usr/sbin/update-initramfs");
    let initramfs_usr_bin = format!("{TARGET}/usr/bin/update-initramfs");
    if Path::new(&initramfs_usr_sbin).exists() || Path::new(&initramfs_usr_bin).exists() {
        chroot_run("update-initramfs", &["-u", "-k", "all"])
            .map_err(|err| format!("Не удалось обновить initramfs: {err}"))?;
    }

    reporter.info(
        "chroot",
        &format!("Создание пользователя {}…", plan.username),
        72,
    );
    // The live session creates the temporary "winly" account at boot, and rsync
    // copies its /etc/passwd, /etc/shadow and group databases. Remove it before
    // creating the real account, otherwise names collide or a passwordless live
    // account remains on the installed system.
    if chroot_run("getent", &["passwd", "winly"]).is_ok() {
        let _ = chroot_run("userdel", &["-f", "-r", "winly"]);
    }
    let full_name = plan.full_name.trim();
    chroot_run(
        "useradd",
        &[
            "-m",
            "-s",
            "/bin/bash",
            "-c",
            full_name,
            plan.username.as_str(),
        ],
    )
    .map_err(|err| format!("Не удалось создать пользователя: {err}"))?;

    reporter.info("chroot", "Добавление пользователя в системные группы…", 74);
    for group in USER_GROUPS {
        if chroot_run("getent", &["group", group]).is_ok() {
            chroot_run("usermod", &["-aG", group, plan.username.as_str()])
                .map_err(|err| format!("Не удалось добавить пользователя в группу {group}: {err}"))?;
        }
    }

    reporter.info("chroot", "Установка пароля пользователя…", 76);
    let password_line = format!("{}:{}\n", plan.username, plan.password);
    chroot_run_input("chpasswd", &[], &password_line)
        .map_err(|err| format!("Не удалось установить пароль: {err}"))?;

    reporter.info(
        "chroot",
        "Настройка оформления и домашнего каталога…",
        78,
    );
    let home = format!("{TARGET}/home/{}", plan.username);
    let theme = format!(
        "edition={}\ncolor_mode={}\naccent={}\nanimations=true\nwallpaper=\n",
        plan.edition, plan.color_mode, plan.accent
    );
    write_file(&format!("{home}/.config/winly/theme.conf"), &theme)?;
    for dir in ["Desktop", "Documents", "Downloads", "Pictures"] {
        let path = format!("{home}/{dir}");
        fs::create_dir_all(&path).map_err(|err| format!("Не удалось создать {path}: {err}"))?;
    }
    let uid_text = chroot_run("id", &["-u", plan.username.as_str()])
        .map_err(|err| format!("Не удалось определить uid пользователя: {err}"))?;
    let gid_text = chroot_run("id", &["-g", plan.username.as_str()])
        .map_err(|err| format!("Не удалось определить gid пользователя: {err}"))?;
    let uid = uid_text.trim();
    let gid = gid_text.trim();
    if uid.is_empty()
        || gid.is_empty()
        || !uid.chars().all(|ch| ch.is_ascii_digit())
        || !gid.chars().all(|ch| ch.is_ascii_digit())
    {
        return Err("Не удалось определить uid/gid пользователя".to_string());
    }
    let owner = format!("{uid}:{gid}");
    run("chown", &["-R", owner.as_str(), home.as_str()])
        .map_err(|err| format!("Не удалось назначить владельца домашнего каталога: {err}"))?;

    reporter.info("chroot", "Настройка автовхода SDDM…", 80);
    let sddm_dir = format!("{TARGET}/etc/sddm.conf.d");
    fs::create_dir_all(&sddm_dir).map_err(|err| format!("Не удалось создать {sddm_dir}: {err}"))?;
    let autologin = format!(
        "[Autologin]\nUser={}\nSession=winly.desktop\nRelogin=false\n",
        plan.username
    );
    write_file(
        &format!("{TARGET}/etc/sddm.conf.d/50-winly-autologin.conf"),
        &autologin,
    )?;
    reporter.info("chroot", "Пользователь и система настроены", 82);
    Ok(())
}

/// /etc/default/grub, установка GRUB (UEFI или BIOS), grub-mkconfig и проверка grub.cfg.
fn install_grub(reporter: &mut Reporter, plan: &InstallPlan) -> Result<(), String> {
    reporter.info("boot", "Настройка параметров GRUB…", 84);
    let theme_file = format!("{TARGET}/usr/share/grub/themes/winly/theme.txt");
    let mut grub_default = String::new();
    grub_default.push_str("GRUB_DEFAULT=0\n");
    grub_default.push_str("GRUB_TIMEOUT=3\n");
    grub_default.push_str("GRUB_DISTRIBUTOR=\"Winly\"\n");
    grub_default.push_str("GRUB_CMDLINE_LINUX_DEFAULT=\"quiet splash\"\n");
    grub_default.push_str("GRUB_CMDLINE_LINUX=\"\"\n");
    grub_default.push_str("GRUB_TIMEOUT_STYLE=menu\n");
    grub_default.push_str("GRUB_GFXMODE=1024x768,auto\n");
    if Path::new(&theme_file).exists() {
        grub_default.push_str("GRUB_THEME=\"/boot/grub/themes/winly/theme.txt\"\n");
    }
    write_file(&format!("{TARGET}/etc/default/grub"), &grub_default)?;

    if plan.firmware == "uefi" {
        reporter.info("boot", "Установка загрузчика GRUB (UEFI)…", 86);
        chroot_run(
            "grub-install",
            &[
                "--target=x86_64-efi",
                "--efi-directory=/boot/efi",
                "--bootloader-id=Winly",
                "--no-nvram",
                "--force-extra-removable",
            ],
        )
        .map_err(|err| format!("Не удалось установить GRUB (UEFI): {err}"))?;

        let efi_root = format!("{TARGET}/boot/efi/EFI");
        let boot_dir = format!("{efi_root}/BOOT");
        let boot_efi = format!("{boot_dir}/BOOTX64.EFI");
        if !Path::new(&boot_efi).exists() {
            let shim = format!("{efi_root}/Winly/shimx64.efi");
            let grub = format!("{efi_root}/Winly/grubx64.efi");
            let source = if Path::new(&shim).exists() {
                Some((shim.clone(), true))
            } else if Path::new(&grub).exists() {
                Some((grub.clone(), false))
            } else {
                None
            };
            let Some((source, from_shim)) = source else {
                return Err(format!("Загрузчик UEFI не найден: отсутствует {boot_efi}"));
            };
            fs::create_dir_all(&boot_dir)
                .map_err(|err| format!("Не удалось создать {boot_dir}: {err}"))?;
            fs::copy(&source, &boot_efi).map_err(|err| {
                format!("Не удалось скопировать {source} в {boot_efi}: {err}")
            })?;
            if from_shim && Path::new(&grub).exists() {
                // shim ищет второй этап рядом с собой: кладём grubx64.efi в EFI/BOOT.
                let fallback_grub = format!("{boot_dir}/grubx64.efi");
                if !Path::new(&fallback_grub).exists() {
                    fs::copy(&grub, &fallback_grub).map_err(|err| {
                        format!("Не удалось скопировать {grub} в {fallback_grub}: {err}")
                    })?;
                }
            }
        }
        if !Path::new(&boot_efi).exists() {
            return Err(format!("Загрузчик UEFI не найден: отсутствует {boot_efi}"));
        }
    } else {
        reporter.info("boot", "Установка загрузчика GRUB (BIOS)…", 86);
        chroot_run(
            "grub-install",
            &[
                "--target=i386-pc",
                "--boot-directory=/boot",
                plan.disk.as_str(),
            ],
        )
        .map_err(|err| format!("Не удалось установить GRUB (BIOS): {err}"))?;
    }

    reporter.info("boot", "Генерация /boot/grub/grub.cfg…", 90);
    chroot_run("grub-mkconfig", &["-o", "/boot/grub/grub.cfg"])
        .map_err(|err| format!("Не удалось сгенерировать grub.cfg: {err}"))?;
    let grub_cfg_path = format!("{TARGET}/boot/grub/grub.cfg");
    let grub_cfg = fs::read_to_string(&grub_cfg_path)
        .map_err(|err| format!("Не удалось прочитать {grub_cfg_path}: {err}"))?;
    if !grub_cfg.contains("root=UUID=") || !grub_cfg.contains("linux") {
        return Err(
            "В grub.cfg отсутствуют параметры загрузки ядра (root=UUID= / linux)".to_string(),
        );
    }
    reporter.info("boot", "Загрузчик установлен", 93);
    Ok(())
}

/// Пустой /etc/machine-id и ссылка /var/lib/dbus/machine-id → /etc/machine-id.
fn finalize_machine_id() -> Result<(), String> {
    let machine_id = format!("{TARGET}/etc/machine-id");
    remove_any(&machine_id)?;
    write_file(&machine_id, "")?;
    let dbus_dir = format!("{TARGET}/var/lib/dbus");
    fs::create_dir_all(&dbus_dir)
        .map_err(|err| format!("Не удалось создать {dbus_dir}: {err}"))?;
    let dbus_id = format!("{dbus_dir}/machine-id");
    remove_any(&dbus_id)?;
    symlink("/etc/machine-id", &dbus_id)
        .map_err(|err| format!("Не удалось создать ссылку {dbus_id}: {err}"))?;
    Ok(())
}

/// Основные шаги установки. Cleanup вызывается в main при любом исходе.
fn install(reporter: &mut Reporter, cleanup: &mut Cleanup) -> Result<(), String> {
    let uid_text = run("id", &["-u"])
        .map_err(|err| format!("Не удалось определить права пользователя: {err}"))?;
    if uid_text.trim() != "0" {
        return Err("winly-installer-helper должен запускаться от имени root".to_string());
    }

    let mut input = String::new();
    io::stdin()
        .read_to_string(&mut input)
        .map_err(|err| format!("Не удалось прочитать план установки: {err}"))?;
    let plan: InstallPlan = serde_json::from_str(input.trim())
        .map_err(|err| format!("Некорректный план установки: {err}"))?;
    validate_plan(&plan)?;

    let disk = plan.disk.as_str();

    // 1. Проверка плана, утилит и целевого диска.
    reporter.info("validate", "Проверка плана установки…", 2);
    reporter.info("validate", "Проверка необходимых утилит…", 3);
    let missing: Vec<&str> = REQUIRED_TOOLS
        .iter()
        .copied()
        .filter(|tool| !have_tool(tool))
        .collect();
    if !missing.is_empty() {
        return Err(format!(
            "Не найдены необходимые утилиты: {}",
            missing.join(", ")
        ));
    }
    reporter.info("validate", &format!("Проверка целевого диска {disk}…"), 4);
    validate_target_disk(reporter, disk, &plan.firmware)?;
    reporter.info("validate", "План установки проверен", 5);

    // 2. Разметка диска.
    reporter.info("partition", &format!("Очистка таблицы разделов {disk}…"), 6);
    run("wipefs", &["-a", disk])
        .map_err(|err| format!("Не удалось очистить диск {disk}: {err}"))?;
    run("parted", &["-s", disk, "mklabel", "gpt"])
        .map_err(|err| format!("Не удалось создать таблицу GPT: {err}"))?;

    let esp_part: String;
    let root_part: String;
    if plan.firmware == "uefi" {
        reporter.info(
            "partition",
            "Создание разделов GPT: ESP 512 MiB и корневой ext4…",
            8,
        );
        run("parted", &["-s", disk, "mkpart", "ESP", "fat32", "2MiB", "514MiB"])
            .map_err(|err| format!("Не удалось создать раздел ESP: {err}"))?;
        run("parted", &["-s", disk, "set", "1", "esp", "on"])
            .map_err(|err| format!("Не удалось включить флаг esp: {err}"))?;
        run("parted", &["-s", disk, "mkpart", "root", "ext4", "514MiB", "100%"])
            .map_err(|err| format!("Не удалось создать корневой раздел: {err}"))?;
        esp_part = partition_path(disk, 1);
        root_part = partition_path(disk, 2);
    } else {
        reporter.info(
            "partition",
            "Создание разделов GPT: bios_grub, ESP 512 MiB и корневой ext4…",
            8,
        );
        run("parted", &["-s", disk, "mkpart", "bios_grub", "1MiB", "3MiB"])
            .map_err(|err| format!("Не удалось создать раздел bios_grub: {err}"))?;
        run("parted", &["-s", disk, "set", "1", "bios_grub", "on"])
            .map_err(|err| format!("Не удалось включить флаг bios_grub: {err}"))?;
        run("parted", &["-s", disk, "mkpart", "ESP", "fat32", "3MiB", "515MiB"])
            .map_err(|err| format!("Не удалось создать раздел ESP: {err}"))?;
        run("parted", &["-s", disk, "set", "2", "esp", "on"])
            .map_err(|err| format!("Не удалось включить флаг esp: {err}"))?;
        run("parted", &["-s", disk, "mkpart", "root", "ext4", "515MiB", "100%"])
            .map_err(|err| format!("Не удалось создать корневой раздел: {err}"))?;
        esp_part = partition_path(disk, 2);
        root_part = partition_path(disk, 3);
    }

    reporter.info("partition", "Ожидание появления разделов…", 14);
    if let Err(err) = run("partprobe", &[disk]) {
        reporter.warn("partition", &format!("partprobe: {err}"));
    }
    if let Err(err) = run("udevadm", &["settle"]) {
        reporter.warn("partition", &format!("udevadm settle: {err}"));
    }
    let mut appeared = false;
    for _ in 0..20 {
        if Path::new(&esp_part).exists() && Path::new(&root_part).exists() {
            appeared = true;
            break;
        }
        sleep(Duration::from_millis(250));
    }
    if !appeared {
        return Err(format!(
            "Разделы {esp_part} и {root_part} не появились после разметки"
        ));
    }
    reporter.info("partition", "Разделы созданы", 18);

    // 3. Файловые системы, монтирование, swapfile.
    reporter.info(
        "format",
        &format!("Форматирование {esp_part} в FAT32…"),
        20,
    );
    run(
        "mkfs.vfat",
        &["-F", "32", "-n", "WINLY_EFI", esp_part.as_str()],
    )
    .map_err(|err| format!("Не удалось отформатировать {esp_part}: {err}"))?;
    reporter.info(
        "format",
        &format!("Форматирование {root_part} в ext4…"),
        22,
    );
    run("mkfs.ext4", &["-F", "-L", "Winly", root_part.as_str()])
        .map_err(|err| format!("Не удалось отформатировать {root_part}: {err}"))?;

    fs::create_dir_all(TARGET).map_err(|err| format!("Не удалось создать {TARGET}: {err}"))?;
    reporter.info("format", "Монтирование корневого раздела и ESP…", 24);
    cleanup.mount(&[root_part.as_str(), TARGET], TARGET)?;
    let efi_dir = format!("{TARGET}/boot/efi");
    fs::create_dir_all(&efi_dir).map_err(|err| format!("Не удалось создать {efi_dir}: {err}"))?;
    cleanup.mount(&[esp_part.as_str(), efi_dir.as_str()], &efi_dir)?;

    let root_size_text = run("blockdev", &["--getsize64", root_part.as_str()])
        .map_err(|err| format!("Не удалось определить размер корневого раздела: {err}"))?;
    let root_size: u64 = root_size_text
        .trim()
        .parse()
        .map_err(|_| "Не удалось определить размер корневого раздела".to_string())?;
    let swap_size = if root_size >= SWAP_LARGE_ROOT_BYTES {
        "4G"
    } else {
        "2G"
    };
    let swap_path = format!("{TARGET}/swapfile");
    reporter.info("format", &format!("Создание swapfile {swap_size}…"), 27);
    run("fallocate", &["-l", swap_size, swap_path.as_str()])
        .map_err(|err| format!("Не удалось создать swapfile: {err}"))?;
    run("chmod", &["600", swap_path.as_str()])
        .map_err(|err| format!("Не удалось выставить права на swapfile: {err}"))?;
    run("mkswap", &[swap_path.as_str()])
        .map_err(|err| format!("Не удалось подготовить swapfile: {err}"))?;
    reporter.info("format", "Файловая система и swapfile готовы", 30);

    // 4. Копирование системы.
    reporter.info("copy", "Копирование системы на целевой диск…", 32);
    let mut rsync_args: Vec<&str> = vec!["-aHAX", "--one-file-system"];
    rsync_args.extend_from_slice(RSYNC_EXCLUDES);
    rsync_args.push("/");
    rsync_args.push("/mnt/winly-target/");
    let (_rsync_output, vanished) = run_rsync(&rsync_args)?;
    if vanished {
        reporter.warn(
            "copy",
            "rsync: часть временных файлов изменилась во время копирования (код 24)",
        );
    }

    reporter.info("copy", "Проверка скопированной системы…", 54);
    let winly_shell = format!("{TARGET}/usr/bin/winly-shell");
    let bash = format!("{TARGET}/bin/bash");
    if !Path::new(&winly_shell).exists() {
        return Err(format!(
            "В скопированной системе отсутствует {winly_shell}"
        ));
    }
    if !Path::new(&bash).exists() {
        return Err(format!("В скопированной системе отсутствует {bash}"));
    }
    let serial_dir = format!("{TARGET}/etc/systemd/system/serial-getty@ttyS0.service.d");
    if Path::new(&serial_dir).exists() {
        remove_any(&serial_dir)?;
    }
    reporter.info("copy", "Система скопирована", 56);

    // 5. Базовая конфигурация: fstab, hostname, hosts, locale, timezone, keyboard.
    configure_system(reporter, &plan, root_part.as_str(), esp_part.as_str())?;

    // 6. Bind mounts для chroot.
    reporter.info(
        "configure",
        "Монтирование системных каталогов в целевую систему…",
        65,
    );
    bind_mounts(cleanup)?;

    // 7. Настройка системы из chroot.
    configure_chroot(reporter, &plan)?;

    // 8. Загрузчик GRUB и machine-id.
    install_grub(reporter, &plan)?;
    reporter.info("finalize", "Сброс machine-id…", 96);
    finalize_machine_id()?;
    reporter.success(
        "finalize",
        "Установка завершена, система готова к первой загрузке",
        98,
    );
    Ok(())
}

fn main() {
    let mut reporter = Reporter::new();
    let mut cleanup = Cleanup::default();
    let result = install(&mut reporter, &mut cleanup);
    if result.is_ok() {
        reporter.info("cleanup", "Размонтирование целевой системы…", 99);
    }
    cleanup.release(&mut reporter);
    match result {
        Ok(()) => {
            reporter.success("done", "Установка завершена. Можно перезагрузиться.", 100);
            std::process::exit(0);
        }
        Err(err) => {
            reporter.error(&err);
            eprintln!("{err}");
            std::process::exit(1);
        }
    }
}
