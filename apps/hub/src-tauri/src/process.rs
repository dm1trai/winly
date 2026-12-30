//! Запуск внешних команд и привилегированного helper через sudo -A
//! (пароль запрашивает собственное окно Winly, см. /usr/lib/winly/winly-askpass).

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};

use tauri::{AppHandle, Emitter};

pub const DEFAULT_HELPER_PATH: &str = "/usr/lib/winly/winly-helper";
pub const DEFAULT_ASKPASS_PATH: &str = "/usr/lib/winly/winly-askpass";
pub const HELPER_LOG_EVENT: &str = "helper-log";

/// Путь к helper: WINLY_HELPER_PATH или /usr/lib/winly/winly-helper.
pub fn helper_path() -> String {
    match std::env::var("WINLY_HELPER_PATH") {
        Ok(value) if !value.trim().is_empty() => value,
        _ => DEFAULT_HELPER_PATH.to_string(),
    }
}

/// WINLY_HELPER_DIRECT=1 запускает helper напрямую, без pkexec (удобно для отладки).
pub fn helper_direct() -> bool {
    matches!(std::env::var("WINLY_HELPER_DIRECT"), Ok(value) if value.trim() == "1")
}

/// Путь к askpass-помощнику: WINLY_ASKPASS_PATH или /usr/lib/winly/winly-askpass.
pub fn askpass_path() -> String {
    match std::env::var("WINLY_ASKPASS_PATH") {
        Ok(value) if !value.trim().is_empty() => value,
        _ => DEFAULT_ASKPASS_PATH.to_string(),
    }
}

/// Готовит команду запуска привилегированного helper.
/// В обычном режиме это `sudo -A <program>`: в live и во время OOBE срабатывает
/// NOPASSWD-правило, в установленной системе пароль спрашивает наше окно askpass.
pub fn privileged_command(program: &str) -> (Command, String) {
    if helper_direct() {
        return (Command::new(program), program.to_string());
    }
    let mut command = Command::new("sudo");
    command
        .arg("-A")
        .arg("--")
        .arg(program)
        .env("SUDO_ASKPASS", askpass_path());
    (command, format!("sudo ({program})"))
}

/// Короткая команда с LC_ALL=C. Возвращает stdout при успехе, иначе текст ошибки.
pub fn run_command(cmd: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(cmd)
        .args(args)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .output()
        .map_err(|err| format!("Не удалось запустить {cmd}: {err}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if stderr.is_empty() {
            let status_text = match output.status.code() {
                Some(code) => format!("код выхода {code}"),
                None => "процесс завершён сигналом".to_string(),
            };
            Err(format!("{cmd}: {status_text}"))
        } else {
            Err(format!("{cmd}: {stderr}"))
        }
    }
}

/// Запускает `winly-helper <subcommand> [args...]` (напрямую или через pkexec),
/// построчно транслирует stdout/stderr в событие `helper-log` и возвращает собранный лог.
pub fn run_helper(
    app: &AppHandle,
    subcommand: &str,
    args: &[String],
    stdin_data: Option<&str>,
) -> Result<String, String> {
    let helper = helper_path();
    let (mut command, program_name) = privileged_command(&helper);
    command.arg(subcommand).args(args);
    command
        .env("LC_ALL", "C.UTF-8")
        .env("DEBIAN_FRONTEND", "noninteractive")
        .stdin(if stdin_data.is_some() { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = command
        .spawn()
        .map_err(|err| format!("Не удалось запустить helper ({program_name}): {err}"))?;

    if let Some(data) = stdin_data {
        if let Some(mut stdin) = child.stdin.take() {
            // Ошибку записи не прерываем: helper мог уже завершиться, причину возьмём из stderr/кода.
            let _ = stdin.write_all(data.as_bytes());
            // stdin закрывается здесь (drop) — helper получает EOF.
        }
    }

    let stdout_handle = child.stdout.take();
    let stderr_handle = child.stderr.take();
    let stdout_app = app.clone();
    let stdout_thread = std::thread::spawn(move || collect_stream(stdout_handle, &stdout_app));
    let stderr_app = app.clone();
    let stderr_thread = std::thread::spawn(move || collect_stream(stderr_handle, &stderr_app));

    let status = child
        .wait()
        .map_err(|err| format!("Не удалось дождаться завершения helper: {err}"))?;
    let stdout_lines = stdout_thread.join().unwrap_or_default();
    let stderr_lines = stderr_thread.join().unwrap_or_default();

    let mut lines = stdout_lines;
    lines.extend(stderr_lines);

    if status.success() {
        Ok(lines.join("\n"))
    } else {
        let status_text = match status.code() {
            Some(code) => format!("код выхода {code}"),
            None => "процесс завершён сигналом".to_string(),
        };
        let tail_start = lines.len().saturating_sub(12);
        let tail = lines[tail_start..].join("\n");
        if tail.is_empty() {
            Err(format!("Команда «{subcommand}» завершилась с ошибкой ({status_text})"))
        } else {
            Err(format!(
                "Команда «{subcommand}» завершилась с ошибкой ({status_text}):\n{tail}"
            ))
        }
    }
}

fn collect_stream<R: Read>(stream: Option<R>, app: &AppHandle) -> Vec<String> {
    let Some(stream) = stream else {
        return Vec::new();
    };
    let mut reader = BufReader::new(stream);
    let mut lines = Vec::new();
    let mut buf = Vec::new();
    loop {
        buf.clear();
        match reader.read_until(b'\n', &mut buf) {
            Ok(0) => break,
            Ok(_) => {
                let text = String::from_utf8_lossy(&buf);
                for raw in text.split(|c| c == '\n' || c == '\r') {
                    let line = raw.trim_end();
                    if line.is_empty() {
                        continue;
                    }
                    let line = line.to_string();
                    let _ = app.emit(HELPER_LOG_EVENT, line.clone());
                    lines.push(line);
                }
            }
            Err(_) => break,
        }
    }
    lines
}

/// Выполняет блокирующую задачу в пуле потоков Tauri, чтобы не занимать main thread.
pub async fn run_blocking<F, T>(label: &'static str, task: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String> + Send + 'static,
    T: Send + 'static,
{
    match tauri::async_runtime::spawn_blocking(task).await {
        Ok(result) => result,
        Err(err) => Err(format!("{label}: фоновая задача завершилась с ошибкой: {err}")),
    }
}
