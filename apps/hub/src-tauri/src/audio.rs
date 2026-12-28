//! Звук: громкость и устройства вывода через wpctl (WirePlumber).

use std::process::{Command, Stdio};

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioSink {
    pub id: String,
    pub name: String,
    pub description: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioState {
    pub available: bool,
    pub volume: u32,
    pub muted: bool,
    pub sinks: Vec<AudioSink>,
}

fn wpctl(args: &[&str]) -> Result<String, String> {
    let output = Command::new("wpctl")
        .args(args)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .output()
        .map_err(|err| {
            if err.kind() == std::io::ErrorKind::NotFound {
                "wpctl не найден (WirePlumber не установлен)".to_string()
            } else {
                format!("Не удалось запустить wpctl: {err}")
            }
        })?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if stderr.is_empty() {
            Err(format!(
                "wpctl: код выхода {}",
                output.status.code().unwrap_or(-1)
            ))
        } else {
            Err(stderr)
        }
    }
}

/// `wpctl get-volume @DEFAULT_AUDIO_SINK@` -> `Volume: 0.62 [MUTED]`.
pub fn parse_volume(output: &str) -> Option<(u32, bool)> {
    for line in output.lines() {
        let line = line.trim();
        let Some(rest) = line.strip_prefix("Volume:") else {
            continue;
        };
        let muted = rest.contains("[MUTED]");
        let value_text = rest.trim_start().split_whitespace().next().unwrap_or("");
        let value: f64 = value_text.parse().ok()?;
        if !value.is_finite() {
            return None;
        }
        let percent = (value * 100.0).round().clamp(0.0, 100.0) as u32;
        return Some((percent, muted));
    }
    None
}

struct ParsedSink {
    id: String,
    description: String,
    is_default: bool,
}

fn strip_tree_prefix(line: &str) -> &str {
    line.trim_start_matches(|ch: char| {
        matches!(
            ch,
            ' ' | '\t' | '│' | '├' | '└' | '─' | '┬' | '┌' | '┐' | '┘' | '┴' | '┼'
        )
    })
}

fn is_section_header(trimmed: &str) -> bool {
    let Some(name) = trimmed.strip_suffix(':') else {
        return false;
    };
    !name.is_empty()
        && name
            .chars()
            .all(|ch| ch.is_ascii_alphabetic() || ch == ' ' || ch == '-')
}

fn strip_volume_suffix(text: &str) -> &str {
    let trimmed = text.trim_end();
    if let Some(pos) = trimmed.rfind("[vol:") {
        if trimmed[pos..].ends_with(']') {
            return trimmed[..pos].trim_end();
        }
    }
    trimmed
}

fn split_leading_digits(text: &str) -> Option<(&str, &str)> {
    let end = text
        .bytes()
        .position(|byte| !byte.is_ascii_digit())
        .unwrap_or(text.len());
    if end == 0 {
        return None;
    }
    Some((&text[..end], &text[end..]))
}

fn parse_sink_line(trimmed: &str) -> Option<ParsedSink> {
    let (is_default, rest) = match trimmed.strip_prefix('*') {
        Some(rest) => (true, rest.trim_start()),
        None => (false, trimmed),
    };
    let (id, rest) = split_leading_digits(rest)?;
    let rest = rest.strip_prefix('.')?;
    let description = strip_volume_suffix(rest.trim());
    if description.is_empty() {
        return None;
    }
    Some(ParsedSink {
        id: id.to_string(),
        description: description.to_string(),
        is_default,
    })
}

/// Разбирает секцию Sinks из `wpctl status` (берёт только блок Audio, не Video).
fn parse_sinks(output: &str) -> Vec<ParsedSink> {
    let mut sinks = Vec::new();
    let mut in_audio = true;
    let mut in_sinks = false;
    for raw in output.lines() {
        let line = raw.trim_end_matches('\r');
        if line.trim().is_empty() {
            continue;
        }
        let top_level = line
            .chars()
            .next()
            .map(|ch| !ch.is_whitespace() && !matches!(ch, '│' | '├' | '└' | '─'))
            .unwrap_or(false);
        if top_level {
            let title = line.trim();
            if title == "Audio" {
                in_audio = true;
                in_sinks = false;
            } else if title == "Video" {
                in_audio = false;
                in_sinks = false;
            }
            continue;
        }
        let trimmed = strip_tree_prefix(line);
        if trimmed.is_empty() {
            continue;
        }
        if is_section_header(trimmed) {
            in_sinks = in_audio && trimmed == "Sinks:";
            continue;
        }
        if !in_sinks {
            continue;
        }
        if let Some(sink) = parse_sink_line(trimmed) {
            sinks.push(sink);
        }
    }
    sinks
}

