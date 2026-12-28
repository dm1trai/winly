//! Дисплеи: вывод `xrandr --query` и переключение режимов.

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
    pub current: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayOutput {
    pub name: String,
    pub connected: bool,
    pub current_mode: String,
    pub modes: Vec<DisplayModeInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayState {
    pub available: bool,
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
        Regex::new(r"^[0-9]{2,5}x[0-9]{2,5}[A-Za-z0-9_.]{0,16}$").expect("mode regex is valid")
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

/// Разбирает `xrandr --query`: подключённые и отключённые выходы, список режимов и текущий.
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
                current_mode,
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
        let is_current = tokens.any(|token| token.contains('*'));
        let output = &mut outputs[index];
        if let Some(existing) = output.modes.iter_mut().find(|mode| mode.id == mode_id) {
            if is_current {
                existing.current = true;
            }
        } else {
            output.modes.push(DisplayModeInfo {
                id: mode_id.to_string(),
                width,
                height,
                current: is_current,
            });
        }
    }
    for output in &mut outputs {
        if output.current_mode.is_empty() {
            if let Some(mode) = output.modes.iter().find(|mode| mode.current) {
                output.current_mode = mode.id.clone();
            }
        }
    }
    outputs
}

pub fn current_display_state() -> DisplayState {
    match run_command("xrandr", &["--query"]) {
        Ok(output) => DisplayState {
            available: true,
            outputs: parse_xrandr(&output),
            error: String::new(),
        },
        Err(err) => DisplayState {
            available: false,
            outputs: Vec::new(),
            error: err,
        },
    }
}

#[tauri::command]
pub fn get_display_state() -> DisplayState {
    current_display_state()
}

#[tauri::command]
pub fn set_display_mode(output: String, mode: String) -> Result<DisplayState, String> {
    if !output_regex().is_match(&output) {
        return Err("Некорректное имя вывода".to_string());
    }
    if !mode_arg_regex().is_match(&mode) {
        return Err("Некорректный режим экрана".to_string());
    }
    run_command("xrandr", &["--output", &output, "--mode", &mode])
        .map_err(|err| format!("Не удалось применить режим: {err}"))?;
    Ok(current_display_state())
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
        assert_eq!(outputs[0].current_mode, "1920x1080");
        assert_eq!(outputs[0].modes.len(), 3);
        assert_eq!(outputs[0].modes[0].id, "1920x1080");
        assert_eq!(outputs[0].modes[0].width, 1920);
        assert_eq!(outputs[0].modes[0].height, 1080);
        assert!(outputs[0].modes[0].current);
        assert!(!outputs[0].modes[1].current);
        assert_eq!(outputs[1].name, "HDMI-1");
        assert!(!outputs[1].connected);
        assert_eq!(outputs[1].current_mode, "");
        assert!(outputs[1].modes.is_empty());
        assert_eq!(outputs[2].name, "DP-1");
        assert_eq!(outputs[2].current_mode, "2560x1440");
        assert!(outputs[2].modes[0].current);
        assert!(!outputs[2].modes[1].current);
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
