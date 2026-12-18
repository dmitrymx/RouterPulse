use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RouterConfig {
    pub host: String,
    pub ssh_port: u16,
    pub username: String,
    pub password: String,
    pub clash_port: u16,
    pub clash_secret: String,
    #[serde(default)]
    pub device_names: HashMap<String, String>,
}

impl Default for RouterConfig {
    fn default() -> Self {
        Self {
            host: "192.168.1.1".to_string(),
            ssh_port: 22,
            username: "root".to_string(),
            password: String::new(),
            clash_port: 9090,
            clash_secret: String::new(),
            device_names: HashMap::new(),
        }
    }
}

fn config_path() -> Result<PathBuf, String> {
    let base = dirs::config_dir().ok_or("Не удалось найти папку конфигурации")?;
    let dir = base.join("RouterPulse");
    fs::create_dir_all(&dir).map_err(|e| format!("Ошибка создания папки конфига: {e}"))?;
    Ok(dir.join("config.json"))
}

pub fn load_config() -> Option<RouterConfig> {
    let path = config_path().ok()?;
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

pub fn save_config(cfg: &RouterConfig) -> Result<(), String> {
    let path = config_path()?;
    let data = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, data).map_err(|e| format!("Ошибка записи конфига: {e}"))
}
