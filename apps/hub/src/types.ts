export type Edition = "11" | "10";
export type ColorMode = "light" | "dark";
export type HubMode = "settings" | "store" | "deb-installer" | "installer" | "oobe" | "terminal" | "askpass";

export interface ThemeConfig {
  edition: Edition;
  colorMode: ColorMode;
  accent: string;
  animations: boolean;
  wallpaper: string;
}

export interface Bootstrap {
  mode: HubMode;
  section: string;
  version: string;
  user: { name: string; fullName: string; home: string; isAdmin: boolean };
  hostname: string;
  theme: ThemeConfig;
  live: boolean;
  prompt: string;
}

export interface SystemInfo {
  hostname: string;
  username: string;
  os: string;
  kernel: string;
  architecture: string;
  edition: string;
  base: string;
  cpu: string;
  gpu: string;
  memory: { totalKb: number; usedKb: number };
  disks: { mount: string; totalKb: number; usedKb: number }[];
}

export interface ComponentStatus {
  installed: boolean;
  installedPackages: string[];
  missingPackages: string[];
}

export interface StoreState {
  installedApps: string[];
  installedPackages: string[];
  components: Record<string, ComponentStatus>;
}

export interface UpdateItem {
  package: string;
  newVersion: string;
  oldVersion: string;
  description: string;
}

export interface UpdatesState {
  items: UpdateItem[];
  checkedAt: string | null;
  source: string;
}

export interface DebInfo {
  path: string;
  package: string;
  version: string;
  architecture: string;
  maintainer: string;
  depends: string;
  description: string;
  installedSizeKb: number;
  installedVersion: string;
}

export interface WifiNetwork {
  ssid: string;
  signal: number;
  security: string;
  active: boolean;
}

export interface NetworkDevice {
  device: string;
  type: string;
  state: string;
  connection: string;
}

export interface NetworkState {
  available: boolean;
  wifiEnabled: boolean;
  connected: boolean;
  connection: string;
  devices: NetworkDevice[];
  wifiNetworks: WifiNetwork[];
  error: string;
}

export interface AudioSink {
  id: string;
  name: string;
  description: string;
  isDefault: boolean;
}

export interface AudioState {
  available: boolean;
  volume: number;
  muted: boolean;
  sinks: AudioSink[];
}

export interface DisplayModeInfo {
  id: string;
  width: number;
  height: number;
  refresh: number;
  current: boolean;
  preferred: boolean;
}

export interface DisplayOutput {
  name: string;
  connected: boolean;
  primary: boolean;
  currentMode: string;
  currentRefresh: number | null;
  modes: DisplayModeInfo[];
}

export interface DisplayState {
  available: boolean;
  virtualMachine: boolean;
  outputs: DisplayOutput[];
  error: string;
}

export interface PowerState {
  battery: { available: boolean; percent: number; status: string };
  profile: string;
  profiles: string[];
  available: boolean;
}

export interface AccountState {
  username: string;
  fullName: string;
  hostname: string;
  groups: string[];
  isAdmin: boolean;
}

export interface HistoryItem {
  command: string;
  count: number;
  lastUsed: number;
  cwd: string;
}

export interface TerminalHistory {
  items: HistoryItem[];
  total: number;
  unique: number;
}

export interface AppDef {
  id: string;
  package: string;
  name: string;
  category: string;
  icon: string;
  summary: string;
  source: string;
}

export interface AppCatalog {
  schema: number;
  distribution: string;
  categories: Record<string, string>;
  count: number;
  apps: AppDef[];
}

export interface ComponentDef {
  id: string;
  name: string;
  summary: string;
  icon: string;
  packages: string[];
}

export interface WallpaperDef {
  id: string;
  name: string;
  edition: string;
  mode: string;
  file: string;
  default?: boolean;
}

export interface SoundVariant {
  file: string;
  duration: number;
  channels: number;
  sample_rate: number;
}

export interface SoundDef {
  id: string;
  name: string;
  description: string;
  category: string;
  variants: { "10": SoundVariant; "11": SoundVariant };
}

export interface InstallPlan {
  disk: string;
  firmware: string;
  edition: Edition;
  colorMode: ColorMode;
  accent: string;
  locale: string;
  keymap: string;
  timezone: string;
}

export interface DiskInfo {
  path: string;
  name: string;
  sizeBytes: number;
  model: string;
  transport: string;
  live: boolean;
}

export interface InstallSummary {
  efi: boolean;
  firmware: string;
  kernel: string;
  live: boolean;
  memoryKb: number;
}

export interface InstallLogEvent {
  stage: string;
  message: string;
  percent: number;
  level: string;
}
