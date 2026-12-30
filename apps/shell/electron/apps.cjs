const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const APPLICATION_DIRS = [
  path.join(os.homedir(), ".local", "share", "applications"),
  "/usr/local/share/applications",
  "/usr/share/applications",
  "/var/lib/flatpak/exports/share/applications",
  path.join(os.homedir(), ".local", "share", "flatpak", "exports", "share", "applications"),
];

const PINNED_FILE = path.join(os.homedir(), ".config", "winly", "pinned.json");

const ICON_RULES = [
  [/winly-settings/i, "settings"],
  [/winly-store/i, "store"],
  [/winly-terminal|terminal/i, "terminal"],
  [/winly-deb-installer/i, "download"],
  [/winly-installer/i, "download"],
  [/winly-oobe/i, "settings"],
  [/winly-askpass/i, "security"],
  [/firefox|chromium|epiphany|falkon|qutebrowser|brave|chrome/i, "browser"],
  [/dolphin|nautilus|thunar|nemo|pcmanfm|files/i, "explorer"],
  [/konsole|alacritty|kitty|tilix|terminator|terminal|xterm/i, "terminal"],
  [/kate|gedit|mousepad|pluma|notepad|writer/i, "notepad"],
  [/gwenview|shotwell|nomacs|ristretto|eog|photos|digikam|imagemagick/i, "photos"],
  [/vlc|mpv|smplayer|totem|parole|kdenlive|openshot|shotcut|obs|video/i, "video"],
  [/rhythmbox|clementine|strawberry|elisa|audacity|ardour|lmms|music/i, "music"],
  [/thunderbird|evolution|geary|claws|mail/i, "mail"],
  [/calc/i, "calculator"],
  [/calendar|planner/i, "calendar"],
  [/camera|darktable|rawtherapee|hugin/i, "camera"],
  [/weather/i, "weather"],
  [/discord|telegram|pidgin|hexchat|weechat|irssi|nheko|dino|gajim|chat/i, "chat"],
  [/libreoffice|calligra|gnumeric|abiword|office|scribus/i, "office"],
  [/gimp|inkscape|krita|krita|paint|screenshot|flameshot|ksnip/i, "paint"],
  [/steam|lutris|game|supertux|wesnoth|0ad/i, "games"],
  [/store|discover|software|synaptic/i, "store"],
  [/code|git|qtcreator|kdevelop|codeblocks|jupyter|arduino|kicad|freecad/i, "code"],
  [/download|transmission|qbittorrent|deluge|ktorrent/i, "download"],
  [/network|remmina|filezilla|wireshark|nmap|blueman|vpn/i, "network"],
  [/security|keepass|keepassxc|firejail|gufw|clam/i, "security"],
  [/cloud|nextcloud|owncloud|syncthing/i, "cloud"],
  [/settings|preferences|tweaks|gparted/i, "settings"],
];

const HUB_MODE_NAMES = {
  settings: "Параметры",
  store: "Магазин приложений",
  terminal: "Терминал",
  "deb-installer": "Установка пакетов Debian",
  installer: "Установка Winly",
  oobe: "Начальная настройка Winly",
  askpass: "Контроль учётных записей",
};

/** Режим Hub из командной строки процесса: /usr/bin/winly-hub --mode store и т.п. */
function hubModeForPid(pid) {
  if (!pid) return null;
  try {
    const raw = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
    const args = raw.split("\0").filter(Boolean);
    if (!args.some((arg) => /winly-hub$/.test(arg))) return null;
    let mode = "settings";
    for (let index = 0; index < args.length; index += 1) {
      if (args[index] === "--mode" && args[index + 1]) mode = args[index + 1];
      else if (args[index].startsWith("--mode=")) mode = args[index].slice("--mode=".length);
    }
    if (!Object.prototype.hasOwnProperty.call(HUB_MODE_NAMES, mode)) mode = "settings";
    return mode;
  } catch {
    return null;
  }
}

function hubWindowApp(pid) {
  const mode = hubModeForPid(pid);
  if (!mode) return null;
  const icon = {
    settings: "settings",
    store: "store",
    terminal: "terminal",
    "deb-installer": "download",
    installer: "download",
    oobe: "settings",
    askpass: "security",
  }[mode] || "generic";
  return {
    id: mode === "askpass" ? "window:winly-askpass" : `winly-${mode}`,
    name: HUB_MODE_NAMES[mode],
    iconName: icon,
  };
}

const CATEGORY_ICONS = [
  ["Development", "code"],
  ["Game", "games"],
  ["Graphics", "paint"],
  ["AudioVideo", "video"],
  ["Audio", "music"],
  ["Network", "browser"],
  ["Office", "office"],
  ["Education", "education"],
  ["Science", "education"],
  ["System", "settings"],
  ["Settings", "settings"],
  ["Utility", "taskmanager"],
];

