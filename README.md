# RouterPulse

<p align="center">
  <strong>Лёгкий десктопный центр управления для роутеров OpenWrt и Forkop (sing-box / Clash API)</strong>
</p>

<p align="center">
  <a href="https://github.com/dmitrymx/RouterPulse/releases/latest">
    <img src="https://img.shields.io/github/v/release/dmitrymx/RouterPulse?style=flat-square&label=Release&color=2563eb" alt="Latest Release" />
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-0f172a?style=flat-square" alt="Platform: Windows | macOS" />
  <img src="https://img.shields.io/badge/Built%20with-Rust%20%2B%20Tauri%20v2-ea580c?style=flat-square" alt="Built with Rust + Tauri v2" />
  <img src="https://img.shields.io/badge/Router-OpenWrt%20%7C%20sing--box-059669?style=flat-square" alt="OpenWrt | sing-box" />
</p>

---

## Возможности

- **Обзор роутера (телеметрия OpenWrt):** живые графики скорости WAN (Down/Up), загрузка CPU и RAM, температура, аптайм, скорость физических портов (`1000 / 100 Мбит/с`), быстрые тумблеры сервисов (**Forkop**, **SQM**, **Zapret**), статус **AmneziaWG (`awg0`)** и перезагрузка роутера.
- **VPN / Forkop (sing-box / Clash API):** параллельный быстрый пинг всех узлов, переключение серверов в 1 клик, автовыбор самого быстрого, подсказки по группам из UCI, быстрое добавление доменов/IP в `user_vpn` или `Direct`, обновление подписки, просмотр логов и перезапуск Forkop.
- **Гейминг-монитор (SQM / DSCP / NAT):** автопоиск активных игровых UDP-серверов (CoD/Warzone, WARDOGS, CS2, Valorant, Roblox и др.) с определением города и дата-центра, тест потерь пакетов и джиттера, приоритизация игрового трафика (**DSCP EF → CAKE Voice**), настройка **Open NAT (UDP 3074)**, проверка игрового DNS, топ устройств по трафику.
- **Устройства и активность:** список онлайн-устройств, живые подключения с определением 25+ сервисов и закрытием соединений, фильтр «Только через VPN», подсветка игрового трафика в VPN, **Wake-on-LAN**, закрепление статического IP, блокировка устройства, ночное расписание и переименование.
- **Wi-Fi и QR-коды:** просмотр Wi-Fi сетей роутера, паролей и генерация QR-кода для быстрого подключения гостей.
- **SSH-терминал и диагностика:** встроенный SSH-терминал OpenWrt с быстрыми командами, аудит пакетов (`apk` / `opkg`), Ping с роутера, HTTPS-тест сайтов, диагностика Forkop и история отвалов WAN/портов.
- **Интернетометр и бэкапы:** многопоточный тест скорости (Пинг + Download + Upload + сравнение «До / После» + журнал измерений) и резервное копирование конфигов OpenWrt в 1 клик.
- **Автообновление:** автоматическая проверка новых релизов на GitHub и обновление для Windows и macOS.
- **Темы, трей и автозапуск:** светлая и тёмная темы, сворачивание в трей с паузой опроса (минимальная нагрузка на ПК и роутер), нативный автозапуск на Windows и macOS (`LaunchAgent`).

---

## Скачивание и установка

Готовые сборки доступны на странице [GitHub Releases](https://github.com/dmitrymx/RouterPulse/releases/latest).

### Windows (`.exe`)

1. Скачайте `.exe` из последнего релиза (`RouterPulse-v*-win64.exe` или установщик `RouterPulse_*_x64-setup.exe`).
2. Запустите приложение.
3. При первом запуске укажите IP-адрес роутера, логин/пароль SSH и порт Clash API (если используется Forkop / sing-box).

### macOS (`.dmg`)

Поддерживается **macOS 10.15 Catalina** и выше:
- **Apple Silicon (M1 / M2 / M3 / M4):** `RouterPulse_*_aarch64.dmg`
- **Intel (x86_64):** `RouterPulse_*_x64.dmg`

1. Откройте `.dmg` и перетащите `RouterPulse.app` в папку **Applications** (`/Applications`).
2. Поскольку сборка не подписана сертификатом Apple Developer, при первом запуске macOS может показать предупреждение Gatekeeper («Приложение повреждено» или «Неизвестный разработчик»). Выполните один раз в Терминале:

```bash
xattr -cr /Applications/RouterPulse.app
```

3. Запустите **RouterPulse** из папки Applications.

---

## Удалённое подключение к роутеру

RouterPulse подключается к роутеру по SSH (порт `22`) и Clash API (обычно порт `9090`). Если вы находитесь вне домашней сети, подключитесь одним из способов:

- **AmneziaWG / WireGuard:** поднимите VPN-туннель к домашнему роутеру и укажите его локальный IP (например, `192.168.1.1`) в настройках RouterPulse.
- **Tailscale:** установите Tailscale на роутер OpenWrt и на ПК, затем укажите Tailscale IP роутера (`100.x.y.z`) в настройках.
- **SSH-туннель (проброс портов):** пробросьте SSH и Clash API через промежуточный сервер:

```bash
ssh -L 2222:192.168.1.1:22 -L 9090:192.168.1.1:9090 user@your-vps-or-home
```

После этого укажите в RouterPulse хост `127.0.0.1`, SSH-порт `2222` и порт Clash API `9090`.

---

## Сборка из исходников

### Общие требования
- **Node.js** 18+ и **npm**
- **Rust** (установка через [rustup.rs](https://rustup.rs))

### Windows
Дополнительно требуются **Microsoft C++ Build Tools** и **WebView2** (предустановлен в Windows 10/11):

```bash
npm install
npm run tauri build
```

Готовый установщик появится в `src-tauri/target/release/bundle/nsis/`.

### macOS
Дополнительно требуются **Xcode Command Line Tools** (`xcode-select --install`):

```bash
npm install
npm run tauri build
```

Кросс-компиляция под Intel (на Apple Silicon):

```bash
rustup target add x86_64-apple-darwin
npm run tauri build -- --target x86_64-apple-darwin
```

Готовые образы `.dmg` и `.app` появятся в `src-tauri/target/release/bundle/dmg/` и `src-tauri/target/release/bundle/macos/`.

---

## Автор

Максимов Д.А. — [@dmitrymx](https://t.me/dmitrymx) • [mxmvdev.ru](https://mxmvdev.ru)
