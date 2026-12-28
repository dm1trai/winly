use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct TerminalState {
    sessions: Mutex<HashMap<String, Session>>,
    next_id: AtomicU64,
}

#[derive(Serialize)]
pub struct TerminalCreated {
    id: String,
}

#[derive(Clone, Serialize)]
struct TerminalOutput {
    id: String,
    #[serde(rename = "data_b64")]
    data_b64: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    command: String,
    count: u64,
    last_used: u64,
    cwd: String,
}

#[derive(Debug, Serialize)]
pub struct TerminalHistory {
    items: Vec<HistoryItem>,
    total: u64,
    unique: usize,
}

#[derive(Deserialize)]
struct HistoryRecord {
    ts: u64,
    cwd: String,
    command: String,
}

fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"))
}

fn data_dir() -> PathBuf {
    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
        if !xdg.is_empty() {
            return PathBuf::from(xdg);
        }
    }
    home_dir().join(".local").join("share")
}

fn history_path() -> PathBuf {
    data_dir().join("winly").join("terminal").join("history.jsonl")
}

fn clamp_size(value: Option<u16>, default: u16, min: u16, max: u16) -> u16 {
    value.unwrap_or(default).clamp(min, max)
}

#[tauri::command]
pub fn terminal_create(
    app: AppHandle,
    state: State<'_, TerminalState>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> Result<TerminalCreated, String> {
    let cols = clamp_size(cols, 80, 2, 500);
    let rows = clamp_size(rows, 24, 2, 500);
    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("Не удалось открыть PTY: {e}"))?;

    let rcfile = PathBuf::from("/etc/winly/terminal-bashrc");
    let mut command = CommandBuilder::new("/bin/bash");
    if rcfile.exists() {
        command.args(["--rcfile", "/etc/winly/terminal-bashrc", "-i"]);
    } else {
        command.arg("-i");
    }
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env(
        "LANG",
        std::env::var("LANG").unwrap_or_else(|_| "C.UTF-8".to_string()),
    );
    command.env("WINLY_TERMINAL_SESSION", "1");
    command.cwd(home_dir());

    let child = pair
        .slave
        .spawn_command(command)
        .map_err(|e| format!("Не удалось запустить bash: {e}"))?;
    drop(pair.slave);

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("Не удалось читать PTY: {e}"))?;
    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("Не удалось писать в PTY: {e}"))?;

    let id = format!(
        "term-{}",
        state.next_id.fetch_add(1, Ordering::SeqCst) + 1
    );
    let reader_id = id.clone();
    let reader_app = app.clone();
    std::thread::Builder::new()
        .name(format!("winly-pty-{reader_id}"))
        .spawn(move || {
            let mut buffer = [0u8; 8192];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let payload = TerminalOutput {
                            id: reader_id.clone(),
                            data_b64: BASE64.encode(&buffer[..n]),
                        };
                        let _ = reader_app.emit("terminal-output", payload);
                    }
                }
            }
        })
        .map_err(|e| format!("Не удалось запустить поток чтения PTY: {e}"))?;

    let session = Session {
        master: pair.master,
        writer,
        child,
    };
    let mut sessions = state
        .sessions
        .lock()
        .map_err(|_| "Состояние терминала повреждено".to_string())?;
    sessions.insert(id.clone(), session);
    Ok(TerminalCreated { id })
}

#[tauri::command]
pub fn terminal_write(
    state: State<'_, TerminalState>,
    id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = state
        .sessions
        .lock()
        .map_err(|_| "Состояние терминала повреждено".to_string())?;
    let session = sessions
        .get_mut(&id)
        .ok_or_else(|| "Сессия терминала не найдена".to_string())?;
    session
        .writer
        .write_all(data.as_bytes())
        .and_then(|_| session.writer.flush())
        .map_err(|e| format!("Ошибка записи в PTY: {e}"))
}

#[tauri::command]
pub fn terminal_resize(
    state: State<'_, TerminalState>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    let cols = cols.clamp(2, 500);
    let rows = rows.clamp(2, 500);
    let sessions = state
        .sessions
        .lock()
        .map_err(|_| "Состояние терминала повреждено".to_string())?;
    let session = sessions
        .get(&id)
        .ok_or_else(|| "Сессия терминала не найдена".to_string())?;
    session
        .master
        .resize(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("Ошибка изменения размера PTY: {e}"))
}

#[tauri::command]
pub fn terminal_close(state: State<'_, TerminalState>, id: String) -> Result<(), String> {
    let session = {
        let mut sessions = state
            .sessions
            .lock()
            .map_err(|_| "Состояние терминала повреждено".to_string())?;
        sessions.remove(&id)
    };
    if let Some(mut session) = session {
        let _ = session.child.kill();
        drop(session.writer);
        drop(session.master);
    }
    Ok(())
}

#[tauri::command]
pub fn terminal_history() -> Result<TerminalHistory, String> {
    let path = history_path();
    if !path.exists() {
        return Ok(TerminalHistory {
            items: Vec::new(),
            total: 0,
            unique: 0,
        });
    }
    let file = fs::File::open(&path).map_err(|e| format!("Не удалось открыть историю: {e}"))?;
    let reader = BufReader::new(file);
    let mut aggregated: HashMap<String, HistoryItem> = HashMap::new();
    for line in reader.lines().map_while(Result::ok) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let record: HistoryRecord = match serde_json::from_str(trimmed) {
            Ok(record) => record,
            Err(_) => continue,
        };
        if record.command.trim().is_empty() {
            continue;
        }
        let entry = aggregated
            .entry(record.command.clone())
            .or_insert_with(|| HistoryItem {
                command: record.command.clone(),
                count: 0,
                last_used: 0,
                cwd: String::new(),
            });
        entry.count += 1;
        if record.ts >= entry.last_used {
            entry.last_used = record.ts;
            entry.cwd = record.cwd;
        }
    }
    let total: u64 = aggregated.values().map(|item| item.count).sum();
    let mut items: Vec<HistoryItem> = aggregated.into_values().collect();
    items.sort_by(|a, b| {
        b.count
            .cmp(&a.count)
            .then_with(|| b.last_used.cmp(&a.last_used))
            .then_with(|| a.command.cmp(&b.command))
    });
    let unique = items.len();
    Ok(TerminalHistory {
        items,
        total,
        unique,
    })
}

#[tauri::command]
pub fn terminal_history_clear() -> Result<bool, String> {
    let path = history_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Не удалось создать каталог истории: {e}"))?;
    }
    OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .open(&path)
        .map_err(|e| format!("Не удалось очистить историю: {e}"))?;
    Ok(true)
}
