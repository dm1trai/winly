import type { AppEntry, ShellNotification, ShellSnapshot, WindowInfo } from "./types";

const APPS: AppEntry[] = [
  { id: "winly-store", name: "Winly Store", genericName: "Магазин приложений", icon: "store" },
  { id: "winly-settings", name: "Параметры", genericName: "Настройки системы", icon: "settings" },
  { id: "org.kde.dolphin", name: "Файлы", genericName: "Проводник", icon: "explorer" },
  { id: "firefox-esr", name: "Firefox ESR", genericName: "Веб-браузер", icon: "browser" },
  { id: "winly-terminal", name: "Winly Terminal", genericName: "Терминал", icon: "terminal" },
  { id: "org.kde.kate", name: "Kate", genericName: "Текстовый редактор", icon: "notepad" },
  { id: "vlc", name: "VLC", genericName: "Медиаплеер", icon: "video" },
  { id: "libreoffice-writer", name: "LibreOffice Writer", genericName: "Документы", icon: "office" },
  { id: "gwenview", name: "Gwenview", genericName: "Фотографии", icon: "photos" },
  { id: "org.kde.kcalc", name: "Калькулятор", genericName: "Вычисления", icon: "calculator" },
  { id: "winly-deb-installer", name: "Установщик .deb", genericName: "Пакеты Debian", icon: "files" },
  { id: "gimp", name: "GIMP", genericName: "Графический редактор", icon: "paint" },
  { id: "kdenlive", name: "Kdenlive", genericName: "Видеоредактор", icon: "video" },
  { id: "thunderbird", name: "Thunderbird", genericName: "Почта", icon: "mail" },
  { id: "rhythmbox", name: "Rhythmbox", genericName: "Музыка", icon: "music" },
  { id: "winly-installer", name: "Установка Winly", genericName: "Установщик", icon: "settings" },
];

export function makePreviewSnapshot(
  edition: "11" | "10",
  colorMode: "light" | "dark",
  wallpaper?: string | null,
): ShellSnapshot {
  const wallpaperId = wallpaper && /^[a-z0-9-]+$/.test(wallpaper) ? wallpaper : "";
  const windows: WindowInfo[] = [
    {
      id: "0x00000101",
      pid: 2401,
      wmClass: "org.kde.dolphin.dolphin",
      title: "Домашняя — Файлы",
      appId: "org.kde.dolphin",
      appName: "Файлы",
      icon: "explorer",
      active: true,
      minimized: false,
      maximized: false,
      fullscreen: false,
      geometry: { x: 160, y: 96, width: 1040, height: 620, desktop: 0 },
    },
    {
      id: "0x00000102",
      pid: 2402,
      wmClass: "winly-terminal.winly-terminal",
      title: "Winly Terminal",
      appId: "winly-terminal",
      appName: "Winly Terminal",
      icon: "terminal",
      active: false,
      minimized: false,
      maximized: false,
      fullscreen: false,
      geometry: { x: 280, y: 160, width: 900, height: 560, desktop: 0 },
    },
    {
      id: "0x00000103",
      pid: 2403,
      wmClass: "firefox-esr.firefox-esr",
      title: "Winly — Debian 13",
      appId: "firefox-esr",
      appName: "Firefox ESR",
      icon: "browser",
      active: false,
      minimized: false,
      maximized: false,
      fullscreen: false,
      geometry: { x: 80, y: 70, width: 1120, height: 680, desktop: 0 },
    },
  ];
  const notifications: ShellNotification[] = [
    {
      id: 1,
      appName: "Winly Store",
      summary: "Установка завершена",
      body: "GIMP готов к работе в меню «Пуск».",
      timestamp: Date.now() - 4 * 60 * 1000,
    },
    {
      id: 2,
      appName: "Winly Terminal",
      summary: "Частая команда",
      body: "sudo apt update встречалась 12 раз — она уже наверху палитры.",
      timestamp: Date.now() - 17 * 60 * 1000,
    },
  ];
  const wallpaperUrl = wallpaperId
    ? `./wallpapers/${wallpaperId}.svg`
    : `./wallpapers/win${edition}-${colorMode}.svg`;
  return {
    config: {
      edition,
      colorMode,
      accent: edition === "11" ? (colorMode === "dark" ? "#4cc2ff" : "#0067c0") : colorMode === "dark" ? "#4cc2ff" : "#0078d7",
      animations: true,
      wallpaper: wallpaperId,
      wallpaperUrl,
    },
    user: { name: "dmitry", home: "/home/dmitry" },
    hostname: "winly-pc",
    apps: APPS,
    pinned: [
      "winly-store",
      "winly-settings",
      "org.kde.dolphin",
      "firefox-esr",
      "winly-terminal",
      "org.kde.kate",
      "vlc",
    ],
    windows,
    activeWindowId: "0x00000101",
    notifications,
    system: {
      volume: { available: true, volume: 68, muted: false },
      network: { available: true, connected: true, connection: "Winly-Lab", type: "wifi", wifiEnabled: true, device: "wlan0" },
      bluetooth: { available: true, enabled: true },
      battery: { available: true, percent: 86, charging: false },
    },
    desktopItems: [],
    showDesktop: false,
  };
}
