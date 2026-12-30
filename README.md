# Winly

Winly — самостоятельный Linux-дистрибутив на базе **Debian 13.8 (trixie)** с
собственным шеллом в двух редакциях, **Winly 11** и **Winly 10**. Проект
создаётся как «Windows-подобный рабочий стол на Linux»: привычные панель
задач, меню «Пуск», настройки, установщик и магазин приложений — но под
капотом обычный Debian с APT, systemd, KWin и X11.

Репозиторий: <https://github.com/dm1trai/winly>

> Winly не связан с Microsoft. Названия Windows упомянуты только для
> описания стиля. В проекте используются собственные ассеты; проприетарные
> файлы Microsoft (обои, иконки, шрифты, звуки, логотипы) в публичные
> релизы не входят.

## Что уже входит

| Компонент | Что делает |
| --- | --- |
| `winly-shell` | Electron + React. Панель задач, меню Пуск Win11/Win10, поиск приложений и окон, быстрые настройки, центр уведомлений, календарь, Task View, Snap Layouts, «Выполнить» (Win+R), Win+X, контекстное меню рабочего стола, переключение тем, звуки запуска и уведомлений. |
| `winly-hub` | Tauri 2 + Rust + React. Отдельные окна: «Параметры», «Магазин приложений», установщик на диск, OOBE, установщик `.deb`, терминал и окно «Контроль учётных записей» (askpass для sudo). |
| `winly-terminal` | Режим Hub: xterm.js 6 + настоящий PTY (`portable-pty`), вкладки, панель «Память команд»: частота, последнее использование, рабочий каталог, поиск, сортировка, избранное, вставка/запуск в один клик. |
| `winly-installer` | Свой Rust-движок установки: GPT, ESP 512 МиБ, ext4, swapfile, GRUB-тема Winly, Plymouth и Debian-подписанный GRUB для Legacy BIOS и UEFI. Спрашивает только диск и подтверждение; учётная запись создаётся в OOBE при первом запуске. |
| `winly-settings` | Персонализация (2 редакции, светлая/тёмная тема, акцент, 34 обоев, 20 системных звуков × 2 варианта), экран (разрешение + частота, подтверждение за 15 с), звук, сеть/Wi-Fi, питание, учётная запись, обновления, «О системе». |
| `winly-store` | Отдельное окно «Магазин приложений»: 205 реальных сторонних приложений из Debian 13 в 8 категориях + 13 наборов компонентов. Установка/удаление через `apt` и привилегированный хелпер. |
| `winly-deb-installer` | Выбор `.deb`, просмотр метаданных (`dpkg-deb`), установка через `apt-get install ./file.deb` с разрешением зависимостей. |
| `winly-decoration` | C++/Qt6 плагин KDecoration3 для KWin: рамки и кнопки Win11/Win10, переключение по `theme.conf`. |
| `winly-wine` | Wine 10 x64, winetricks, обработчики `.exe`/`.msi`, автоподготовка префикса и установка DXVK 3.2.1 / VKD3D-Proton 3.2. |

## Скриншоты

В [`docs/screenshots/`](docs/screenshots/) лежат 43 скриншота, снятых
headless Chrome с собранного frontend: Win11/Win10 shell, Start, быстрые
настройки, Action Center, календарь, Task View, Snap Layouts, все разделы
Settings, Store, Components, Updates, `.deb`-установщик, мастер установки,
OOBE и терминал. Это рендер реального React-кода с preview-бэкендом; скриншоты
живой QEMU-ВМ появятся после сборки ISO.

## Быстрый старт для разработки

Нужны Node.js 24+ и pnpm 11+:

```bash
pnpm install
pnpm -r typecheck
pnpm -r build
pnpm preview            # http://127.0.0.1:4173/ — shell и Hub в браузере
pnpm screenshots        # перегенерировать docs/screenshots (нужен Chrome)
```

Preview работает без Tauri: `apps/hub/src/preview.ts` эмулирует команды
Rust и события, поэтому интерфейс можно проверять в обычном браузере.
В production-сборке используются только реальные команды Tauri.

## Сборка ISO в GitHub Actions

Workflow [`.github/workflows/build.yml`](.github/workflows/build.yml):

- запускается на `push` в `main`, на теги `v*` и вручную;
- внутри `debian:trixie` собирает shell, Hub, Rust-бинарники, C++ плагин,
  `.deb`-пакеты и ISO через `live-build`;
- запускает QEMU-смоук для Legacy BIOS и UEFI (OVMF) в TCG-режиме;
- не использует `upload-artifact`: на обычном push ISO собирается, проверяется
  и отбрасывается; публикация — только в GitHub Release по тегу `v*`;
- в релиз кладёт `.deb`, сжатый `tar.gz` (tgz) ISO частями `< 2 ГиБ`, `SHA256SUMS`,
  Sigstore-подпись `SHA256SUMS.sigstore.json` и provenance-аттестацию.

Локальная сборка в Debian 13 выполняется скриптом `scripts/ci-build.sh`
(нужны root/Docker или WSL с Debian 13). Результат: `dist/Winly-13.8-amd64.iso`.

