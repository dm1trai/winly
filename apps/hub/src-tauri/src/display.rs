//! Дисплеи: разбор `xrandr --query`, переключение режимов и частот, авто-режим.

use std::sync::OnceLock;

use regex::Regex;
use serde::Serialize;

use crate::process::run_command;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayModeInfo {
    pub id: String,
    pub width: u32,
    pub height: u32,
    /// Частота обновления в герцах (0.0, если xrandr её не сообщил).
    pub refresh: f64,
    pub current: bool,
    pub preferred: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayOutput {
    pub name: String,
    pub connected: bool,
    pub primary: bool,
    pub current_mode: String,
    pub current_refresh: Option<f64>,
    pub modes: Vec<DisplayModeInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayState {
    pub available: bool,
    pub virtual_machine: bool,
    pub outputs: Vec<DisplayOutput>,
    pub error: String,
}

fn output_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$").expect("output regex is valid"))
}

fn mode_arg_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"^[0-9]{2,5}x[0-9]{2,5}[A-Za-z0-9_.]{0,24}$").expect("mode regex is valid")
    })
}

fn mode_width_height(mode: &str) -> Option<(u32, u32)> {
    let (width_part, height_part) = mode.split_once('x')?;
    if width_part.is_empty() || !width_part.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let height_digits: String = height_part
        .chars()
        .take_while(|ch| ch.is_ascii_digit())
        .collect();
    if height_digits.is_empty() {
        return None;
    }
    let width: u32 = width_part.parse().ok()?;
    let height: u32 = height_digits.parse().ok()?;
    if width == 0 || height == 0 {
        return None;
    }
    Some((width, height))
}

/// Разбирает токен режима вида `60.00*+` / `59.94+` / `60.00*`.
fn parse_rate_token(token: &str) -> (Option<f64>, bool, bool) {
    let current = token.contains('*');
    let preferred = token.contains('+');
    let numeric: String = token
        .chars()
        .take_while(|ch| ch.is_ascii_digit() || *ch == '.')
        .collect();
    let rate = numeric.parse::<f64>().ok().filter(|value| *value > 0.0 && *value < 500.0);
    (rate, current, preferred)
}

/// Разбирает `xrandr --query`: подключённые и отключённые выходы, список режимов
/// (каждая пара разрешение+частота — отдельный режим) и текущий режим с частотой.
pub fn parse_xrandr(output: &str) -> Vec<DisplayOutput> {
    let mut outputs: Vec<DisplayOutput> = Vec::new();
    let mut current_index: Option<usize> = None;
    for raw in output.lines() {
        let line = raw.trim_end_matches('\r');
        if line.trim().is_empty() {
            continue;
        }
        let is_mode_line = line.starts_with(' ') || line.starts_with('\t');
        if !is_mode_line {
            let mut tokens = line.split_whitespace();
            let Some(name) = tokens.next() else {
                continue;
            };
            if name == "Screen" {
                current_index = None;
                continue;
            }
            let rest: Vec<&str> = tokens.collect();
            let connected = rest.first().map(|token| *token == "connected").unwrap_or(false);
            let primary = rest.get(1).map(|token| *token == "primary").unwrap_or(false);
            let mut current_mode = String::new();
            if connected {
                for token in &rest {
                    if let Some(plus) = token.find('+') {
                        let candidate = &token[..plus];
                        if mode_width_height(candidate).is_some() {
                            current_mode = candidate.to_string();
                            break;
                        }
                    }
                }
            }
            outputs.push(DisplayOutput {
                name: name.to_string(),
                connected,
                primary,
                current_mode,
                current_refresh: None,
                modes: Vec::new(),
            });
            current_index = Some(outputs.len() - 1);
            continue;
        }

        let Some(index) = current_index else {
            continue;
        };
        let trimmed = line.trim();
        let mut tokens = trimmed.split_whitespace();
        let Some(mode_id) = tokens.next() else {
            continue;
        };
        let Some((width, height)) = mode_width_height(mode_id) else {
            continue;
        };
        let output = &mut outputs[index];
        for token in tokens {
            let (rate, is_current, preferred) = parse_rate_token(token);
            if !is_current && !preferred && rate.is_none() {
                continue;
            }
            let refresh = rate.unwrap_or(0.0);
            let rounded = (refresh * 100.0).round() / 100.0;
            if let Some(existing) = output
                .modes
                .iter_mut()
                .find(|mode| mode.id == mode_id && (mode.refresh - rounded).abs() < 0.01)
            {
                existing.current |= is_current;
                existing.preferred |= preferred;
            } else {
                output.modes.push(DisplayModeInfo {
                    id: mode_id.to_string(),
                    width,
                    height,
                    refresh: rounded,
                    current: is_current,
                    preferred,
                });
            }
        }
    }
    for output in &mut outputs {
        if output.current_mode.is_empty() {
            if let Some(mode) = output.modes.iter().find(|mode| mode.current) {
                output.current_mode = mode.id.clone();
            }
        }
        if let Some(mode) = output
            .modes
            .iter()
            .find(|mode| mode.current && mode.id == output.current_mode)
        {
            output.current_refresh = Some(mode.refresh);
        }
        // Отключённые выходы не показываем с мусорными режимами.
        if !output.connected {
            output.modes.clear();
        }
    }
    outputs
}

