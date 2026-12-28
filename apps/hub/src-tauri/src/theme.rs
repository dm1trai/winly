//! Тема оформления Winly: /etc/winly/theme.conf + ~/.config/winly/theme.conf.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::{Deserialize, Serialize};

use crate::account;

pub const SYSTEM_THEME_PATH: &str = "/etc/winly/theme.conf";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThemeConfig {
    pub edition: String,
    pub color_mode: String,
    pub accent: String,
    pub animations: bool,
    pub wallpaper: String,
}

impl Default for ThemeConfig {
    fn default() -> Self {
        Self {
            edition: "11".to_string(),
            color_mode: "dark".to_string(),
            accent: default_accent("11", "dark").to_string(),
            animations: true,
            wallpaper: String::new(),
        }
    }
}

/// Входные данные set_theme: допускаем как полный ThemeConfig, так и частичный объект.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ThemeInput {
    pub edition: Option<String>,
    pub color_mode: Option<String>,
    pub accent: Option<String>,
    pub animations: Option<bool>,
    pub wallpaper: Option<String>,
}

#[derive(Debug, Clone, Default)]
struct RawTheme {
    edition: Option<String>,
    color_mode: Option<String>,
    accent: Option<String>,
    animations: Option<String>,
    wallpaper: Option<String>,
}

impl RawTheme {
    fn normalize(&self) -> ThemeConfig {
        normalize(
            self.edition.as_deref(),
            self.color_mode.as_deref(),
            self.accent.as_deref(),
            self.animations.as_deref(),
            self.wallpaper.as_deref(),
        )
    }
}

/// Акцент по умолчанию для редакции и режима цвета (как в эталоне frontend).
pub fn default_accent(edition: &str, color_mode: &str) -> &'static str {
    match (edition, color_mode) {
        ("11", "dark") => "#4cc2ff",
        ("11", _) => "#0067c0",
        ("10", "dark") => "#4cc2ff",
        ("10", _) => "#0078d7",
        _ => "#0067c0",
    }
}

fn is_valid_accent(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(|b| b.is_ascii_hexdigit())
}

fn is_valid_wallpaper(value: &str) -> bool {
    value
        .bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

fn parse_animations(value: &str) -> bool {
    !matches!(
        value.trim().to_ascii_lowercase().as_str(),
        "false" | "0" | "no" | "off"
    )
}

/// Приводит набор «сырых» значений к валидному ThemeConfig.
pub fn normalize(
    edition: Option<&str>,
    color_mode: Option<&str>,
    accent: Option<&str>,
    animations: Option<&str>,
    wallpaper: Option<&str>,
) -> ThemeConfig {
    let edition = match edition.map(str::trim) {
        Some("10") => "10",
        _ => "11",
    };
    let color_mode = match color_mode.map(|value| value.trim().to_ascii_lowercase()).as_deref() {
        Some("light") => "light",
        _ => "dark",
    };
    let accent = accent
        .map(str::trim)
        .filter(|value| is_valid_accent(value))
        .map(|value| value.to_ascii_lowercase())
        .unwrap_or_else(|| default_accent(edition, color_mode).to_string());
    let animations = animations.map(parse_animations).unwrap_or(true);
    let wallpaper = wallpaper
        .map(str::trim)
        .filter(|value| is_valid_wallpaper(value))
        .unwrap_or("")
        .to_string();
    ThemeConfig {
        edition: edition.to_string(),
        color_mode: color_mode.to_string(),
        accent,
        animations,
        wallpaper,
    }
}

fn apply_theme_text(text: &str, raw: &mut RawTheme) {
    let mut in_theme = false;
    let mut implicit_theme = true;
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            let section = line[1..line.len() - 1].trim();
            in_theme = section.eq_ignore_ascii_case("theme");
            implicit_theme = false;
            continue;
        }
        if !in_theme && !implicit_theme {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim().to_ascii_lowercase();
        let value = value.trim().trim_matches('"').trim().to_string();
        match key.as_str() {
            "edition" => raw.edition = Some(value),
            "color_mode" | "colormode" => raw.color_mode = Some(value),
            "accent" => raw.accent = Some(value),
            "animations" => raw.animations = Some(value),
            "wallpaper" => raw.wallpaper = Some(value),
            _ => {}
        }
    }
}

fn merge_theme_texts(system: Option<&str>, user: Option<&str>) -> ThemeConfig {
    let mut raw = RawTheme::default();
    if let Some(text) = system {
        apply_theme_text(text, &mut raw);
    }
    if let Some(text) = user {
        apply_theme_text(text, &mut raw);
    }
    raw.normalize()
}

pub fn system_theme_path() -> PathBuf {
    PathBuf::from(SYSTEM_THEME_PATH)
}

/// Пользовательский конфиг: ~/.config/winly/theme.conf.
pub fn user_theme_path() -> PathBuf {
    PathBuf::from(account::current_home())
        .join(".config")
        .join("winly")
        .join("theme.conf")
}

/// Читает системную тему, затем перекрывает её пользовательской.
pub fn load_theme() -> ThemeConfig {
    let system = fs::read_to_string(system_theme_path()).ok();
    let user = fs::read_to_string(user_theme_path()).ok();
    merge_theme_texts(system.as_deref(), user.as_deref())
}