### Быстрый workflow только с ISO

[`.github/workflows/iso.yml`](.github/workflows/iso.yml) запускается вручную
(Actions → «Build ISO (fast)» → Run workflow, параметр `tag`, по умолчанию
`v1.0.0`). Он переиспользует кэш тулчейна и cargo target, не гоняет
QEMU-смоук и публикует готовый ISO в **GitHub Release** с тегом `tag`:
`Winly-13.8-amd64.iso.tar.gz.part-XX` (tgz-части < 2 ГиБ), `SHA256SUMS`,
подпись Sigstore, `.deb`-пакеты и каталоги. Никаких artifacts.
Локально тот же режим: `WINLY_ISO_BUILD=$PWD/build/iso bash scripts/ci-iso-only.sh`
внутри Debian 13-контейнера.

### Release и склейка ISO

Релизные ассеты: `Winly-13.8-amd64.iso.tar.gz.part-01…`, `SHA256SUMS`,
`SHA256SUMS.sigstore.json`, `*.deb`, каталоги приложений. Пошаговая склейка
на Linux/Windows — в [`docs/ISO-ASSEMBLY.md`](docs/ISO-ASSEMBLY.md).

## Проверка в локальной ВМ

Установите QEMU (`winget install SoftwareFreedomConservancy.QEMU` или
аналогично) и запустите:

```powershell
mkdir vm\downloads
# положите собранный Winly-13.8-amd64.iso в vm\downloads\winly.iso
powershell -ExecutionPolicy Bypass -File .\vm\start-vm.ps1 -CreateDisk
```

Скрипт создаёт `vm/disks/winly.qcow2` (32 ГиБ) и запускает QEMU. На этом ПК
аппаратная виртуализация в прошивке выключена, поэтому используется TCG
(медленно); при желании можно включить AMD-V в BIOS и флаг `-UseWhpx` после
установки Windows Hypervisor Platform. Установка в ВМ: выберите диск
`/dev/vda`, пройдите шаги, после перезагрузки OOBE создаст локальную учётку.

## Звуки: важное ограничение

В репозитории и публичном ISO — **только оригинальные звуки Winly**: 20
событий, для каждого отдельная аранжировка Win10 и Win11 (40 стерео-WAV,
48 кГц, 16 бит). Они синтезированы кодом в `tools/soundgen.py` в духе
узнаваемых мотивов и тембров Windows 10/11 (тёплое FM-пианино и воздушные
стеклянные колокольчики), но не являются файлами Microsoft.

Реальные WAV из `C:\Windows\Media` — проприетарные файлы Microsoft, поэтому
их нельзя коммитить и распространять в публичном релизе. Для личной сборки
сделан импортёр:

```bash
python tools/import_windows_media.py --source /path/to/Windows/Media
bash scripts/use-windows-sounds-local.sh
# локальная пересборка; overlay лежит в overlays/ и gitignored
```

Он уже прогнан на этом ПК: 40 реальных файлов лежат в
`overlays/windows-real-sounds/` (Win10-звуки; для Win11-слотов можно передать
`--win11-source`). Эти файлы не попадут в git и в публичный ISO.

## Ограничения первой версии

- Это не Windows и не полная совместимость Win32: UWP, Microsoft Store,
  драйверы ядра Windows и античиты не поддерживаются; `.exe` запускаются через
  Wine на свой риск.
- Secure Boot в v1 отключён; загрузчик основан на Debian-подписанном GRUB.
- Установка только на весь выбранный диск (GPT + ESP + ext4 + swapfile), без
  dual-boot, шифрования LUKS и btrfs.
- Публичный ISO собирается с оригинальными звуками Winly (см. выше).
- Требуется отдельная проверка на реальном железе; CI-смоук использует QEMU
  TCG, а не физическую машину.

## Структура репозитория

```text
apps/shell/            Electron + React оболочка
apps/hub/              Tauri 2 + React Hub (frontend + src-tauri)
native/winly-decoration/  C++ плагин KDecoration3
packaging/rootfs/      оверлей корня live-системы
packaging/build-packages.sh  сборка .deb
iso/                   live-build конфигурация и build-iso.sh
scripts/               CI, QEMU smoke, релиз, импорт звуков
catalog/               205 приложений, компоненты, обои, звуки (JSON)
assets/                обои, иконки, логотипы, звуки
tools/                 генераторы, скриншоты, сервер preview
vm/                    PowerShell-скрипт локальной QEMU-ВМ
docs/                  скриншоты, инструкции, release notes
```

## Лицензии

- Код Winly — **GPL-3.0-or-later**, см. [`LICENSE`](LICENSE).
- Оригинальные ассеты Winly (обои, иконки, логотип, звуки) —
  **CC-BY-SA-4.0**, см. [`LICENSES/CC-BY-SA-4.0.txt`](LICENSES/CC-BY-SA-4.0.txt).
- Сторонние приложения из каталога распространяются под своими лицензиями
  Debian; Winly их не переупаковывает и не включает в ISO по умолчанию, а
  устанавливает из репозитория Debian.