/// Определяет, запущена ли система в виртуальной машине (по DMI).
pub fn is_virtual_machine() -> bool {
    let mut haystack = String::new();
    for path in [
        "/sys/class/dmi/id/product_name",
        "/sys/class/dmi/id/sys_vendor",
        "/sys/class/dmi/id/board_vendor",
        "/sys/class/dmi/id/bios_vendor",
    ] {
        if let Ok(text) = std::fs::read_to_string(path) {
            haystack.push_str(&text);
            haystack.push(' ');
        }
    }
    let haystack = haystack.to_ascii_lowercase();
    [
        "qemu",
        "kvm",
        "virtualbox",
        "vmware",
        "bochs",
        "standard pc",
        "virtual machine",
        "parallels",
        "xen",
        "bhyve",
    ]
    .iter()
    .any(|needle| haystack.contains(needle))
}

pub fn current_display_state() -> DisplayState {
    match run_command("xrandr", &["--query"]) {
        Ok(output) => DisplayState {
            available: true,
            virtual_machine: is_virtual_machine(),
            outputs: parse_xrandr(&output),
            error: String::new(),
        },
        Err(err) => DisplayState {
            available: false,
            virtual_machine: is_virtual_machine(),
            outputs: Vec::new(),
            error: err,
        },
    }
}

#[tauri::command]
pub fn get_display_state() -> DisplayState {
    current_display_state()
}

/// Пытается добавить стандартный режим 1920x1080@60 через cvt (для VM-драйверов,
/// которые не отдают его в списке xrandr). Возвращает имя добавленного режима.
fn add_fullhd_mode(output: &str) -> Option<String> {
    let modeline = run_command("cvt", &["1920", "1080", "60"]).ok()?;
    let line = modeline.lines().find(|line| line.trim_start().starts_with("Modeline"))?;
    let rest = line.trim().strip_prefix("Modeline")?.trim();
    let mut parts = rest.splitn(2, char::is_whitespace);
    let name = parts.next()?.trim_matches('"').to_string();
    let params = parts.next()?.trim();
    if name.is_empty() || params.is_empty() {
        return None;
    }
    let mut args: Vec<&str> = vec!["--newmode", name.as_str()];
    args.extend(params.split_whitespace());
    let _ = run_command("xrandr", &args);
    run_command("xrandr", &["--addmode", output, name.as_str()]).ok()?;
    Some(name)
}

fn apply_mode_raw(output: &str, mode: &str, rate: Option<f64>) -> Result<String, String> {
    let rate_text = rate.filter(|value| *value > 0.0).map(|value| format!("{value:.2}"));
    let mut args: Vec<&str> = vec!["--output", output, "--mode", mode];
    if let Some(text) = rate_text.as_deref() {
        args.push("--rate");
        args.push(text);
    }
    run_command("xrandr", &args)
}

#[tauri::command]
pub fn set_display_mode(output: String, mode: String, rate: Option<f64>) -> Result<DisplayState, String> {
    if !output_regex().is_match(&output) {
        return Err("Некорректное имя вывода".to_string());
    }
    if !mode_arg_regex().is_match(&mode) {
        return Err("Некорректный режим экрана".to_string());
    }
    if let Some(value) = rate {
        if !(20.0..=240.0).contains(&value) {
            return Err("Некорректная частота обновления".to_string());
        }
    }
    if let Err(first) = apply_mode_raw(&output, &mode, rate) {
        // В виртуальных машинах 1920x1080 часто отсутствует в списке — добавляем и повторяем.
        if mode == "1920x1080" {
            let rate_fallback = if rate.is_some() { None } else { None };
            if let Some(added) = add_fullhd_mode(&output) {
                apply_mode_raw(&output, &added, rate_fallback)
                    .map_err(|err| format!("Не удалось применить режим: {first}; {err}"))?;
                return Ok(current_display_state());
            }
        }
        return Err(format!("Не удалось применить режим: {first}"));
    }
    Ok(current_display_state())
}

fn best_mode(output: &DisplayOutput, full_hd: bool) -> Option<&DisplayModeInfo> {
    if full_hd {
        let exact: Vec<&DisplayModeInfo> = output
            .modes
            .iter()
            .filter(|mode| mode.width == 1920 && mode.height == 1080)
            .collect();
        if !exact.is_empty() {
            return exact
                .iter()
                .copied()
                .max_by(|a, b| {
                    let da = (a.refresh - 60.0).abs();
                    let db = (b.refresh - 60.0).abs();
                    db.partial_cmp(&da).unwrap_or(std::cmp::Ordering::Equal)
                });
        }
    }
    output.modes.iter().max_by(|a, b| {
        let area_a = a.width as u64 * a.height as u64;
        let area_b = b.width as u64 * b.height as u64;
        area_a
            .cmp(&area_b)
            .then_with(|| a.refresh.partial_cmp(&b.refresh).unwrap_or(std::cmp::Ordering::Equal))
    })
}

