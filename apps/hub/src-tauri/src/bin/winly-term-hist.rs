use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

#[derive(Serialize)]
struct Record {
    ts: u64,
    cwd: String,
    command: String,
}

fn history_path() -> PathBuf {
    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
        if !xdg.is_empty() {
            return PathBuf::from(xdg)
                .join("winly")
                .join("terminal")
                .join("history.jsonl");
        }
    }
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"));
    home.join(".local")
        .join("share")
        .join("winly")
        .join("terminal")
        .join("history.jsonl")
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 4 || args[1] != "add" {
        eprintln!("usage: winly-term-hist add <cwd> <command...>");
        std::process::exit(1);
    }
    let cwd = args[2].trim().to_string();
    let command = args[3..].join(" ").trim().to_string();
    if cwd.is_empty()
        || cwd.len() > 1024
        || command.is_empty()
        || command.len() > 4096
        || command.starts_with(' ')
        || command.starts_with("winly-term-hist")
    {
        std::process::exit(0);
    }
    let path = history_path();
    if let Some(parent) = path.parent() {
        if fs::create_dir_all(parent).is_err() {
            std::process::exit(1);
        }
    }
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    let record = Record {
        ts,
        cwd,
        command,
    };
    let Ok(line) = serde_json::to_string(&record) else {
        std::process::exit(1);
    };
    let write_result = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .and_then(|mut file| writeln!(file, "{line}"));
    if write_result.is_err() {
        std::process::exit(1);
    }
}
