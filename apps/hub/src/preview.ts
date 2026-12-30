import { APP_BY_ID, APP_CATALOG, COMPONENTS, COMPONENT_BY_ID } from "./data";
import type {
  AccountState,
  AudioState,
  Bootstrap,
  ColorMode,
  ComponentStatus,
  DebInfo,
  DisplayState,
  Edition,
  HistoryItem,
  HubMode,
  NetworkState,
  PowerState,
  StoreState,
  SystemInfo,
  TerminalHistory,
  ThemeConfig,
  UpdateItem,
  UpdatesState,
} from "./types";

const listeners = new EventTarget();
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const params = new URLSearchParams(window.location.search);

function emit<T>(event: string, payload: T): void {
  listeners.dispatchEvent(new CustomEvent<T>(event, { detail: payload }));
}

export function previewListen<T>(event: string, handler: (payload: T) => void): Promise<() => void> {
  const fn = (message: Event) => handler((message as CustomEvent<T>).detail);
  listeners.addEventListener(event, fn);
  return Promise.resolve(() => listeners.removeEventListener(event, fn));
}

function defaultTheme(edition: Edition, colorMode: ColorMode, accent?: string): ThemeConfig {
  return {
    edition,
    colorMode,
    accent: accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent.toLowerCase() : edition === "11" ? (colorMode === "dark" ? "#4cc2ff" : "#0067c0") : colorMode === "dark" ? "#4cc2ff" : "#0078d7",
    animations: true,
    wallpaper: params.get("wallpaper") || "",
  };
}

const initialEdition: Edition = params.get("edition") === "10" ? "10" : "11";
const initialColor: ColorMode = params.get("color") === "light" ? "light" : "dark";
let previewTheme: ThemeConfig = defaultTheme(initialEdition, initialColor, params.get("accent") || undefined);
const modeParam = params.get("mode") || "settings";
const allowedModes: HubMode[] = ["settings", "store", "deb-installer", "installer", "oobe", "terminal", "askpass"];
const previewMode: HubMode = allowedModes.includes(modeParam as HubMode) ? (modeParam as HubMode) : "settings";
const defaultSection = previewMode === "store" ? "store" : previewMode === "settings" ? "appearance" : "";
const previewSection = params.get("section") || defaultSection;

let account: AccountState = {
  username: "dmitry",
  fullName: "Дмитрий",
  hostname: "winly-pc",
  groups: ["sudo", "audio", "video", "netdev", "plugdev"],
  isAdmin: true,
};

let installedApps = new Set<string>(["firefox-esr", "vlc", "kate", "thunderbird"]);
let installedPackages = new Set<string>([
  ...installedApps,
  "wine",
  "wine64",
  "winetricks",
  "winly-wine",
  "winly-shell",
  "winly-hub",
  "winly-themes",
  "winly-decoration",
  "xdg-utils",
]);

let wifiEnabled = true;
let connectedSsid = "Winly-Lab";
let lastSsid = "Winly-Lab";
let wifiNetworks = [
  { ssid: "Winly-Lab", signal: 88, security: "WPA2", active: true },
  { ssid: "Home_5G", signal: 74, security: "WPA2", active: false },
  { ssid: "Guest", signal: 51, security: "", active: false },
  { ssid: "Neighbor-2.4", signal: 34, security: "WPA2", active: false },
];

let audio: AudioState = {
  available: true,
  volume: 62,
  muted: false,
  sinks: [
    { id: "48", name: "alsa_output.pci-0000_01_00.1.analog-stereo", description: "Встроенное аудио · аналоговый стереовыход", isDefault: true },
    { id: "52", name: "alsa_output.pci-0000_01_00.1.hdmi-stereo", description: "NVIDIA HDMI · стерео", isDefault: false },
  ],
};

