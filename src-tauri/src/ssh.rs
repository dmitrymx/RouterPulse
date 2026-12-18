use crate::config::RouterConfig;
use russh::client::{self, Handler, KeyboardInteractiveAuthResponse};
use russh::keys::ssh_key::PublicKey;
use russh::ChannelMsg;
use std::sync::Arc;
use std::time::Duration;

struct AcceptAllHandler;

#[async_trait::async_trait]
impl Handler for AcceptAllHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        _server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        Ok(true)
    }
}

pub async fn exec_ssh(cfg: &RouterConfig, command: &str, timeout_secs: u64) -> Result<String, String> {
    let fut = async {
        let ssh_cfg = Arc::new(client::Config {
            inactivity_timeout: Some(Duration::from_secs(timeout_secs)),
            ..Default::default()
        });

        let host = cfg.host.trim();
        let user = cfg.username.trim();
        let addr = (host, cfg.ssh_port);

        let mut session = client::connect(ssh_cfg, addr, AcceptAllHandler)
            .await
            .map_err(|e| format!("SSH подключение к {host}:{} не удалось: {e}", cfg.ssh_port))?;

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

        let mut output = Vec::new();
        while let Some(msg) = channel.wait().await {
            match msg {
                ChannelMsg::Data { ref data } => output.extend_from_slice(data),
                ChannelMsg::ExtendedData { ref data, .. } => output.extend_from_slice(data),
                ChannelMsg::Eof | ChannelMsg::Close => break,
                _ => {}
            }
        }

        let _ = session
            .disconnect(russh::Disconnect::ByApplication, "", "en")
            .await;

        Ok(String::from_utf8_lossy(&output).to_string())
    };

    tokio::time::timeout(Duration::from_secs(timeout_secs), fut)
        .await
        .map_err(|_| "Таймаут SSH-подключения к роутеру".to_string())?
}
