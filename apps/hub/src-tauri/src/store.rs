//! Каталог приложений и компонентов, состояние установки, установка/удаление через helper.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::process::{run_blocking, run_command, run_helper};

const APPS_JSON: &str = include_str!("../../../../catalog/apps.json");
const COMPONENTS_JSON: &str = include_str!("../../../../catalog/components.json");

#[derive(Debug, Clone, Deserialize)]
pub struct AppDef {
    pub id: String,
    pub package: String,
    #[serde(default)]
    pub name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct AppCatalog {
    #[serde(default)]
    pub apps: Vec<AppDef>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ComponentDef {
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub packages: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComponentStatus {
    pub installed: bool,
    pub installed_packages: Vec<String>,
    pub missing_packages: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreState {
    pub installed_apps: Vec<String>,
    pub installed_packages: Vec<String>,
    pub components: BTreeMap<String, ComponentStatus>,
}

fn catalog() -> &'static AppCatalog {
    static CATALOG: OnceLock<AppCatalog> = OnceLock::new();
    CATALOG.get_or_init(|| serde_json::from_str(APPS_JSON).unwrap_or_default())
}

fn components() -> &'static Vec<ComponentDef> {
    static COMPONENTS: OnceLock<Vec<ComponentDef>> = OnceLock::new();
    COMPONENTS.get_or_init(|| serde_json::from_str(COMPONENTS_JSON).unwrap_or_default())
}

fn package_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[a-z0-9][a-z0-9+.-]+$").expect("package regex is valid"))
}

/// Имя пакета Debian: lowercase, начинается с буквы/цифры, минимум 2 символа.
pub fn validate_package(package: &str) -> Result<String, String> {
    if package_regex().is_match(package) {
        Ok(package.to_string())
    } else {
        Err(format!("Некорректное имя пакета: {package}"))
    }
}

fn validated_packages(packages: &[String]) -> Result<Vec<String>, String> {
    if packages.is_empty() {
        return Err("Компонент не содержит пакетов".to_string());
    }
    packages
        .iter()
        .map(|package| validate_package(package))
        .collect()
}

/// Установленные пакеты по `dpkg-query -W -f '${Status}\\n${Package}\\n'`.
pub fn installed_packages() -> Result<BTreeSet<String>, String> {
    let output = run_command("dpkg-query", &["-W", "-f", r"${Status}\n${Package}\n"])?;
    let lines: Vec<&str> = output.lines().collect();
    let mut installed = BTreeSet::new();
    let mut index = 0;
    while index + 1 < lines.len() {
        let status = lines[index].trim();
        let package = lines[index + 1].trim();
        index += 2;
        if status != "install ok installed" || package.is_empty() {
            continue;
        }
        installed.insert(package.to_string());
    }
    Ok(installed)
}

pub fn build_store_state(installed: &BTreeSet<String>) -> StoreState {
    let mut installed_apps: Vec<String> = catalog()
        .apps
        .iter()
        .filter(|app| installed.contains(&app.package))
        .map(|app| app.id.clone())
        .collect();
    installed_apps.sort();
    installed_apps.dedup();

    let mut components_status: BTreeMap<String, ComponentStatus> = BTreeMap::new();
    for component in components() {
        let mut installed_pkgs = Vec::new();
        let mut missing_pkgs = Vec::new();
        for package in &component.packages {
            if installed.contains(package) {
                installed_pkgs.push(package.clone());
            } else {
                missing_pkgs.push(package.clone());
            }
        }
        components_status.insert(
            component.id.clone(),
            ComponentStatus {
                installed: missing_pkgs.is_empty(),
                installed_packages: installed_pkgs,
                missing_packages: missing_pkgs,
            },
        );
    }

    StoreState {
        installed_apps,
        installed_packages: installed.iter().cloned().collect(),
        components: components_status,
    }
}

pub fn current_store_state() -> Result<StoreState, String> {
    let installed = installed_packages()?;
    Ok(build_store_state(&installed))
}

fn app_by_id(id: &str) -> Result<AppDef, String> {
    catalog()
        .apps
        .iter()
        .find(|app| app.id == id)
        .cloned()
        .ok_or_else(|| "Приложение отсутствует в каталоге".to_string())
}

fn component_by_id(id: &str) -> Result<ComponentDef, String> {
    components()
        .iter()
        .find(|component| component.id == id)
        .cloned()
        .ok_or_else(|| "Компонент не найден".to_string())
}

#[tauri::command]
pub fn get_store_state() -> Result<StoreState, String> {
    current_store_state()
}

#[tauri::command]
pub async fn install_app(app: AppHandle, id: String) -> Result<String, String> {
    let def = app_by_id(&id)?;
    let package = validate_package(&def.package)?;
    run_blocking("Установка приложения", move || {
        run_helper(&app, "apt-install", &[package], None)
    })
    .await
}

#[tauri::command]
pub async fn remove_app(app: AppHandle, id: String) -> Result<String, String> {
    let def = app_by_id(&id)?;
    let package = validate_package(&def.package)?;
    run_blocking("Удаление приложения", move || {
        run_helper(&app, "apt-remove", &[package], None)
    })
    .await
}

#[tauri::command]
pub async fn install_component(app: AppHandle, id: String) -> Result<String, String> {
    let def = component_by_id(&id)?;
    let packages = validated_packages(&def.packages)?;
    run_blocking("Установка компонента", move || {
        run_helper(&app, "apt-install", &packages, None)
    })
    .await
}

#[tauri::command]
pub async fn remove_component(app: AppHandle, id: String) -> Result<String, String> {
    let def = component_by_id(&id)?;
    let packages = validated_packages(&def.packages)?;
    run_blocking("Удаление компонента", move || {
        run_helper(&app, "apt-remove", &packages, None)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_catalogs_parse() {
        assert_eq!(catalog().apps.len(), 205);
        assert_eq!(components().len(), 13);
        assert!(catalog().apps.iter().all(|app| validate_package(&app.package).is_ok()));
        assert!(components()
            .iter()
            .all(|component| component.packages.iter().all(|p| validate_package(p).is_ok())));
    }

    #[test]
    fn package_validation_rejects_injection() {
        assert!(validate_package("firefox-esr").is_ok());
        assert!(validate_package("docker.io").is_ok());
        assert!(validate_package("g++").is_ok());
        assert!(validate_package("").is_err());
        assert!(validate_package("-o").is_err());
        assert!(validate_package("foo;rm -rf /").is_err());
        assert!(validate_package("Foo").is_err());
        assert!(validate_package("a").is_err());
    }

    #[test]
    fn store_state_matches_catalog() {
        let mut installed = BTreeSet::new();
        for package in ["firefox-esr", "wine", "wine64", "git"] {
            installed.insert(package.to_string());
        }
        let state = build_store_state(&installed);
        assert!(state.installed_apps.contains(&"firefox-esr".to_string()));
        assert_eq!(state.installed_packages.len(), 4);
        let wine = state.components.get("wine").expect("wine component");
        assert!(!wine.installed);
        assert_eq!(wine.installed_packages, vec!["wine".to_string(), "wine64".to_string()]);
        assert_eq!(wine.missing_packages, vec!["winetricks".to_string(), "winly-wine".to_string()]);
        let development = state.components.get("development").expect("development component");
        assert_eq!(development.installed_packages, vec!["git".to_string()]);
    }
}
