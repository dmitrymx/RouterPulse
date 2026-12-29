use crate::{clash, config, ssh};
use std::sync::Mutex;
use tauri_plugin_notification::NotificationExt;

static TASK: Mutex<Option<tauri::async_runtime::JoinHandle<()>>> = Mutex::new(None);
static LOG: Mutex<Vec<String>> = Mutex::new(Vec::new());

#[tauri::command]
pub fn alert_log() -> Vec<String> {
    LOG.lock().unwrap().clone()
}

fn log(text: String) {
    let mut list = LOG.lock().unwrap();
    let t = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    list.insert(0, format!("{t}|{text}"));
    list.truncate(30);
}

#[tauri::command]
pub fn desktop_alert(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    let result = app
        .notification()
        .builder()
        .title(&title)
        .body(&body)
        .show();
    log(format!(
        "{title} · {body}{}",
        if result.is_err() {
            " · ошибка системы"
        } else {
            ""
        }
    ));
    result.map_err(|e| e.to_string())
}

#[derive(Default)]
struct Alarm {
    misses: u8,
    down: bool,
}
impl Alarm {
    fn check(&mut self, failed: bool) -> Option<bool> {
        self.misses = if failed {
            self.misses.saturating_add(1)
        } else {
            0
        };
        let now = self.misses >= 3;
        if now == self.down {
            return None;
        }
        self.down = now;
        Some(now)
    }
}

fn temp_state(hot: bool, temp: f64, limit: f64) -> bool {
    temp >= if hot { limit - 3.0 } else { limit }
}

#[tauri::command]
pub fn monitor_alerts(
    app: tauri::AppHandle,
    enabled: bool,
    limit: u8,
    group: String,
) -> Result<(), String> {
    let mut task = TASK.lock().unwrap();
    if let Some(old) = task.take() {
        old.abort()
    }
    if !enabled {
        return Ok(());
    }
    let cfg = config::load_config().ok_or("Сначала сохраните профиль")?;
    let limit = limit.clamp(50, 100) as f64;
    *task = Some(tauri::async_runtime::spawn(async move {
        let mut hot = false;
        let mut ssh_alarm = Alarm::default();
        let mut api_alarm = Alarm::default();
        let mut endpoint = Alarm::default();
        let mut node = String::new();
        let alert = |msg: String| {
            let _ = desktop_alert(app.clone(), "RouterPulse".into(), msg);
        };
        loop {
            let raw = ssh::checked(
                &cfg,
                "cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null || echo NA",
                6,
            )
            .await;
            if let Some(bad) = ssh_alarm.check(raw.is_err()) {
                alert(
                    if bad {
                        "Нет ответа по SSH после трёх проверок"
                    } else {
                        "Связь по SSH восстановлена"
                    }
                    .into(),
                );
            }
            if let Ok(ref value) = raw {
                if let Ok(v) = value.trim().parse::<f64>() {
                    let temp = if v > 1000.0 { v / 1000.0 } else { v };
                    let state = temp_state(hot, temp, limit);
                    if state != hot {
                        hot = state;
                        alert(format!(
                            "{} · {temp:.1} °C",
                            if hot {
                                "Достигнут порог температуры"
                            } else {
                                "Температура снизилась"
                            }
                        ));
                    }
                }
            }
            if !group.is_empty() && raw.is_ok() {
                let selected = clash::get_proxies(&cfg)
                    .await
                    .ok()
                    .and_then(|p| p.groups.into_iter().find(|g| g.name == group))
                    .map(|g| g.now)
                    .filter(|n| !n.is_empty());
                if let Some(bad) = api_alarm.check(selected.is_none()) {
                    alert(if bad {
                        format!("Нет данных Clash API о группе {group}")
                    } else {
                        format!("Группа {group} снова доступна")
                    });
                }
                if let Some(n) = selected {
                    if n != node {
                        node = n;
                        endpoint = Alarm::default();
                    }
                    if !matches!(
                        node.to_ascii_lowercase().as_str(),
                        "direct" | "reject" | "block" | "bypass"
                    ) {
                        let delay = clash::ping_proxies(&cfg, vec![node.clone()])
                            .await
                            .ok()
                            .and_then(|m| m.get(&node).copied().flatten());
                        if let Some(bad) = endpoint.check(delay.is_none()) {
                            alert(if bad {
                                format!("{node}: три неудачных проверки через прокси. Проверьте узел и контрольный адрес.")
                            } else {
                                format!("{node}: проверка снова успешна")
                            });
                        }
                    }
                } else {
                    endpoint.misses = 0;
                }
            }
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
        }
    }));
    Ok(())
}
#[test]
fn debounce_and_recovery() {
    let mut a = Alarm::default();
    let events: Vec<_> = [true, true, false, true, true, true, true, false, false]
        .into_iter()
        .filter_map(|x| a.check(x))
        .collect();
    assert_eq!(events, vec![true, false]);
    assert!(temp_state(false, 75., 75.) && temp_state(true, 73., 75.));
    assert!(!temp_state(true, 71., 75.));
}
