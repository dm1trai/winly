//! Сведения о системе для раздела «О системе».

use std::collections::HashSet;
use std::fs;

use serde::Serialize;

use crate::account;
use crate::process::run_command;
use crate::state::APP_VERSION;
use crate::theme;

pub const BASE_SYSTEM: &str = "Debian 13.8 trixie";
const UNKNOWN: &str = "Неизвестно";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryInfo {
    pub total_kb: u64,
    pub used_kb: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskInfo {
    pub mount: String,
    pub total_kb: u64,
    pub used_kb: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub hostname: String,
    pub username: String,
    pub os: String,
    pub kernel: String,
    pub architecture: String,
    pub edition: String,
    pub base: String,
    pub cpu: String,
    pub gpu: String,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskInfo>,
}

fn kernel_release() -> String {
    if let Ok(text) = run_command("uname", &["-r"]) {
        let value = text.trim();
        if !value.is_empty() {
            return value.to_string();
        }
    }
    if let Ok(text) = fs::read_to_string("/proc/sys/kernel/osrelease") {
        let value = text.trim();
        if !value.is_empty() {
            return value.to_string();
        }
    }
    String::new()
}

fn cpu_model() -> String {
    let Ok(text) = fs::read_to_string("/proc/cpuinfo") else {
        return UNKNOWN.to_string();
    };
    let mut fallback: Option<String> = None;
    for line in text.lines() {
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let key = key.trim();
        let value = value.trim();
        if value.is_empty() {
            continue;
        }
        match key {
            "model name" => return value.to_string(),
            "Hardware" | "Processor" | "cpu model" | "Model" | "uarch" => {
                if fallback.is_none() {
                    fallback = Some(value.to_string());
                }
            }
            _ => {}
        }
    }
    fallback.unwrap_or_else(|| UNKNOWN.to_string())
}

/// Класс устройства из строки `lspci -nn`: VGA / 3D controller / Display controller.
fn is_gpu_class(class_part: &str) -> bool {
    let lower = class_part.to_ascii_lowercase();
    lower.starts_with("vga")
        || lower.starts_with("3d controller")
        || lower.starts_with("display controller")
}

fn gpu_model() -> String {
    let Ok(text) = run_command("lspci", &["-nn"]) else {
        return UNKNOWN.to_string();
    };
    let mut found: Vec<String> = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Первый токен — PCI-адрес (00:02.0), дальше класс устройства.
        let Some((_, class_part)) = trimmed.split_once(char::is_whitespace) else {
            continue;
        };
        if is_gpu_class(class_part) {
            found.push(trimmed.to_string());
        }
    }
    if found.is_empty() {
        UNKNOWN.to_string()
    } else {
        found.join("; ")
    }
}

fn read_memory() -> MemoryInfo {
    let Ok(text) = fs::read_to_string("/proc/meminfo") else {
        return MemoryInfo { total_kb: 0, used_kb: 0 };
    };
    let mut total: u64 = 0;
    let mut available: Option<u64> = None;
    let mut free: u64 = 0;
    let mut buffers: u64 = 0;
    let mut cached: u64 = 0;
    for line in text.lines() {
        let Some((key, rest)) = line.split_once(':') else {
            continue;
        };
        let value = rest
            .split_whitespace()
            .next()
            .and_then(|item| item.parse::<u64>().ok())
            .unwrap_or(0);
        match key.trim() {
            "MemTotal" => total = value,
            "MemAvailable" => available = Some(value),
            "MemFree" => free = value,
            "Buffers" => buffers = value,
            "Cached" => cached = value,
            _ => {}
        }
    }
    let available = available.unwrap_or_else(|| free.saturating_add(buffers).saturating_add(cached));
    MemoryInfo {
        total_kb: total,
        used_kb: total.saturating_sub(available),
    }
}

fn is_excluded_fs(fs_name: &str) -> bool {
    let name = fs_name.to_ascii_lowercase();
    matches!(
        name.as_str(),
        "tmpfs"
            | "devtmpfs"
            | "overlay"
            | "squashfs"
            | "iso9660"
            | "proc"
            | "sysfs"
            | "udev"
            | "devfs"
            | "rootfs"
            | "none"
            | "cgroup"
            | "cgroup2"
            | "autofs"
            | "ramfs"
            | "efivarfs"
            | "pstore"
            | "tracefs"
            | "debugfs"
            | "securityfs"
            | "configfs"
            | "fusectl"
            | "mqueue"
            | "hugetlbfs"
            | "binfmt_misc"
            | "rpc_pipefs"
            | "nsfs"
    ) || name.starts_with("/dev/loop")
        || name.starts_with("/dev/sr")
}