/// Содержимое theme.conf в формате [theme] key=value.
pub fn serialize_theme(theme: &ThemeConfig) -> String {
    format!(
        "[theme]\nedition={}\ncolor_mode={}\naccent={}\nanimations={}\nwallpaper={}\n",
        theme.edition, theme.color_mode, theme.accent, theme.animations, theme.wallpaper
    )
}

fn write_theme_atomic(path: &Path, theme: &ThemeConfig) -> Result<(), String> {
    let dir = path
        .parent()
        .ok_or_else(|| "Некорректный путь к конфигурации темы".to_string())?;
    fs::create_dir_all(dir)
        .map_err(|err| format!("Не удалось создать каталог {}: {err}", dir.display()))?;
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("theme.conf");
    let tmp = dir.join(format!(".{file_name}.tmp.{}", std::process::id()));
    let result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(serialize_theme(theme).as_bytes())?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, path)?;
        Ok(())
    })();
    if let Err(err) = result {
        let _ = fs::remove_file(&tmp);
        return Err(format!("Не удалось сохранить тему в {}: {err}", path.display()));
    }
    Ok(())
}

/// Просим KWin перечитать оформление. Ошибка не критична.
fn notify_kwin() {
    let _ = Command::new("dbus-send")
        .args([
            "--session",
            "--dest=org.kde.KWin",
            "/KWin",
            "org.kde.KWin.reconfigure",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

/// Нормализует тему, атомарно пишет её в ~/.config/winly/theme.conf и уведомляет KWin.
pub fn save_theme(input: ThemeInput) -> Result<ThemeConfig, String> {
    let raw = RawTheme {
        edition: input.edition,
        color_mode: input.color_mode,
        accent: input.accent,
        animations: input.animations.map(|value| value.to_string()),
        wallpaper: input.wallpaper,
    };
    let theme = raw.normalize();
    write_theme_atomic(&user_theme_path(), &theme)?;
    notify_kwin();
    Ok(theme)
}

#[tauri::command]
pub fn get_theme() -> ThemeConfig {
    load_theme()
}

#[tauri::command]
pub fn set_theme(theme: ThemeInput) -> Result<ThemeConfig, String> {
    save_theme(theme)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_accents_match_edition_and_mode() {
        assert_eq!(default_accent("11", "dark"), "#4cc2ff");
        assert_eq!(default_accent("11", "light"), "#0067c0");
        assert_eq!(default_accent("10", "dark"), "#4cc2ff");
        assert_eq!(default_accent("10", "light"), "#0078d7");
    }

    #[test]
    fn normalizes_invalid_values() {
        let theme = normalize(Some("12"), Some("blue"), Some("red"), Some("nope"), Some("../evil"));
        assert_eq!(theme.edition, "11");
        assert_eq!(theme.color_mode, "dark");
        assert_eq!(theme.accent, "#4cc2ff");
        assert!(theme.animations);
        assert_eq!(theme.wallpaper, "");
    }

    #[test]
    fn accepts_valid_values() {
        let theme = normalize(
            Some("10"),
            Some("light"),
            Some("#ABCDEF"),
            Some("false"),
            Some("win10-light-01"),
        );
        assert_eq!(theme.edition, "10");
        assert_eq!(theme.color_mode, "light");
        assert_eq!(theme.accent, "#abcdef");
        assert!(!theme.animations);
        assert_eq!(theme.wallpaper, "win10-light-01");
    }

    #[test]
    fn accents_default_when_missing_for_edition() {
        assert_eq!(normalize(Some("11"), Some("light"), None, None, None).accent, "#0067c0");
        assert_eq!(normalize(Some("10"), Some("light"), None, None, None).accent, "#0078d7");
        assert_eq!(normalize(Some("10"), Some("dark"), None, None, None).accent, "#4cc2ff");
    }

    #[test]
    fn parses_sections_and_merges_user_over_system() {
        let system = "[other]\nwallpaper=ignore-me\n[theme]\nedition=10\ncolor_mode=light\naccent=#112233\nanimations=false\nwallpaper=sys-wall\n";
        let user = "# comment\n[theme]\ncolor_mode=dark\nwallpaper=win11-dark-01\n";
        let theme = merge_theme_texts(Some(system), Some(user));
        assert_eq!(theme.edition, "10");
        assert_eq!(theme.color_mode, "dark");
        assert_eq!(theme.accent, "#112233");
        assert!(!theme.animations);
        assert_eq!(theme.wallpaper, "win11-dark-01");
    }

    #[test]
    fn parses_implicit_theme_section() {
        let theme = merge_theme_texts(Some("edition=10\ncolor_mode=light\n"), None);
        assert_eq!(theme.edition, "10");
        assert_eq!(theme.color_mode, "light");
        assert_eq!(theme.accent, "#0078d7");
    }

    #[test]
    fn serialized_theme_round_trips() {
        let theme = ThemeConfig {
            edition: "10".into(),
            color_mode: "light".into(),
            accent: "#0078d7".into(),
            animations: false,
            wallpaper: "win10-light-01".into(),
        };
        let text = serialize_theme(&theme);
        let parsed = merge_theme_texts(None, Some(&text));
        assert_eq!(parsed, theme);
    }
}