fn property_value(line: &str, key: &str) -> Option<String> {
    let rest = line.strip_prefix(key)?.trim_start();
    let rest = rest.strip_prefix('=')?.trim();
    let rest = rest.strip_prefix('"')?;
    let end = rest.rfind('"')?;
    let value = rest[..end].trim();
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

/// `node.name` и `node.description` из `wpctl inspect <id>`.
fn inspect_node(id: &str) -> (String, String) {
    let Ok(output) = wpctl(&["inspect", id]) else {
        return (String::new(), String::new());
    };
    let mut name = String::new();
    let mut description = String::new();
    for line in output.lines() {
        let trimmed = line.trim();
        let trimmed = trimmed.strip_prefix('*').map(str::trim_start).unwrap_or(trimmed);
        if name.is_empty() {
            if let Some(value) = property_value(trimmed, "node.name") {
                name = value;
            }
        }
        if description.is_empty() {
            if let Some(value) = property_value(trimmed, "node.description") {
                description = value;
            }
        }
    }
    (name, description)
}

pub fn current_audio_state() -> AudioState {
    let volume_output = match wpctl(&["get-volume", "@DEFAULT_AUDIO_SINK@"]) {
        Ok(output) => output,
        Err(_) => {
            return AudioState {
                available: false,
                volume: 0,
                muted: false,
                sinks: Vec::new(),
            };
        }
    };
    let (volume, muted) = parse_volume(&volume_output).unwrap_or((0, false));
    let mut sinks = Vec::new();
    if let Ok(status) = wpctl(&["status"]) {
        for parsed in parse_sinks(&status) {
            let (name, description) = inspect_node(&parsed.id);
            let description = if description.is_empty() {
                parsed.description
            } else {
                description
            };
            let name = if name.is_empty() {
                description.clone()
            } else {
                name
            };
            sinks.push(AudioSink {
                id: parsed.id,
                name,
                description,
                is_default: parsed.is_default,
            });
        }
    }
    AudioState {
        available: true,
        volume,
        muted,
        sinks,
    }
}

#[tauri::command]
pub fn get_audio_state() -> AudioState {
    current_audio_state()
}

#[tauri::command]
pub fn set_volume(value: f64) -> Result<AudioState, String> {
    if !value.is_finite() {
        return Err("Некорректное значение громкости".to_string());
    }
    let percent = value.round().clamp(0.0, 100.0) as i64;
    let arg = format!("{percent}%");
    wpctl(&["set-volume", "@DEFAULT_AUDIO_SINK@", &arg])?;
    Ok(current_audio_state())
}

#[tauri::command]
pub fn toggle_mute() -> Result<AudioState, String> {
    wpctl(&["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"])?;
    Ok(current_audio_state())
}

#[tauri::command]
pub fn set_default_sink(id: String) -> Result<AudioState, String> {
    let valid = !id.is_empty() && id.len() <= 10 && id.bytes().all(|byte| byte.is_ascii_digit());
    if !valid {
        return Err("Некорректный идентификатор устройства вывода".to_string());
    }
    wpctl(&["set-default", &id])?;
    Ok(current_audio_state())
}

#[cfg(test)]
mod tests {
    use super::*;

    const STATUS: &str = "\
PipeWire 'pipewire-0' [1.4.2, pid:1234]
 └─ Clients:
        33. wireplumber
        34. Winly Hub

Audio
 ├─ Devices:
 │      47. Built-in Audio                      [vol: 0.62]
 │
 ├─ Sinks:
 │  *   48. Built-in Audio Analog Stereo        [vol: 0.62]
 │      52. NVIDIA HDMI                         [vol: 0.40]
 │
 ├─ Sources:
 │  *   49. Built-in Audio Analog Stereo        [vol: 1.00]
 │
 ├─ Streams:
 │      60. Firefox                             [vol: 0.50]

Video
 ├─ Devices:
 │      56. Integrated Camera
 │
 ├─ Sinks:
 │      77. Video Sink
";

    #[test]
    fn parses_volume_and_mute() {
        assert_eq!(parse_volume("Volume: 0.62\n"), Some((62, false)));
        assert_eq!(parse_volume("Volume: 0.62 [MUTED]\n"), Some((62, true)));
        assert_eq!(parse_volume("Volume: 1.00\n"), Some((100, false)));
        assert_eq!(parse_volume("Volume: 1.50\n"), Some((100, false)));
        assert_eq!(parse_volume("Volume: 0.00\n"), Some((0, false)));
        assert_eq!(parse_volume("garbage"), None);
    }

    #[test]
    fn parses_audio_sinks_only() {
        let sinks = parse_sinks(STATUS);
        assert_eq!(sinks.len(), 2);
        assert_eq!(sinks[0].id, "48");
        assert_eq!(sinks[0].description, "Built-in Audio Analog Stereo");
        assert!(sinks[0].is_default);
        assert_eq!(sinks[1].id, "52");
        assert_eq!(sinks[1].description, "NVIDIA HDMI");
        assert!(!sinks[1].is_default);
    }

    #[test]
    fn parses_inspect_properties() {
        assert_eq!(
            property_value("node.name = \"alsa_output.pci-0000_00_1f.3.analog-stereo\"", "node.name"),
            Some("alsa_output.pci-0000_00_1f.3.analog-stereo".to_string())
        );
        assert_eq!(
            property_value("node.description = \"Built-in Audio Analog Stereo\"", "node.description"),
            Some("Built-in Audio Analog Stereo".to_string())
        );
        assert_eq!(property_value("node.name = \"\"", "node.name"), None);
        assert_eq!(property_value("media.class = \"Audio/Sink\"", "node.name"), None);
    }
}