let display: DisplayState = {
  available: true,
  virtualMachine: true,
  outputs: [
    {
      name: "HDMI-1",
      connected: true,
      primary: true,
      currentMode: "1920x1080",
      currentRefresh: 60,
      modes: [
        { id: "1920x1080", width: 1920, height: 1080, refresh: 60, current: true, preferred: true },
        { id: "1920x1080", width: 1920, height: 1080, refresh: 59.94, current: false, preferred: false },
        { id: "1680x1050", width: 1680, height: 1050, refresh: 60, current: false, preferred: false },
        { id: "1600x900", width: 1600, height: 900, refresh: 60, current: false, preferred: false },
        { id: "1280x720", width: 1280, height: 720, refresh: 60, current: false, preferred: false },
      ],
    },
  ],
  error: "",
};

let power: PowerState = {
  battery: { available: true, percent: 86, status: "Discharging" },
  profile: "balanced",
  profiles: ["performance", "balanced", "power-saver"],
  available: true,
};

let updates: UpdatesState = {
  checkedAt: new Date(Date.now() - 14 * 60 * 1000).toISOString(),
  source: "Debian 13 trixie · security + updates",
  items: [
    { package: "firefox-esr", newVersion: "140.6.0esr-1~deb13u1", oldVersion: "140.5.0esr-1~deb13u1", description: "Mozilla Firefox ESR" },
    { package: "libwebkit2gtk-4.1-0", newVersion: "2.52.7-1~deb13u1", oldVersion: "2.52.6-1~deb13u1", description: "Web content engine library for GTK" },
    { package: "linux-image-amd64", newVersion: "6.12.117-1", oldVersion: "6.12.110-1", description: "Linux kernel for 64-bit PCs (meta-package)" },
    { package: "vlc", newVersion: "3.0.21-0+deb13u2", oldVersion: "3.0.21-0+deb13u1", description: "Multimedia player and streamer" },
  ],
};

let previewHistory: HistoryItem[] = [
  { command: "sudo apt update", count: 24, lastUsed: Date.now() - 4 * 60000, cwd: "/home/dmitry" },
  { command: "git status", count: 19, lastUsed: Date.now() - 22 * 60000, cwd: "/home/dmitry/Projects/winly" },
  { command: "pnpm dev", count: 15, lastUsed: Date.now() - 42 * 60000, cwd: "/home/dmitry/Projects/winly/apps/hub" },
  { command: "ls -la", count: 14, lastUsed: Date.now() - 9 * 60000, cwd: "/home/dmitry" },
  { command: "df -h", count: 11, lastUsed: Date.now() - 93 * 60000, cwd: "/home/dmitry" },
  { command: "cargo tauri dev", count: 10, lastUsed: Date.now() - 2 * 3600000, cwd: "/home/dmitry/Projects/winly" },
  { command: "cd ~/Projects/winly && git pull", count: 8, lastUsed: Date.now() - 3 * 3600000, cwd: "/home/dmitry" },
  { command: "sudo apt full-upgrade", count: 7, lastUsed: Date.now() - 5 * 3600000, cwd: "/home/dmitry" },
  { command: "journalctl -b -u sddm --no-pager", count: 6, lastUsed: Date.now() - 38 * 60000, cwd: "/home/dmitry" },
  { command: "sudo apt install ./winly-demo_1.2.0_amd64.deb", count: 5, lastUsed: Date.now() - 78 * 60000, cwd: "/home/dmitry/Downloads" },
  { command: "systemctl status winly-shell", count: 4, lastUsed: Date.now() - 31 * 60000, cwd: "/home/dmitry" },
  { command: "winecfg", count: 3, lastUsed: Date.now() - 6 * 3600000, cwd: "/home/dmitry" },
  { command: "wpctl status", count: 3, lastUsed: Date.now() - 2 * 3600000, cwd: "/home/dmitry" },
];

function componentStatus(): Record<string, ComponentStatus> {
  const result: Record<string, ComponentStatus> = {};
  for (const component of COMPONENTS) {
    const installed = component.packages.filter((pkg) => installedPackages.has(pkg));
    const missing = component.packages.filter((pkg) => !installedPackages.has(pkg));
    result[component.id] = { installed: missing.length === 0, installedPackages: installed, missingPackages: missing };
  }
  return result;
}