fn is_excluded_mount(mount: &str) -> bool {
    const PREFIXES: [&str; 5] = ["/run", "/proc", "/sys", "/dev", "/snap"];
    PREFIXES
        .iter()
        .any(|prefix| mount == *prefix || mount.starts_with(&format!("{prefix}/")))
}

/// Разбирает `df -Pk`, оставляя только реальные файловые системы.
pub fn parse_df(output: &str) -> Vec<DiskInfo> {
    let mut disks = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut lines = output.lines();
    // Первая строка — заголовок; если её нет, строки с нечисловыми размерами всё равно будут пропущены.
    for line in lines.by_ref() {
        let first = line.split_whitespace().next().unwrap_or("");
        if first.eq_ignore_ascii_case("filesystem") {
            break;
        }
        // Нестандартный вывод без заголовка: обработаем эту строку как обычную.
        if let Some(disk) = parse_df_line(line) {
            if seen.insert(disk.mount.clone()) {
                disks.push(disk);
            }
        }
    }
    for line in lines {
        if let Some(disk) = parse_df_line(line) {
            if seen.insert(disk.mount.clone()) {
                disks.push(disk);
            }
        }
    }
    disks
}

fn parse_df_line(line: &str) -> Option<DiskInfo> {
    let line = line.trim_end();
    if line.trim().is_empty() {
        return None;
    }
    let mut parts = line.split_whitespace();
    let fs_name = parts.next()?;
    let total = parts.next()?;
    let used = parts.next()?;
    let _available = parts.next()?;
    let _capacity = parts.next()?;
    let mount_parts: Vec<&str> = parts.collect();
    if mount_parts.is_empty() {
        return None;
    }
    let mount = mount_parts.join(" ");
    if !mount.starts_with('/') {
        return None;
    }
    if is_excluded_fs(fs_name) || is_excluded_mount(&mount) {
        return None;
    }
    let total_kb: u64 = total.parse().ok()?;
    let used_kb: u64 = used.parse().ok()?;
    if total_kb == 0 {
        return None;
    }
    Some(DiskInfo {
        mount,
        total_kb,
        used_kb,
    })
}

fn edition_label() -> String {
    if theme::load_theme().edition == "10" {
        "Winly 10".to_string()
    } else {
        "Winly 11".to_string()
    }
}

pub fn current_system_info() -> SystemInfo {
    SystemInfo {
        hostname: account::hostname(),
        username: account::current_username(),
        os: format!("Winly {APP_VERSION}"),
        kernel: kernel_release(),
        architecture: std::env::consts::ARCH.to_string(),
        edition: edition_label(),
        base: BASE_SYSTEM.to_string(),
        cpu: cpu_model(),
        gpu: gpu_model(),
        memory: read_memory(),
        disks: run_command("df", &["-Pk"])
            .map(|text| parse_df(&text))
            .unwrap_or_default(),
    }
}

#[tauri::command]
pub fn get_system_info() -> SystemInfo {
    current_system_info()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn df_keeps_only_real_filesystems() {
        let output = "\
Filesystem     1024-blocks     Used Available Capacity Mounted on
overlay          109000000 38100000  70000000      36% /
tmpfs              8000000     1000   7999000       1% /run
devtmpfs           4000000        0   4000000       0% /dev
/dev/sda2        109000000 38100000  70000000      36% /home
/dev/nvme0n1p1      500000    40000    460000       8% /boot/efi
/dev/sr0           1500000  1500000         0     100% /run/live/medium
/dev/loop0          100000   100000         0     100% /snap/core/1
proc                    0        0         0       - /proc
sysfs                   0        0         0       - /sys
";
        let disks = parse_df(output);
        assert_eq!(disks.len(), 2);
        assert_eq!(disks[0].mount, "/home");
        assert_eq!(disks[0].total_kb, 109_000_000);
        assert_eq!(disks[0].used_kb, 38_100_000);
        assert_eq!(disks[1].mount, "/boot/efi");
    }

    #[test]
    fn df_handles_mount_points_with_spaces() {
        let output = "\
Filesystem 1024-blocks Used Available Capacity Mounted on
/dev/sdb1 1000 400 600 40% /mnt/My Disk
";
        let disks = parse_df(output);
        assert_eq!(disks.len(), 1);
        assert_eq!(disks[0].mount, "/mnt/My Disk");
    }

    #[test]
    fn gpu_class_matching() {
        assert!(is_gpu_class("VGA compatible controller [0300]: NVIDIA"));
        assert!(is_gpu_class("3D controller [0302]: NVIDIA"));
        assert!(is_gpu_class("Display controller [0380]: Intel"));
        assert!(!is_gpu_class("Ethernet controller [0200]: Intel"));
        assert!(!is_gpu_class("Audio device [0403]: Intel"));
    }
}
