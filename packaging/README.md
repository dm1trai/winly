# Упаковка и runtime Winly

`packaging/rootfs/` — оверлей корня live-системы. `iso/build-iso.sh` копирует
его в `config/includes.chroot`; установщик переносит его на диск, исключая
live-only файлы:

- `/etc/sddm.conf.d/10-winly-live.conf` — автологин live-пользователя `winly`;
- `/etc/polkit-1/rules.d/50-winly-live.rules` и `/etc/sudoers.d/winly-live` —
  беспарольные права временного live-пользователя;
- `/home/winly`;
- `/etc/systemd/system/serial-getty@ttyS0.service.d/` — root-консоль только
  для QEMU smoke-теста;
- `/etc/sddm.conf.d/50-winly-autologin.conf` — создаётся установщиком для
  первого входа в OOBE; helper `oobe-complete` удаляет его после завершения.

## Сборка .deb

В Debian 13 (root) из корня репозитория, после сборки фронтендов
(`apps/shell/dist`, `apps/hub/dist`), Rust (`apps/hub/src-tauri/target/release`)
и наличия Electron:

```bash
bash packaging/build-packages.sh
ls -lh dist/debs
```

Пакеты: `winly-hub` (Tauri Hub + helper-бинарники), `winly-shell` (Electron
шелл), `winly-themes` (обои, иконки, звуки, PNG-обои для блокировки),
`winly-decoration` (KDecoration3 плагин), `winly-wine` (ассоциации .exe/.msi
и скрипты DXVK/VKD3D-Proton).

## Звуки

В публичном репозитории и CI используются только оригинальные звуки Winly
(`assets/public/sounds`, 20 событий × Win10/Win11). Реальные WAV из
`C:\Windows\Media` — проприетарные файлы Microsoft; они не коммитятся.

Для личной сборки:

```bash
python tools/import_windows_media.py --source /path/to/Windows/Media
bash scripts/use-windows-sounds-local.sh   # копирует overlay в assets/public/sounds
```

Каталог `overlays/` в `.gitignore`. После локальной сборки верните
оригинальные файлы через `git checkout -- assets/public/sounds` и не
публикуйте полученный ISO как официальный релиз.

## Wine

`scripts/fetch-wine-runtime.sh` скачивает закреплённые DXVK 3.2.1 и
VKD3D-Proton 3.2 с проверкой SHA256 в `/usr/share/winly/wine` внутри ISO.
`winly-wine-setup` устанавливает x64 DLL в префикс `~/.wine` и прописывает
DLL overrides; `winly-wine-run` обрабатывает `.exe` и `.msi`.
