//! Оконные команды Hub: естественные заголовки, полноэкранные режимы и askpass-окно.

use std::io::Write;

use tauri::{AppHandle, LogicalSize, Manager, Size};

use crate::state::default_title;

/// Применяет оформление главного окна под режим запуска.
pub fn configure_main_window(app: &AppHandle, mode: &str) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.set_title(default_title(mode));
    match mode {
        // Установщик и OOBE занимают весь экран, как в Windows Setup.
        "installer" | "oobe" => {
            let _ = window.set_decorations(false);
            let _ = window.set_fullscreen(true);
        }
        // Компактное модальное окно ввода пароля (аналог UAC).
        "askpass" => {
            let _ = window.set_resizable(false);
            let _ = window.set_min_size(Some(Size::Logical(LogicalSize::new(420.0, 300.0))));
            let _ = window.set_max_size(Some(Size::Logical(LogicalSize::new(480.0, 360.0))));
            let _ = window.set_size(Size::Logical(LogicalSize::new(460.0, 330.0)));
            let _ = window.set_always_on_top(true);
            let _ = window.center();
        }
        _ => {}
    }
}

/// Меняет заголовок главного окна (например, «Параметры — Экран»).
#[tauri::command]
pub fn set_window_title(app: AppHandle, title: String) -> Result<(), String> {
    let clean: String = title
        .chars()
        .filter(|ch| !ch.is_control())
        .take(140)
        .collect();
    let clean = clean.trim().to_string();
    if clean.is_empty() {
        return Err("Пустой заголовок окна".to_string());
    }
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    window
        .set_title(&clean)
        .map_err(|err| format!("Не удалось изменить заголовок окна: {err}"))
}

/// Askpass: печатает пароль в stdout (его читает sudo -A) и завершает процесс.
#[tauri::command]
pub fn askpass_submit(password: String) -> Result<(), String> {
    if password.contains('\n') || password.contains('\r') || password.contains('\0') {
        return Err("Пароль содержит недопустимые символы".to_string());
    }
    {
        let mut stdout = std::io::stdout().lock();
        writeln!(stdout, "{password}")
            .map_err(|err| format!("Не удалось передать пароль: {err}"))?;
        stdout
            .flush()
            .map_err(|err| format!("Не удалось передать пароль: {err}"))?;
    }
    std::process::exit(0);
}

/// Askpass: отмена ввода — sudo получает код 1.
#[tauri::command]
pub fn askpass_cancel() -> Result<(), String> {
    std::process::exit(1);
}

/// Текст приглашения askpass для фронтенда.
#[tauri::command]
pub fn get_askpass_prompt(state: tauri::State<'_, crate::state::AppState>) -> String {
    state.prompt.clone()
}