/// Авто-режим: в ВМ — 1920x1080, на реальном железе — максимальное доступное разрешение.
#[tauri::command]
pub fn apply_best_display_mode() -> Result<DisplayState, String> {
    let state = current_display_state();
    if !state.available {
        return Err(state.error);
    }
    let full_hd = state.virtual_machine;
    let mut connected: Vec<&DisplayOutput> = state.outputs.iter().filter(|output| output.connected).collect();
    connected.sort_by_key(|output| !output.primary);
    if connected.is_empty() {
        return Err("Подключённые дисплеи не найдены".to_string());
    }
    let mut last_error: Option<String> = None;
    for output in connected {
        if let Some(mode) = best_mode(output, full_hd) {
            let rate = Some(mode.refresh).filter(|value| *value > 0.0);
            match apply_mode_raw(&output.name, &mode.id, rate) {
                Ok(_) => {}
                Err(err) => {
                    if full_hd && mode.id == "1920x1080" {
                        if let Some(added) = add_fullhd_mode(&output.name) {
                            if let Err(second) = apply_mode_raw(&output.name, &added, rate) {
                                last_error = Some(second);
                            }
                        } else {
                            last_error = Some(err);
                        }
                    } else {
                        last_error = Some(err);
                    }
                }
            }
        } else if full_hd {
            if let Some(added) = add_fullhd_mode(&output.name) {
                if let Err(err) = apply_mode_raw(&output.name, &added, None) {
                    last_error = Some(err);
                }
            }
        }
    }
    let next = current_display_state();
    if let Some(err) = last_error {
        if next.outputs.iter().all(|output| !output.connected || output.current_mode.is_empty()) {
            return Err(err);
        }
    }
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_connected_and_disconnected_outputs() {
        let output = "\
Screen 0: minimum 320 x 200, current 1920 x 1080, maximum 16384 x 16384
eDP-1 connected primary 1920x1080+0+0 (normal left inverted right x axis y axis) 344mm x 194mm
   1920x1080     60.00*+  59.97    59.96
   1680x1050     59.95
   1280x720      60.00
HDMI-1 disconnected (normal left inverted right x axis y axis)
DP-1 connected 2560x1440+1920+0 (normal left inverted right x axis y axis) 597mm x 336mm
   2560x1440     59.95*+
   1920x1080     60.00
        h: width  1920 start 2000 end 2050 total 2200 skew 0 clock 87.27KHz
";
        let outputs = parse_xrandr(output);
        assert_eq!(outputs.len(), 3);
        assert_eq!(outputs[0].name, "eDP-1");
        assert!(outputs[0].connected);
        assert!(outputs[0].primary);
        assert_eq!(outputs[0].current_mode, "1920x1080");
        assert_eq!(outputs[0].current_refresh, Some(60.0));
        // 1920x1080@60, @59.97, @59.96 + 1680x1050 + 1280x720
        assert_eq!(outputs[0].modes.len(), 5);
        assert!(outputs[0].modes[0].current);
        assert!(outputs[0].modes[0].preferred);
        assert!(!outputs[0].modes[1].current);
        assert!((outputs[0].modes[1].refresh - 59.97).abs() < 0.001);
        assert_eq!(outputs[1].name, "HDMI-1");
        assert!(!outputs[1].connected);
        assert_eq!(outputs[1].current_mode, "");
        assert!(outputs[1].modes.is_empty());
        assert_eq!(outputs[2].name, "DP-1");
        assert_eq!(outputs[2].current_mode, "2560x1440");
        assert!(outputs[2].modes[0].current);
        assert_eq!(outputs[2].modes.len(), 2);
    }

    #[test]
    fn parses_duplicate_resolutions_and_interlaced_modes() {
        let output = "\
HDMI-1 connected 1920x1080i+0+0 (normal) 500mm x 300mm
   1920x1080i    60.00*+  50.00
   1920x1080     120.00   60.00   59.94
";
        let outputs = parse_xrandr(output);
        assert_eq!(outputs[0].modes.len(), 5);
        assert_eq!(outputs[0].current_mode, "1920x1080i");
        assert_eq!(outputs[0].current_refresh, Some(60.0));
        let rates: Vec<f64> = outputs[0].modes.iter().filter(|mode| mode.id == "1920x1080").map(|mode| mode.refresh).collect();
        assert_eq!(rates, vec![120.0, 60.0, 59.94]);
    }

    #[test]
    fn validates_output_and_mode_arguments() {
        assert!(output_regex().is_match("HDMI-1"));
        assert!(output_regex().is_match("eDP-1"));
        assert!(output_regex().is_match("DisplayPort-0"));
        assert!(!output_regex().is_match("HDMI-1; reboot"));
        assert!(!output_regex().is_match("--output"));
        assert!(mode_arg_regex().is_match("1920x1080"));
        assert!(mode_arg_regex().is_match("2560x1440i"));
        assert!(mode_arg_regex().is_match("1920x1080_60.00"));
        assert!(!mode_arg_regex().is_match("1920x1080 --rotate left"));
        assert!(!mode_arg_regex().is_match("evil"));
    }
}
