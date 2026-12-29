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


fn profile() -> Result<PathBuf, String> {
    Ok(dirs::config_dir().ok_or("Нет папки настроек")?.join("RouterPulse2").join("profile.dat"))
}

fn protect(data: &[u8], encrypt: bool) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::{Foundation::LocalFree, Security::Cryptography::*};
    use std::ptr::{null, null_mut};
    let input = CRYPT_INTEGER_BLOB { cbData: data.len().try_into().map_err(|_| "Размер профиля")?, pbData: data.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: null_mut() };
    // DPAPI allocates the output with LocalAlloc. Only copy it on success.
    unsafe {
        let ok = if encrypt {
            CryptProtectData(&input, null(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        } else {
            CryptUnprotectData(&input, null_mut(), null(), null(), null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out)
        };
        if ok == 0 { return Err(std::io::Error::last_os_error().to_string()); }
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData.cast());
        Ok(bytes)
    }
}

pub fn load_config() -> Option<RouterConfig> {
    let path = profile().ok()?;
    if path.exists() {
        return serde_json::from_slice(&protect(&fs::read(path).ok()?, false).ok()?).ok();
    }
    let lab = dirs::config_dir()?.join("RouterPulseLab").join("profile.dat");
    if lab.exists() {
        return serde_json::from_slice(&protect(&fs::read(lab).ok()?, false).ok()?).ok();
    }
    let old = dirs::config_dir()?.join("RouterPulse").join("config.json");
    serde_json::from_slice(&fs::read(old).ok()?).ok()
}

pub fn save_config(cfg: &RouterConfig) -> Result<(), String> {
    let path = profile()?;
    let data = protect(&serde_json::to_vec(cfg).map_err(|e| e.to_string())?, true)?;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let temp = path.with_extension("tmp");
    fs::write(&temp, data).and_then(|_| fs::rename(temp, path)).map_err(|e| e.to_string())
}

#[test]
fn profile_roundtrip() {
    let plain = b"demo-only-profile";
    let encrypted = protect(plain, true).unwrap();
    assert_ne!(encrypted, plain);
    assert_eq!(protect(&encrypted, false).unwrap(), plain);
}
