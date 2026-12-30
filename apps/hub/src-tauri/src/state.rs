//! Состояние приложения Winly Hub и разбор аргументов запуска.

use std::path::Path;

use serde::Serialize;

use crate::account;
use crate::theme::{self, ThemeConfig};

pub const APP_VERSION: &str = "1.0.0";
pub const ALLOWED_MODES: [&str; 7] = [
    "settings",
    "store",
    "deb-installer",
    "installer",
    "oobe",
    "terminal",
    "askpass",
];

/// Естественный заголовок окна для каждого режима Hub.
pub fn default_title(mode: &str) -> &'static str {
    match mode {
        "store" => "Магазин приложений",
        "deb-installer" => "Установка пакетов Debian",
        "installer" => "Установка Winly",
        "oobe" => "Начальная настройка Winly",
        "terminal" => "Терминал",
        "askpass" => "Контроль учётных записей",
        _ => "Параметры",
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CliArgs {
    pub mode: String,
    pub section: String,
    pub prompt: String,
}

fn normalize_mode(value: Option<&str>) -> String {
    match value.map(|item| item.trim()) {
        Some(mode) if ALLOWED_MODES.contains(&mode) => mode.to_string(),
        _ => "settings".to_string(),
    }
}

fn default_section(mode: &str) -> &'static str {
    match mode {
        "store" => "store",
        "settings" => "appearance",
        _ => "",
    }
}

impl CliArgs {
    pub fn parse() -> Self {
        Self::parse_from(
            std::env::args().skip(1),
            std::env::var("WINLY_MODE").ok(),
            std::env::var("WINLY_SECTION").ok(),
        )
    }

    /// Разбирает `--mode <mode>` / `--mode=<mode>` и `--section <section>` / `--section=<section>`.
    /// Флаги имеют приоритет над WINLY_MODE / WINLY_SECTION.
    pub fn parse_from<I, S>(args: I, env_mode: Option<String>, env_section: Option<String>) -> Self
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        let mut flag_mode: Option<String> = None;
        let mut flag_section: Option<String> = None;
        let mut flag_prompt: Option<String> = None;
        let mut args = args.into_iter().map(|value| value.as_ref().to_string());
        while let Some(arg) = args.next() {
            if arg == "--mode" {
                if let Some(value) = args.next() {
                    flag_mode = Some(value);
                }
            } else if let Some(value) = arg.strip_prefix("--mode=") {
                flag_mode = Some(value.to_string());
            } else if arg == "--section" {
                if let Some(value) = args.next() {
                    flag_section = Some(value);
                }
            } else if let Some(value) = arg.strip_prefix("--section=") {
                flag_section = Some(value.to_string());
            } else if arg == "--prompt" {
                if let Some(value) = args.next() {
                    flag_prompt = Some(value);
                }
            } else if let Some(value) = arg.strip_prefix("--prompt=") {
                flag_prompt = Some(value.to_string());
            }
        }
        let mode = normalize_mode(flag_mode.as_deref().or(env_mode.as_deref()));
        let section = flag_section
            .or(env_section)
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| default_section(&mode).to_string());
        let prompt = flag_prompt
            .or_else(|| std::env::var("WINLY_ASKPASS_PROMPT").ok())
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| "Введите пароль для выполнения операции".to_string());
        Self { mode, section, prompt }
    }
}

#[derive(Debug, Clone)]
pub struct AppState {
    pub mode: String,
    pub section: String,
    pub prompt: String,
}

impl AppState {
    pub fn new() -> Self {
        Self::from_args(CliArgs::parse())
    }

    pub fn from_args(args: CliArgs) -> Self {
        Self {
            mode: args.mode,
            section: args.section,
            prompt: args.prompt,
        }
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapUser {
    pub name: String,
    pub full_name: String,
    pub home: String,
    pub is_admin: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub mode: String,
    pub section: String,
    pub version: String,
    pub user: BootstrapUser,
    pub hostname: String,
    pub theme: ThemeConfig,
    pub live: bool,
    pub prompt: String,
}

/// ISO-режим: запуск с live-носителя (/run/live/medium) или принудительно через WINLY_LIVE=1.
pub fn is_live() -> bool {
    Path::new("/run/live/medium").exists()
        || std::env::var("WINLY_LIVE")
            .map(|value| value.trim() == "1")
            .unwrap_or(false)
}

pub fn build_bootstrap(state: &AppState) -> Bootstrap {
    let username = account::current_username();
    let groups = account::user_groups(&username);
    let is_admin = account::is_admin_groups(&username, &groups);
    Bootstrap {
        mode: state.mode.clone(),
        section: state.section.clone(),
        version: APP_VERSION.to_string(),
        user: BootstrapUser {
            name: username.clone(),
            full_name: account::full_name_for(&username),
            home: account::current_home(),
            is_admin,
        },
        hostname: account::hostname(),
        theme: theme::load_theme(),
        live: is_live(),
        prompt: state.prompt.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(args: &[&str], env_mode: Option<&str>, env_section: Option<&str>) -> CliArgs {
        CliArgs::parse_from(
            args.iter().map(|value| value.to_string()),
            env_mode.map(str::to_string),
            env_section.map(str::to_string),
        )
    }

    #[test]
    fn defaults_to_settings_appearance() {
        let parsed = parse(&[], None, None);
        assert_eq!(parsed.mode, "settings");
        assert_eq!(parsed.section, "appearance");
    }

    #[test]
    fn mode_defaults_section() {
        assert_eq!(parse(&["--mode", "store"], None, None).section, "store");
        assert_eq!(parse(&["--mode", "oobe"], None, None).section, "");
        assert_eq!(parse(&["--mode=terminal"], None, None).mode, "terminal");
        assert_eq!(parse(&["--mode", "installer"], None, None).section, "");
    }

    #[test]
    fn flags_override_env() {
        let parsed = parse(&["--mode", "store", "--section=updates"], Some("oobe"), Some("network"));
        assert_eq!(parsed.mode, "store");
        assert_eq!(parsed.section, "updates");
        let parsed = parse(&[], Some("store"), None);
        assert_eq!(parsed.mode, "store");
        assert_eq!(parsed.section, "store");
    }

    #[test]
    fn unknown_mode_falls_back() {
        assert_eq!(parse(&["--mode", "hacked"], None, None).mode, "settings");
        assert_eq!(parse(&["--mode"], None, None).mode, "settings");
    }
}