function parseDesktopFile(file, id) {
  try {
    const text = fs.readFileSync(file, "utf8");
    const inEntry = text.split(/\r?\n/);
    let active = false;
    const fields = {};
    for (const raw of inEntry) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      if (line.startsWith("[")) {
        active = line === "[Desktop Entry]";
        continue;
      }
      if (!active) continue;
      const eq = line.indexOf("=");
      if (eq > 0) fields[line.slice(0, eq)] = line.slice(eq + 1);
    }
    if ((fields.Type || "Application") !== "Application") return null;
    if (fields.Hidden === "true" || fields.NoDisplay === "true") return null;
    if (!fields.Exec || !fields.Name) return null;
    const name = fields["Name[ru]"] || fields.Name;
    return {
      id,
      name,
      genericName: fields["GenericName[ru]"] || fields.GenericName || "",
      exec: fields.Exec,
      icon: fields.Icon || "",
      terminal: fields.Terminal === "true",
      categories: fields.Categories || "",
      startupWmClass: fields.StartupWMClass || "",
      fileName: file,
    };
  } catch {
    return null;
  }
}

function iconForEntry(entry) {
  const haystack = `${entry.id} ${entry.exec} ${entry.icon} ${entry.name}`;
  for (const [pattern, icon] of ICON_RULES) {
    if (pattern.test(haystack)) return icon;
  }
  for (const [category, icon] of CATEGORY_ICONS) {
    if (entry.categories.split(";").includes(category)) return icon;
  }
  return entry.terminal ? "terminal" : "generic";
}

function scanDesktopEntries() {
  const byId = new Map();
  for (const dir of APPLICATION_DIRS) {
    let files;
    try {
      files = fs.readdirSync(dir).filter((name) => name.endsWith(".desktop"));
    } catch {
      continue;
    }
    for (const file of files) {
      const id = file.slice(0, -".desktop".length);
      const entry = parseDesktopFile(path.join(dir, file), id);
      if (!entry) continue;
      // Directories are ordered from user override to system defaults.
      if (!byId.has(id)) {
        entry.iconName = iconForEntry(entry);
        byId.set(id, entry);
      }
    }
  }
  return [...byId.values()];
}

function loadPinned(entries) {
  const ids = new Set(entries.map((entry) => entry.id));
  if (fs.existsSync(PINNED_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(PINNED_FILE, "utf8"));
      if (Array.isArray(data)) {
        const cleaned = data.filter((id) => typeof id === "string" && ids.has(id));
        if (cleaned.length) return cleaned;
      }
    } catch {
      // Fall through to defaults.
    }
  }
  const priorities = [
    /^winly-store$/i,
    /^winly-settings$/i,
    /^org\.kde\.(dolphin|dolphin\.desktop)$/i,
    /^firefox/i,
    /^winly-terminal$/i,
    /^org\.kde\.(kate|konsole)\.desktop$/i,
    /^vlc(\.desktop)?$/i,
    /^libreoffice-writer(\.desktop)?$/i,
    /^gwenview|^org\.kde\.gwenview/i,
    /^org\.kde\.kcalc|^gnome-calculator/i,
    /^winly-deb-installer$/i,
  ];
  const picked = [];
  for (const rx of priorities) {
    const found = entries.find((entry) => rx.test(entry.id) && !picked.includes(entry.id));
    if (found) picked.push(found.id);
  }
  // Guarantee a useful taskbar even on a minimal live rootfs.
  for (const entry of entries) {
    if (picked.length >= 10) break;
    if (!picked.includes(entry.id) && !entry.terminal) picked.push(entry.id);
  }
  return picked.slice(0, 12);
}

function savePinned(ids) {
  fs.mkdirSync(path.dirname(PINNED_FILE), { recursive: true });
  const temp = `${PINNED_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(ids, null, 2) + "\n", "utf8");
  fs.renameSync(temp, PINNED_FILE);
}

function launchDesktopId(id) {
  if (typeof id !== "string" || !/^[A-Za-z0-9_.+-]+$/.test(id)) return false;
  try {
    const child = spawn("gtk-launch", [id], {
      detached: true,
      stdio: "ignore",
      env: { ...process.env, WINLY_LAUNCHED_FROM_SHELL: "1" },
    });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

function launchPath(target) {
  if (typeof target !== "string" || !target) return false;
  try {
    const child = spawn("xdg-open", [target], { detached: true, stdio: "ignore" });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  scanDesktopEntries,
  loadPinned,
  savePinned,
  launchDesktopId,
  launchPath,
  iconForEntry,
  hubModeForPid,
  hubWindowApp,
};
