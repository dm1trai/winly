import { useState, type ReactNode } from "react";
import type { Edition } from "./types";

type GlyphName =
  | "search"
  | "taskview"
  | "widgets"
  | "chat"
  | "wifi"
  | "wifiOff"
  | "volume"
  | "volumeMute"
  | "battery"
  | "bell"
  | "power"
  | "user"
  | "chevronRight"
  | "chevronUp"
  | "chevronDown"
  | "settings"
  | "folder"
  | "monitor"
  | "bluetooth"
  | "moon"
  | "lock"
  | "restart"
  | "shutdown"
  | "signout"
  | "run"
  | "keyboard"
  | "network"
  | "info"
  | "close"
  | "minimize"
  | "maximize"
  | "restore"
  | "apps"
  | "back"
  | "more"
  | "pin"
  | "unpin"
  | "download"
  | "update"
  | "trash"
  | "plus"
  | "terminal"
  | "brightness"
  | "calendar"
  | "check"
  | "airplane"
  | "palette"
  | "globe"
  | "play"
  | "star"
  | "edit"
  | "home"
  | "shield"
  | "warning"
  | "check_circle"
  | "error"
  | "delete"
  | "visibility"
  | "lock_open"
  | "memory"
  | "store"
  | "bolt"
  | "speed";

