export type Edition = "11" | "10";
export type ColorMode = "light" | "dark";

export interface ShellConfig {
  edition: Edition;
  colorMode: ColorMode;
  accent: string;
  animations: boolean;
  wallpaper: string;
  wallpaperUrl: string;
}

export interface AppEntry {
  id: string;
  name: string;
  genericName?: string;
  icon: string;
  terminal?: boolean;
  categories?: string;
}

export interface WindowInfo {
  id: string;
  pid: number;
  wmClass: string;
  title: string;
  appId: string;
  appName: string;
  icon: string;
  active: boolean;
  minimized: boolean;
  maximized: boolean;
  fullscreen: boolean;
  geometry: { x: number; y: number; width: number; height: number; desktop: number };
}

export interface ShellNotification {
  id: number;
  appName: string;
  summary: string;
  body: string;
  icon?: string;
  timestamp: number;
}

export interface VolumeStatus {
  available: boolean;
  volume: number;
  muted: boolean;
}

export interface NetworkStatus {
  available: boolean;
  connected: boolean;
  connection: string;
  type: string;
  wifiEnabled: boolean;
  device: string;
}

export interface BluetoothStatus {
  available: boolean;
  enabled: boolean;
}

export interface BatteryStatus {
  available: boolean;
  percent: number;
  charging: boolean;
}

export interface DesktopItem {
  name: string;
  path: string;
  isDirectory: boolean;
}

export interface ShellSnapshot {
  config: ShellConfig;
  user: { name: string; home: string };
  hostname: string;
  apps: AppEntry[];
  pinned: string[];
  windows: WindowInfo[];
  activeWindowId: string | null;
  notifications: ShellNotification[];
  system: {
    volume: VolumeStatus;
    network: NetworkStatus;
    bluetooth: BluetoothStatus;
    battery: BatteryStatus;
  };
  desktopItems: DesktopItem[];
  showDesktop: boolean;
}

export type ShellCommand =
  | { type: "openSurface"; name: string }
  | { type: "hideSurface"; name: string }
  | { type: "hidePopups" }
  | { type: "launchApp"; id: string }
  | { type: "launchPath"; path: string }
  | { type: "togglePin"; id: string }
  | { type: "windowAction"; id: string; action: string }
  | { type: "toggleWindow"; id: string }
  | { type: "snapWindow"; mode: string }
  | { type: "run"; text: string }
  | { type: "setVolume"; value: number }
  | { type: "toggleMute" }
  | { type: "setWifi"; enabled: boolean }
  | { type: "setBluetooth"; enabled: boolean }
  | { type: "toggleShowDesktop" }
  | { type: "power"; action: string }
  | { type: "openSettings"; section?: string }
  | { type: "clearNotifications" }
  | { type: "dismissNotification"; id: number }
  | { type: "refreshApps" };

export type CommandResult = { ok: boolean; error?: string };
export type CommandFn = (command: ShellCommand) => Promise<CommandResult>;

export interface SurfaceProps {
  snapshot: ShellSnapshot;
  command: CommandFn;
}