function storeState(): StoreState {
  return {
    installedApps: [...installedApps].sort(),
    installedPackages: [...installedPackages].sort(),
    components: componentStatus(),
  };
}

function networkState(): NetworkState {
  const devices = wifiEnabled
    ? [
        { device: "wlan0", type: "wifi", state: connectedSsid ? "connected" : "disconnected", connection: connectedSsid },
        { device: "eth0", type: "ethernet", state: "unavailable", connection: "" },
      ]
    : [
        { device: "wlan0", type: "wifi", state: "unavailable", connection: "" },
        { device: "eth0", type: "ethernet", state: "connected", connection: "Ethernet" },
      ];
  const connected = wifiEnabled ? Boolean(connectedSsid) : true;
  return {
    available: true,
    wifiEnabled,
    connected,
    connection: wifiEnabled ? connectedSsid : "Ethernet",
    devices,
    wifiNetworks: wifiNetworks.map((net) => ({ ...net, active: wifiEnabled && net.ssid === connectedSsid })),
    error: "",
  };
}

function installLog(lines: string[]): string {
  for (const line of lines) emit("helper-log", line);
  return lines.join("\n");
}

function debInfo(path: string): DebInfo {
  const name = path.split(/[\\/]/).pop() || "package.deb";
  const base = name.replace(/\.deb$/i, "");
  const parts = base.split("_");
  const pkg = parts[0] || "winly-demo";
  return {
    path,
    package: pkg,
    version: parts[1] || "1.2.0",
    architecture: parts[2] || "amd64",
    maintainer: "Winly Packaging Team <packages@winly.local>",
    depends: "libc6 (>= 2.38), libgtk-3-0t64",
    description: "Демонстрационный пакет для проверки графического установщика Winly. Устанавливает приложение, меню и ресурсы.",
    installedSizeKb: 8420,
    installedVersion: "",
  };
}

function base64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function emitTerminal(id: string, text: string): void {
  emit("terminal-output", { id, data_b64: base64Utf8(text) });
}

const PROMPT = "\x1b[38;2;88;200;255mdmitry@winly-pc\x1b[0m:\x1b[38;2;94;153;255m~\x1b[0m$ ";
let previewSessionCounter = 1;
const previewSessions = new Map<string, { line: string }>();

function bannerOutput(): string {
  return [
    "\x1b[2J\x1b[H",
    "\x1b[38;2;49;173;255m  ╭──────────────────────────────────────────────────────────────╮\x1b[0m\r\n",
    "\x1b[38;2;49;173;255m  │\x1b[0m  \x1b[1;38;2;124;214;255mWinly Terminal\x1b[0m  \x1b[38;2;138;153;178m· Debian 13.8 trixie · bash 5.2\x1b[0m        \x1b[38;2;49;173;255m│\x1b[0m\r\n",
    "\x1b[38;2;49;173;255m  ╰──────────────────────────────────────────────────────────────╯\x1b[0m\r\n",
    "\x1b[38;2;115;130;155m  Частые команды запоминаются автоматически и видны справа →\x1b[0m\r\n\r\n",
    PROMPT + "fastfetch\r\n",
    "\x1b[38;2;88;200;255m       ◆◆◆\x1b[0m        \x1b[1;38;2;220;232;250mdmitry@winly-pc\x1b[0m\r\n",
    "\x1b[38;2;88;200;255m     ◆◆◆◆◆◆\x1b[0m      \x1b[38;2;138;153;178m───────────────────────────────\x1b[0m\r\n",
    "\x1b[38;2;88;200;255m   ◆◆◆◆◆◆◆◆\x1b[0m     \x1b[38;2;88;200;255mОС:\x1b[0m      Winly 1.0.0 (Debian 13.8)\r\n",
    "\x1b[38;2;88;200;255m  ◆◆◆◆◆◆◆◆◆◆\x1b[0m    \x1b[38;2;88;200;255mЯдро:\x1b[0m    Linux 6.12.57-amd64\r\n",
    "\x1b[38;2;88;200;255m   ◆◆◆◆◆◆◆◆\x1b[0m     \x1b[38;2;88;200;255mШелл:\x1b[0m   Winly Shell · Win11 dark\r\n",
    "\x1b[38;2;88;200;255m     ◆◆◆◆◆◆\x1b[0m      \x1b[38;2;88;200;255mЦП:\x1b[0m     AMD FX-6100 · 6 потоков\r\n",
    "\x1b[38;2;88;200;255m       ◆◆◆\x1b[0m        \x1b[38;2;88;200;255mGPU:\x1b[0m    NVIDIA GeForce GTX 1650\r\n",
    "\x1b[38;2;88;200;255m                    \x1b[38;2;88;200;255mПамять:\x1b[0m  16 GiB · 5.8 GiB занято\r\n\r\n",
    PROMPT + "git status\r\n",
    "\x1b[38;2;118;212;162mНа ветке main\x1b[0m\r\n",
    "\x1b[38;2;138;153;178mВаша ветка обновлена в соответствии с «origin/main».\x1b[0m\r\n",
    "\x1b[38;2;138;153;178mнечего коммитить, чистое рабочее дерево\x1b[0m\r\n\r\n",
    PROMPT,
  ].join("");
}