const PATHS: Record<GlyphName, ReactNode> = {
  search: <><circle cx="10.8" cy="10.8" r="6.6" /><path d="m15.7 15.7 4.3 4.3" /></>,
  taskview: <><rect x="3" y="5" width="11" height="10" rx="1.8" /><path d="M17 6.5v11M20 8.5v9" /></>,
  widgets: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.6" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.6" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.6" /></>,
  chat: <path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-8l-4.5 3v-3H4A1.5 1.5 0 0 1 2.5 15V7A1.5 1.5 0 0 1 4 5.5Z" />,
  wifi: <><path d="M3 9.2a13 13 0 0 1 18 0M6 12.6a8.6 8.6 0 0 1 12 0M9 16a4 4 0 0 1 6 0" /><circle cx="12" cy="19" r=".8" fill="currentColor" stroke="none" /></>,
  wifiOff: <><path d="M3 9.2a13 13 0 0 1 4.4-2.8M10.4 5.5A13 13 0 0 1 21 9.2M6 12.6a8.6 8.6 0 0 1 2.7-1.8M12.8 10.2a8.6 8.6 0 0 1 5.2 2.4M9 16a4 4 0 0 1 6 0M3.5 3.5l17 17" /></>,
  volume: <><path d="M4 9.5h3l4.5-4v13l-4.5-4H4Z" /><path d="M15 9a4.3 4.3 0 0 1 0 6M17.7 6.7a7.4 7.4 0 0 1 0 10.6" /></>,
  volumeMute: <><path d="M4 9.5h3l4.5-4v13l-4.5-4H4Z" /><path d="m15.5 9.2 5 5m0-5-5 5" /></>,
  battery: <><rect x="2.8" y="7" width="17" height="10" rx="2.2" /><path d="M22 10.4v3.2" /><rect x="5.3" y="9.4" width="9.5" height="5.2" rx=".8" fill="currentColor" stroke="none" /></>,
  bell: <><path d="M6.2 10a5.8 5.8 0 0 1 11.6 0c0 5 2.2 5.5 2.2 6.5H4c0-1 2.2-1.5 2.2-6.5Z" /><path d="M9.7 19.2a2.5 2.5 0 0 0 4.6 0" /></>,
  power: <><path d="M12 2.8v9" /><path d="M6.4 6.4a8 8 0 1 0 11.2 0" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.2 20a7.8 7.8 0 0 1 15.6 0" /></>,
  chevronRight: <path d="m9 5.5 6.5 6.5L9 18.5" />,
  chevronUp: <path d="m5.5 15 6.5-6.5 6.5 6.5" />,
  chevronDown: <path d="m5.5 9 6.5 6.5L18.5 9" />,
  settings: <><circle cx="12" cy="12" r="3.1" /><path d="M12 2.8v2.3M12 18.9v2.3M2.8 12h2.3M18.9 12h2.3M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6" /></>,
  folder: <path d="M3 7.2A1.7 1.7 0 0 1 4.7 5.5h4.6l2 2.2h8A1.7 1.7 0 0 1 21 9.4v8.1a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 17.5Z" />,
  monitor: <><rect x="3" y="4.5" width="18" height="12" rx="1.8" /><path d="M8.5 20h7M12 16.5V20" /></>,
  bluetooth: <path d="m8 7 8 10-4 3V4l4 3-8 10" />,
  moon: <path d="M20.3 14.2A8.4 8.4 0 0 1 9.8 3.7a8.6 8.6 0 1 0 10.5 10.5Z" />,
  lock: <><rect x="5" y="10.5" width="14" height="10.5" rx="2" /><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7" /></>,
  restart: <><path d="M20 11a8.2 8.2 0 0 0-14.8-4L3 9.5" /><path d="M3 4.5v5h5M4 13a8.2 8.2 0 0 0 14.8 4l2.2-2.5" /><path d="M21 19.5v-5h-5" /></>,
  shutdown: <><path d="M12 2.8v9" /><path d="M6.4 6.4a8 8 0 1 0 11.2 0" /></>,
  signout: <><path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10" /><path d="M9 12h12m-4-4 4 4-4 4" /></>,
  run: <><rect x="3" y="4.5" width="18" height="15" rx="2" /><path d="m7 9 3 3-3 3M12.5 15H17" /></>,
  keyboard: <><rect x="2.8" y="6" width="18.4" height="12" rx="2" /><path d="M6.5 9.5h.1M10 9.5h.1M13.5 9.5h.1M17 9.5h.1M7 14h10" /></>,
  network: <><rect x="8.5" y="3" width="7" height="6" rx="1.2" /><rect x="2.5" y="15" width="7" height="6" rx="1.2" /><rect x="14.5" y="15" width="7" height="6" rx="1.2" /><path d="M12 9v3M6 15v-3h12v3" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 10.5V17M12 7.3h.01" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  minimize: <path d="M5 12h14" />,
  maximize: <rect x="5" y="5" width="14" height="14" rx="1.5" />,
  restore: <><rect x="4.5" y="7.5" width="12" height="12" rx="1.4" /><path d="M8 7.5V5.8A1.3 1.3 0 0 1 9.3 4.5h9A1.3 1.3 0 0 1 19.5 5.8v9a1.3 1.3 0 0 1-1.3 1.3h-1.7" /></>,
  apps: <><path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z" /></>,
  back: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  more: <><circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" /></>,
  pin: <><path d="m9 4 7 7-3 1-3 5-1.5-1.5 1-5-4.5 1.5Z" /><path d="m11.5 14.5-5 5" /></>,
  unpin: <><path d="m9 4 7 7-3 1-3 5-1.5-1.5 1-5-4.5 1.5Z" /><path d="m11.5 14.5-5 5M3 3l18 18" /></>,
  download: <path d="M12 3.5v11m-4.2-4.2L12 14.5l4.2-4.2M4.5 20h15" />,
  update: <><path d="M20 7v5h-5M4 17v-5h5" /><path d="M6.3 8.3A7.5 7.5 0 0 1 19.8 12M4.2 12a7.5 7.5 0 0 0 13.5 3.7" /></>,
  trash: <><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 13h9.4l.8-13M10 11v5.5M14 11v5.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  terminal: <><rect x="3" y="4.5" width="18" height="15" rx="2" /><path d="m7 9 3 3-3 3M12.5 15H17" /></>,
  brightness: <><circle cx="12" cy="12" r="3.8" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M5.2 18.8l1.6-1.6M17.2 6.8l1.6-1.6" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  airplane: <path d="M21 15.5 13.5 11V6a1.5 1.5 0 0 0-3 0v5L3 15.5V18l7.5-2v3.5L8 21v1l4-1 4 1v-1l-2.5-1.5V16l7.5 2Z" />,
  palette: <><path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1-3.3 1.8 1.8 0 0 1 1-3.3H18a3 3 0 0 0 3-3A8.6 8.6 0 0 0 12 3Z" /><circle cx="7.8" cy="11" r="1" fill="currentColor" stroke="none" /><circle cx="10" cy="7.2" r="1" fill="currentColor" stroke="none" /><circle cx="14.5" cy="7.2" r="1" fill="currentColor" stroke="none" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3.5 12h17M5 7.5h14M5 16.5h14" /></>,
  play: <path d="m8.5 5.5 10 6.5-10 6.5Z" />,
  star: <path d="m12 3.2 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />,
  edit: <><path d="m14.5 5 4.5 4.5M4 20l1-4.5L16 4.5a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L8.5 19Z" /></>,
  home: <><path d="m3 11 9-8 9 8" /><path d="M5.5 9.5V20h13V9.5M9.5 20v-6h5v6" /></>,
  shield: <path d="M12 3 4.8 6v5.4c0 4.4 3 7.6 7.2 9.6 4.2-2 7.2-5.2 7.2-9.6V6Z" />,
  warning: <><path d="M12 3.2 2.8 19.2h18.4Z" /><path d="M12 9v4.6M12 16.6h.01" /></>,
  check_circle: <><circle cx="12" cy="12" r="9" /><path d="m8 12.3 2.7 2.7L16.2 9.5" /></>,
  error: <><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6M15 9l-6 6" /></>,
  delete: <><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 13h9.4l.8-13M10 11v5.5M14 11v5.5" /></>,
  visibility: <><path d="M2.5 12s3.3-6.5 9.5-6.5S21.5 12 21.5 12s-3.3 6.5-9.5 6.5S2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>,
  lock_open: <><rect x="5" y="10.5" width="14" height="10.5" rx="2" /><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.2-1.6" /></>,
  memory: <><rect x="6" y="6" width="12" height="12" rx="1.8" /><rect x="9" y="9" width="6" height="6" rx=".8" /><path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3" /></>,
  store: <><path d="M4.5 8h15l-1.1 11a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8Z" /><path d="M8.5 9.5V7a3.5 3.5 0 0 1 7 0v2.5" /></>,
  bolt: <path d="m13.2 2.8-8 10.4h6l-1 8 8-11h-5.8Z" />,
  speed: <><path d="M4.2 17.5a9 9 0 1 1 15.6 0" /><path d="m12 13.5 4-5" /><circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none" /></>,
};

export function Glyph({
  name,
  size = 18,
  strokeWidth = 1.65,
  className = "",
}: {
  name: GlyphName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      className={`glyph ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export function AppIcon({
  icon,
  edition,
  size = 32,
  className = "",
}: {
  icon: string;
  edition: Edition;
  size?: number;
  className?: string;
}) {
  const [source, setSource] = useState(icon || "generic");
  return (
    <img
      className={`app-icon ${className}`}
      src={`./icons/${source}-${edition}.svg`}
      width={size}
      height={size}
      draggable={false}
      alt=""
      onError={() => {
        if (source !== "generic") setSource("generic");
      }}
    />
  );
}

export type { GlyphName };
