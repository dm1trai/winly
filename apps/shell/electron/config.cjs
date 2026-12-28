const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const USER_CONFIG = path.join(os.homedir(), ".config", "winly", "theme.conf");
const SYSTEM_CONFIG = "/etc/winly/theme.conf";

const DEFAULTS = {
  edition: "11",
  color_mode: "light",
  accent: "#0067c0",
  animations: true,
  wallpaper: "",
};

function parseIni(file) {
  const result = {};
  if (!fs.existsSync(file)) return result;
  try {
    const text = fs.readFileSync(file, "utf8");
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("[")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim();
      result[key] = value;
    }
  } catch {
    // Keep defaults when a config file is unreadable during an atomic rename.
  }
  return result;
}

function normalize(raw) {
  const merged = { ...DEFAULTS, ...raw };
  const edition = String(merged.edition) === "10" ? "10" : "11";
  const colorMode = String(merged.color_mode) === "dark" ? "dark" : "light";
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(merged.accent))
    ? String(merged.accent).toLowerCase()
    : edition === "11"
      ? colorMode === "dark"
        ? "#4cc2ff"
        : "#0067c0"
      : colorMode === "dark"
        ? "#4cc2ff"
        : "#0078d7";
  const wallpaperRaw = String(merged.wallpaper || "").trim();
  const wallpaper = /^[a-z0-9-]+$/.test(wallpaperRaw) ? wallpaperRaw : "";
  const animations = !["false", "0", "off", "no"].includes(String(merged.animations).toLowerCase());
  return { edition, colorMode, accent, animations, wallpaper };
}

function readConfig() {
  return normalize({ ...parseIni(SYSTEM_CONFIG), ...parseIni(USER_CONFIG) });
}

function watchConfig(onChange) {
  let last = JSON.stringify(readConfig());
  const reload = () => {
    const next = readConfig();
    const encoded = JSON.stringify(next);
    if (encoded !== last) {
      last = encoded;
      onChange(next);
    }
  };
  fs.watchFile(USER_CONFIG, { interval: 400 }, reload);
  fs.watchFile(SYSTEM_CONFIG, { interval: 800 }, reload);
  return () => {
    fs.unwatchFile(USER_CONFIG, reload);
    fs.unwatchFile(SYSTEM_CONFIG, reload);
  };
}

function wallpaperUrl(config) {
  if (config.wallpaper) return `./wallpapers/${config.wallpaper}.svg`;
  return `./wallpapers/win${config.edition}-${config.colorMode}.svg`;
}

module.exports = { readConfig, watchConfig, wallpaperUrl };
