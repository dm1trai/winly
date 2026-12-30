//! Winly Hub backend library: Tauri-команды для Settings, Store, OOBE, .deb-установщика,
//! терминала и установщика системы.

pub mod account;
pub mod audio;
pub mod deb;
pub mod display;
pub mod installer;
pub mod network;
pub mod power;
pub mod process;
pub mod state;
pub mod store;
pub mod sysinfo;
pub mod terminal;
pub mod theme;
pub mod updates;
pub mod window;

use tauri::{Manager, State};

use crate::state::AppState;

#[tauri::command]
fn bootstrap(state: State<'_, AppState>) -> state::Bootstrap {
    state::build_bootstrap(&state)
}

pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new())
        .manage(terminal::TerminalState::default())
        .manage(installer::InstallerState::default())
        .setup(|app| {
            let mode = app.state::<AppState>().mode.clone();
            window::configure_main_window(app.handle(), &mode);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            window::set_window_title,
            window::askpass_submit,
            window::askpass_cancel,
            window::get_askpass_prompt,
            theme::get_theme,
            theme::set_theme,
            sysinfo::get_system_info,
            store::get_store_state,
            store::install_app,
            store::remove_app,
            store::install_component,
            store::remove_component,
            updates::get_updates,
            updates::refresh_updates,
            updates::install_updates,
            deb::inspect_deb,
            deb::install_deb,
            deb::pick_deb_file,
            network::get_network_state,
            network::set_wifi_radio,
            network::scan_wifi,
            network::connect_wifi,
            audio::get_audio_state,
            audio::set_volume,
            audio::toggle_mute,
            audio::set_default_sink,
            display::get_display_state,
            display::set_display_mode,
            display::apply_best_display_mode,
            power::get_power_state,
            power::set_power_profile,
            power::power_action,
            account::get_account_state,
            account::update_account,
            account::oobe_apply_account,
            account::finish_oobe,
            terminal::terminal_create,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_history,
            terminal::terminal_history_clear,
            installer::get_install_summary,
            installer::list_disks,
            installer::start_install,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Winly Hub");
}