export async function previewCall<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const result = await previewCommand(command, args);
  return result as T;
}

async function previewCommand(command: string, args: Record<string, unknown>): Promise<unknown> {
  switch (command) {
    case "set_window_title":
    case "askpass_submit":
    case "askpass_cancel":
      return undefined;
    case "get_askpass_prompt":
      return "Введите пароль для выполнения операции";
    case "bootstrap":
      return {
        mode: previewMode,
        section: previewSection,
        version: "1.0.0",
        user: { name: account.username, fullName: account.fullName, home: "/home/dmitry", isAdmin: true },
        hostname: account.hostname,
        theme: previewTheme,
        live: false,
        prompt: "Введите пароль для выполнения операции",
      } satisfies Bootstrap;
    case "set_theme": {
      const incoming = (args.theme || {}) as Partial<ThemeConfig>;
      previewTheme = {
        edition: incoming.edition === "10" ? "10" : "11",
        colorMode: incoming.colorMode === "light" ? "light" : "dark",
        accent: incoming.accent && /^#[0-9a-f]{6}$/i.test(incoming.accent) ? incoming.accent.toLowerCase() : previewTheme.accent,
        animations: incoming.animations !== false,
        wallpaper: typeof incoming.wallpaper === "string" && /^[a-z0-9-]*$/.test(incoming.wallpaper) ? incoming.wallpaper : "",
      };
      return previewTheme;
    }
    case "get_system_info":
      return {
        hostname: account.hostname,
        username: account.username,
        os: "Winly 1.0.0",
        kernel: "6.12.57-amd64",
        architecture: "x86_64",
        edition: previewTheme.edition === "11" ? "Winly 11" : "Winly 10",
        base: "Debian 13.8 trixie",
        cpu: "AMD FX(tm)-6100 Six-Core Processor",
        gpu: "NVIDIA GeForce GTX 1650",
        memory: { totalKb: 16406016, usedKb: 6124000 },
        disks: [
          { mount: "/", totalKb: 109000000, usedKb: 38100000 },
          { mount: "/home", totalKb: 458000000, usedKb: 149000000 },
        ],
      } satisfies SystemInfo;
    case "get_store_state":
      return storeState();
    case "install_app": {
      const id = String(args.id || "");
      const app = APP_BY_ID.get(id);
      if (!app) throw new Error("Приложение отсутствует в каталоге");
      const lines = [
        `Чтение списков пакетов… Готово (${APP_CATALOG.count} приложений в каталоге)`,
        `Будут установлены пакеты: ${app.package}`,
        "Разрешение зависимостей… Готово",
        `Распаковка ${app.package}…`,
        `Настройка ${app.package}…`,
        `Установлено: ${app.name}. Ярлык добавлен в меню «Пуск».`,
      ];
      emit("helper-log", lines[0]);
      await sleep(180);
      for (const line of lines.slice(1, -1)) {
        emit("helper-log", line);
        await sleep(150);
      }
      installedApps.add(app.id);
      installedPackages.add(app.package);
      emit("helper-log", lines[lines.length - 1]);
      return lines.join("\n");
    }
    case "remove_app": {
      const id = String(args.id || "");
      const app = APP_BY_ID.get(id);
      if (!app) throw new Error("Приложение отсутствует в каталоге");
      const lines = [
        `Будут удалены пакеты: ${app.package}`,
        `Удаление ${app.package}…`,
        `Пакет ${app.package} удалён.`,
      ];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(140);
      }
      installedApps.delete(app.id);
      installedPackages.delete(app.package);
      return lines.join("\n");
    }
    case "install_component": {
      const id = String(args.id || "");
      const component = COMPONENT_BY_ID.get(id);
      if (!component) throw new Error("Компонент не найден");
      const lines = [
        `Компонент «${component.name}»`,
        `Будут установлены пакеты: ${component.packages.join(", ")}`,
        "Разрешение зависимостей… Готово",
        `Установка ${component.packages.length} пакетов…`,
        `Компонент «${component.name}» готов к работе.`,
      ];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(160);
      }
      for (const pkg of component.packages) {
        installedPackages.add(pkg);
        if (APP_BY_ID.has(pkg)) installedApps.add(pkg);
      }
      return lines.join("\n");
    }
    case "remove_component": {
      const id = String(args.id || "");
      const component = COMPONENT_BY_ID.get(id);
      if (!component) throw new Error("Компонент не найден");
      const lines = [
        `Удаление компонента «${component.name}»`,
        `Будут удалены пакеты: ${component.packages.join(", ")}`,
        "Удаление завершено.",
      ];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(150);
      }
      for (const pkg of component.packages) {
        installedPackages.delete(pkg);
        installedApps.delete(pkg);
      }
      return lines.join("\n");
    }
    case "get_updates":
      return updates satisfies UpdatesState;
    case "refresh_updates": {
      const lines = ["Получение списков пакетов с deb.debian.org…", "Чтение информации о пакетах… Готово", `Доступно обновлений: ${updates.items.length}`];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(160);
      }
      updates = { ...updates, checkedAt: new Date().toISOString() };
      return lines.join("\n");
    }
    case "install_updates": {
      const lines = ["Обновление пакетов Debian 13…", ...updates.items.map((item) => `Распаковка ${item.package} ${item.newVersion}…`), "Настройка пакетов… Готово", "Система обновлена. Перезагрузка не требуется."];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(110);
      }
      updates = { ...updates, items: [], checkedAt: new Date().toISOString() };
      return lines.join("\n");
    }
    case "inspect_deb":
      return debInfo(String(args.path || "winly-demo_1.2.0_amd64.deb"));
    case "pick_deb_file":
      return "winly-demo_1.2.0_amd64.deb";
    case "install_deb": {
      const path = String(args.path || "winly-demo_1.2.0_amd64.deb");
      const info = debInfo(path);
      const lines = [
        `Чтение пакета ${info.package}_${info.version}_${info.architecture}.deb…`,
        "Разрешение зависимостей… Готово",
        `Распаковка ${info.package} (${info.version})…`,
        `Настройка ${info.package}…`,
        `Пакет ${info.package} успешно установлен.`,
      ];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(150);
      }
      return lines.join("\n");
    }
    case "finish_oobe":
      return true;
    case "oobe_apply_account": {
      const fullName = String(args.fullName || "").trim();
      const username = String(args.username || "").trim().toLowerCase();
      const hostname = String(args.hostname || "").trim().toLowerCase();
      const password = String(args.password || "");
      if (fullName.length < 2) throw new Error("Имя должно содержать минимум 2 символа");
      if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(username) || username === "root") throw new Error("Некорректное имя пользователя");
      if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(hostname)) throw new Error("Некорректное имя компьютера");
      if (password.length < 8) throw new Error("Пароль должен быть не короче 8 символов");
      account = { ...account, fullName, hostname, username };
      return account;
    }
    case "get_install_summary":
      return {
        efi: false,
        firmware: "Legacy BIOS",
        kernel: "6.12.57-amd64",
        live: true,
        memoryKb: 16777216,
      };
    case "list_disks":
      return [
        { path: "/dev/vda", name: "vda", sizeBytes: 68719476736, model: "QEMU HARDDISK", transport: "virtio", live: false },
        { path: "/dev/sda", name: "sda", sizeBytes: 34359738368, model: "Virtual Disk", transport: "sata", live: false },
      ];
    case "start_install": {
      const plan = (args.plan || {}) as { disk?: string; edition?: string; colorMode?: string };
      const stages = [
        ["validate", "Проверка плана установки и целевого диска…", 8],
        ["partition", `Разметка ${plan.disk || "/dev/vda"}: GPT, ESP 512 MiB, ext4…`, 22],
        ["format", "Форматирование FAT32 и ext4, создание swapfile 4 GiB…", 38],
        ["copy", "Копирование системы Winly на целевой диск…", 64],
        ["boot", "Установка загрузчика GRUB и настройка загрузки…", 82],
        ["finalize", "Подготовка мастера первого запуска и завершение…", 96],
      ] as const;
      for (const [stage, message, percent] of stages) {
        emit("install-log", { stage, message, percent, level: "info" });
        await sleep(260);
      }
      emit("install-log", { stage: "done", message: "Установка завершена. Можно перезагрузиться.", percent: 100, level: "success" });
      return "Установка Winly завершена.";
    }
    case "get_network_state":
      return networkState();
    case "set_wifi_radio": {
      wifiEnabled = Boolean(args.enabled);
      if (!wifiEnabled) {
        if (connectedSsid) lastSsid = connectedSsid;
        connectedSsid = "";
      } else if (lastSsid) {
        connectedSsid = lastSsid;
      }
      return networkState();
    }
    case "scan_wifi": {
      emit("helper-log", "Сканирование Wi‑Fi сетей…");
      await sleep(300);
      if (!wifiNetworks.some((net) => net.ssid === "Cafe_Free")) {
        wifiNetworks = [...wifiNetworks, { ssid: "Cafe_Free", signal: 43, security: "", active: false }];
      }
      return networkState();
    }
    case "connect_wifi": {
      const ssid = String(args.ssid || "");
      if (!wifiEnabled) throw new Error("Сначала включите Wi‑Fi");
      if (!ssid) throw new Error("Не выбрана сеть");
      const lines = [`Подключение к сети «${ssid}»…`, "Запрос IP-адреса по DHCP…", `Подключено к «${ssid}».`];
      for (const line of lines) {
        emit("helper-log", line);
        await sleep(150);
      }
      connectedSsid = ssid;
      lastSsid = ssid;
      if (!wifiNetworks.some((net) => net.ssid === ssid)) {
        wifiNetworks = [...wifiNetworks, { ssid, signal: 60, security: "", active: true }];
      }
      return networkState();
    }
    case "get_audio_state":
      return audio;
    case "set_volume":
      audio = { ...audio, volume: Math.max(0, Math.min(100, Number(args.value) || 0)) };
      return audio;
    case "toggle_mute":
      audio = { ...audio, muted: !audio.muted };
      return audio;
    case "set_default_sink": {
      const id = String(args.id || "");
      audio = { ...audio, sinks: audio.sinks.map((sink) => ({ ...sink, isDefault: sink.id === id })) };
      return audio;
    }
    case "get_display_state":
      return display;
    case "apply_best_display_mode":
      return display;
    case "set_display_mode": {
      const output = String(args.output || "");
      const mode = String(args.mode || "");
      const rate = args.rate == null ? null : Number(args.rate);
      display = {
        ...display,
        outputs: display.outputs.map((item) =>
          item.name === output
            ? {
                ...item,
                currentMode: mode,
                currentRefresh: rate,
                modes: item.modes.map((m) => ({ ...m, current: m.id === mode && (rate == null || Math.abs(m.refresh - rate) < 0.05) })),
              }
            : item,
        ),
      };
      return display;
    }
    case "get_power_state":
      return power;
    case "set_power_profile": {
      const profile = String(args.profile || "balanced");
      if (!power.profiles.includes(profile)) throw new Error("Профиль питания недоступен");
      power = { ...power, profile };
      return power;
    }
    case "power_action": {
      const action = String(args.action || "");
      const labels: Record<string, string> = { lock: "Блокировка экрана", logout: "Выход из сеанса", reboot: "Перезагрузка", shutdown: "Завершение работы", suspend: "Спящий режим" };
      return `${labels[action] || "Действие"}: запрошено в Winly`;
    }
    case "get_account_state":
      return account;
    case "update_account": {
      const fullName = String(args.fullName || "").trim();
      const hostname = String(args.hostname || "").trim().toLowerCase();
      const password = String(args.password || "");
      if (fullName.length < 2) throw new Error("Имя должно содержать минимум 2 символа");
      if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(hostname)) throw new Error("Некорректное имя компьютера");
      if (password && password.length < 8) throw new Error("Пароль должен быть не короче 8 символов");
      account = { ...account, fullName, hostname };
      return account;
    }
    case "terminal_create": {
      const id = `preview-${previewSessionCounter++}`;
      previewSessions.set(id, { line: "" });
      setTimeout(() => emitTerminal(id, bannerOutput()), 160);
      return { id };
    }
    case "terminal_write": {
      const id = String(args.id || "");
      const data = String(args.data || "");
      const session = previewSessions.get(id);
      if (!session) return false;
      for (const ch of data) {
        if (ch === "\r" || ch === "\n") {
          const cmd = session.line.trim();
          session.line = "";
          let out = "\r\n";
          if (cmd === "clear") out = "\x1b[2J\x1b[H";
          else if (cmd === "help") out += "\x1b[38;2;138;153;178mДоступные команды: help, winly-fetch, ls, uname -a, echo, apt, clear\x1b[0m\r\n";
          else if (cmd === "winly-fetch" || cmd === "fastfetch") out += "\x1b[38;2;88;200;255mWinly 1.0.0\x1b[0m · Debian 13.8 trixie · ядро 6.12.57-amd64 · Shell: Winly Shell\r\n";
          else if (cmd === "ls" || cmd === "ls -la") out += "\x1b[38;2;95;153;255mDesktop\x1b[0m  \x1b[38;2;95;153;255mDocuments\x1b[0m  \x1b[38;2;95;153;255mDownloads\x1b[0m  \x1b[38;2;95;153;255mProjects\x1b[0m  \x1b[38;2;138;153;178mREADME.md\x1b[0m\r\n";
          else if (cmd === "uname -a") out += "Linux winly-pc 6.12.57-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.12.117-1 x86_64 GNU/Linux\r\n";
          else if (cmd.startsWith("echo ")) out += cmd.slice(5) + "\r\n";
          else if (cmd.startsWith("sudo apt update")) out += "Чтение списков пакетов… Готово\r\nПостроение дерева зависимостей… Готово\r\nВсе пакеты обновлены.\r\n";
          else if (cmd) out += `bash: ${cmd}: команда не найдена\r\n`;
          emitTerminal(id, out + PROMPT);
        } else if (ch === "\x7f") {
          if (session.line.length > 0) {
            session.line = session.line.slice(0, -1);
            emitTerminal(id, "\b \b");
          }
        } else if (ch === "\x15") {
          const len = session.line.length;
          session.line = "";
          if (len) emitTerminal(id, "\b \b".repeat(len));
        } else if (ch >= " ") {
          session.line += ch;
          emitTerminal(id, ch);
        }
      }
      return true;
    }
    case "terminal_resize":
      return true;
    case "terminal_close": {
      previewSessions.delete(String(args.id || ""));
      return true;
    }
    case "terminal_history": {
      const sorted = [...previewHistory].sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed);
      return {
        items: sorted,
        total: sorted.reduce((sum, item) => sum + item.count, 0),
        unique: sorted.length,
      } satisfies TerminalHistory;
    }
    case "terminal_history_clear":
      previewHistory = [];
      return true;
    default:
      throw new Error(`Preview backend: неизвестная команда ${command}`);
  }
}
