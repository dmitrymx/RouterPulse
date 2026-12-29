use crate::config::RouterConfig;
use russh::client::{self, Handler, KeyboardInteractiveAuthResponse};
use russh::keys::ssh_key::PublicKey;
use russh::ChannelMsg;
use std::sync::Arc;
use std::time::Duration;

struct KnownRouter(String, u16);

#[async_trait::async_trait]
impl Handler for KnownRouter {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        _server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        let Some(home) = dirs::home_dir() else { return Ok(false); };
        Ok(russh::keys::check_known_hosts_path(&self.0, self.1, _server_public_key, home.join(".ssh").join("known_hosts")).unwrap_or(false))
    }
}

pub async fn exec_ssh(cfg: &RouterConfig, command: &str, timeout_secs: u64) -> Result<String, String> {
    run(cfg,command,timeout_secs,false).await
}

pub async fn checked(cfg:&RouterConfig,command:&str,timeout_secs:u64)->Result<String,String>{
    run(cfg,command,timeout_secs,true).await
}
fn status_ok(status: Option<u32>) -> Result<(),String> {
    match status {
        Some(0)=>Ok(()),
        Some(n)=>Err(format!("Команда завершилась с кодом {n}. Проверьте состояние роутера.")),
        None=>Err("Роутер не подтвердил выполнение команды".into()),
    }
}
#[test]
fn exit_status_required(){
    assert!(status_ok(Some(0)).is_ok());
    assert!(status_ok(Some(1)).is_err() && status_ok(None).is_err());
}
async fn run(cfg:&RouterConfig,command:&str,timeout_secs:u64,strict:bool)->Result<String,String>{
    let fut = async {
        let ssh_cfg = Arc::new(client::Config {
            inactivity_timeout: Some(Duration::from_secs(timeout_secs)),
            ..Default::default()
        });

        let host = cfg.host.trim();
        let user = cfg.username.trim();
        let addr = (host, cfg.ssh_port);

        let mut session = client::connect(ssh_cfg, addr, KnownRouter(host.to_owned(), cfg.ssh_port))
            .await
            .map_err(|e| format!("Проверьте доступность и ключ в ~/.ssh/known_hosts. SSH подключение к {host}:{} не удалось: {e}", cfg.ssh_port))?;

        let mut auth_ok = session
            .authenticate_password(user, &cfg.password)
            .await
            .unwrap_or(false);

        if !auth_ok {
            if let Ok(resp) = session
                .authenticate_keyboard_interactive_start(user, None)
                .await
            {
                match resp {
                    KeyboardInteractiveAuthResponse::Success => auth_ok = true,
                    KeyboardInteractiveAuthResponse::InfoRequest { prompts, .. } => {
                        let answers = vec![cfg.password.clone(); prompts.len()];
                        if let Ok(KeyboardInteractiveAuthResponse::Success) = session
                            .authenticate_keyboard_interactive_respond(answers)
                            .await
                        {
                            auth_ok = true;
                        }
                    }
                    KeyboardInteractiveAuthResponse::Failure => {}
                }
            }
        }

        if !auth_ok {
            return Err("Неверный логин или пароль роутера (проверь раскладку)".to_string());
        }

        let mut channel = session
            .channel_open_session()
            .await
            .map_err(|e| format!("Ошибка открытия SSH-канала: {e}"))?;

        channel
            .exec(true, command)
            .await
            .map_err(|e| format!("Ошибка запуска команды: {e}"))?;

        let mut status=None;
        let mut output = Vec::new();
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { ref data } => output.extend_from_slice(data),
                ChannelMsg::ExtendedData { ref data, .. } => output.extend_from_slice(data),
                ChannelMsg::ExitStatus { exit_status } => status=Some(exit_status),
                ChannelMsg::Close => break,
                _ => {}
            }
        }

        let _ = session
            .disconnect(russh::Disconnect::ByApplication, "", "en")
            .await;

        if strict { status_ok(status)?; }
        Ok(String::from_utf8_lossy(&output).to_string())
    };

    tokio::time::timeout(Duration::from_secs(timeout_secs), fut)
        .await
        .map_err(|_| "Таймаут SSH-подключения к роутеру".to_string())?
}
