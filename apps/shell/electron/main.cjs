const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  screen,
  shell,
} = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawn } = require("node:child_process");

const configStore = require("./config.cjs");
const appStore = require("./apps.cjs");
const x11 = require("./x11.cjs");
const system = require("./system.cjs");

app.setName("winly-shell");
if (process.platform === "linux") {
  app.commandLine.appendSwitch("ozone-platform", "x11");
  app.commandLine.appendSwitch("enable-transparent-visuals");
}
if (process.env.WINLY_SOFTWARE_RENDERING === "1") {
  app.disableHardwareAcceleration();
}
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let config = configStore.readConfig();
let desktopEntries = appStore.scanDesktopEntries();
let apps = [];
let pinned = appStore.loadPinned(desktopEntries);
let windows = [];
let notifications = [];
let systemStatus = {
  volume: { available: false, volume: 0, muted: false },
  network: { available: false, connected: false, connection: "", type: "", wifiEnabled: false, device: "" },
  bluetooth: { available: false, enabled: false },
  battery: { available: false, percent: 0, charging: false },
};
let desktopWin = null;
let taskbarWin = null;
let toastWin = null;
let toastTimer = null;
let surfaces = new Map();
let currentSurface = null;
let display = null;
let lastSerialized = "";
let lastActiveWindow = null;
let hideByUs = [];
let notificationKeys = new Set();
let pollBusy = false;
let systemBusy = false;
let notificationBusy = false;
let quitting = false;
let stopWatchingConfig = null;

const isLinux = process.platform === "linux";

function taskbarHeight() {
  return config.edition === "11" ? 52 : 44;
}

function workAreaHeight() {
  return Math.max(480, display.bounds.height - taskbarHeight());
}

function preloadOptions() {
  return {
    preload: path.join(__dirname, "preload.cjs"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    backgroundThrottling: false,
    spellcheck: false,
  };
}

function surfaceUrl(name) {
  const dev = process.env.WINLY_SHELL_DEV_URL;
  if (dev) return `${dev.replace(/\/$/, "")}/?surface=${encodeURIComponent(name)}`;
  const file = path.join(__dirname, "..", "dist", "index.html");
  return `${pathToFileURL(file).href}?surface=${encodeURIComponent(name)}`;
}

function secureWindow(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (url !== win.webContents.getURL() && !url.startsWith(surfaceUrl("").split("?")[0])) {
      event.preventDefault();
    }
  });
}

function createDesktopWindow() {
  desktopWin = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    show: false,
    frame: false,
    transparent: false,
    backgroundColor: "#0a1020",
    type: isLinux ? "desktop" : undefined,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    focusable: true,
    webPreferences: preloadOptions(),
  });
  secureWindow(desktopWin);
  desktopWin.once("ready-to-show", () => {
    if (desktopWin && !desktopWin.isDestroyed()) desktopWin.showInactive();
  });
  desktopWin.loadURL(surfaceUrl("desktop"));
}

function createTaskbarWindow() {
  const height = taskbarHeight();
  taskbarWin = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y + display.bounds.height - height,
    width: display.bounds.width,
    height,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    type: isLinux ? "dock" : undefined,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: preloadOptions(),
  });
  secureWindow(taskbarWin);
  taskbarWin.setAlwaysOnTop(true, "floating");
  taskbarWin.once("ready-to-show", () => {
    if (taskbarWin && !taskbarWin.isDestroyed()) taskbarWin.showInactive();
  });
  taskbarWin.loadURL(surfaceUrl("taskbar"));
}

function createPopup(name) {
  if (surfaces.has(name)) return surfaces.get(name);
  const win = new BrowserWindow({
    width: 420,
    height: 420,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: preloadOptions(),
  });
  secureWindow(win);
  win.setAlwaysOnTop(true, "pop-up-menu");
  win.on("closed", () => {
    surfaces.delete(name);
    if (currentSurface === name) currentSurface = null;
  });
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "Escape") {
      event.preventDefault();
      hideSurface(name);
    }
  });
  win.loadURL(surfaceUrl(name));
  surfaces.set(name, win);
  return win;
}

function ensureToast() {
  if (toastWin && !toastWin.isDestroyed()) return toastWin;
  toastWin = new BrowserWindow({
    width: 380,
    height: 112,
    x: display.bounds.x + display.bounds.width - 396,
    y: display.bounds.y + display.bounds.height - taskbarHeight() - 128,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    focusable: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: preloadOptions(),
  });
  secureWindow(toastWin);
  toastWin.setAlwaysOnTop(true, "pop-up-menu");
  toastWin.on("closed", () => {
    toastWin = null;
  });
  toastWin.loadURL(surfaceUrl("toast"));
  return toastWin;
}

function popupBounds(name) {
  const b = display.bounds;
  const th = taskbarHeight();
  const bottom = b.y + b.height - th;
  switch (name) {
    case "start": {
      const w = config.edition === "11" ? 660 : 620;
      const h = Math.min(config.edition === "11" ? 716 : 690, b.height - th - 20);
      const x = config.edition === "11" ? Math.round(b.x + (b.width - w) / 2) : b.x;
      const y = config.edition === "11" ? bottom - h - 8 : bottom - h;
      return { x, y, width: w, height: h };
    }
    case "quicksettings":
      return { x: b.x + b.width - 392, y: bottom - 444, width: 380, height: 432 };
    case "actioncenter":
      return { x: b.x + b.width - 420, y: bottom - Math.min(760, b.height - th - 8), width: 420, height: Math.min(760, b.height - th - 8) };
    case "calendar": {
      const w = 390;
      const h = Math.min(486, b.height - th - 16);
      return { x: b.x + b.width - w - 8, y: bottom - h - 8, width: w, height: h };
    }
    case "run": {
      const w = 480;
      const h = 218;
      return { x: Math.round(b.x + (b.width - w) / 2), y: b.y + Math.min(210, Math.round(b.height * 0.24)), width: w, height: h };
    }
    case "quicklink": {
      const w = 320;
      const h = Math.min(580, b.height - th - 12);
      const x = config.edition === "11" ? Math.max(b.x + 8, Math.round(b.x + b.width / 2 - 360)) : b.x + 8;
      return { x, y: bottom - h - 4, width: w, height: h };
    }
    case "snap": {
      const active = windows.find((w) => w.active);
      const w = 560;
      const h = 430;
      if (!active) return { x: Math.round(b.x + (b.width - w) / 2), y: b.y + 120, width: w, height: h };
      const g = active.geometry;
      const x = Math.max(b.x + 8, Math.min(b.x + b.width - w - 8, Math.round(g.x + g.width / 2 - w / 2)));
      const y = Math.max(b.y + 8, Math.min(bottom - h - 8, Math.round(g.y + g.height / 2 - h / 2)));
      return { x, y, width: w, height: h };
    }
    case "taskview":
      return { x: b.x, y: b.y, width: b.width, height: b.height - th };
    default:
      return { x: 100, y: 100, width: 400, height: 400 };
  }
}

function hideSurface(name) {
  const win = surfaces.get(name);
  if (win && !win.isDestroyed() && win.isVisible()) win.hide();
  if (currentSurface === name) currentSurface = null;
}

function hideAllPopups(except = null) {
  for (const [name, win] of surfaces) {
    if (name === except) continue;
    if (!win.isDestroyed() && win.isVisible()) win.hide();
  }
  if (!except) currentSurface = null;
}

function showSurface(name) {
  if (config.edition === "10" && name === "quicksettings") name = "actioncenter";
  const visible = surfaces.get(name)?.isVisible();
  if (visible) {
    hideSurface(name);
    return;
  }
  hideAllPopups(name);
  const win = createPopup(name);
  const bounds = popupBounds(name);
  win.setBounds(bounds);
  win.show();
  win.focus();
  currentSurface = name;
  const activate = () => {
    if (!win.isDestroyed()) win.webContents.send("shell:activated");
  };
  if (win.webContents.isLoading()) win.webContents.once("did-finish-load", activate);
  else activate();
}

function hideToast() {
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = null;
  if (toastWin && !toastWin.isDestroyed() && toastWin.isVisible()) toastWin.hide();
}

function showToast() {
  if (!notifications.length) return;
  const win = ensureToast();
  const b = display.bounds;
  win.setBounds({
    x: b.x + b.width - 396,
    y: b.y + b.height - taskbarHeight() - 128,
    width: 380,
    height: 112,
  });
  const show = () => {
    if (win.isDestroyed()) return;
    win.showInactive();
    sendSnapshot(true);
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hideToast(), 5200);
  };
  if (win.webContents.isLoading()) win.webContents.once("did-finish-load", () => setTimeout(show, 120));
  else setTimeout(show, 80);
}

function refreshApps() {
  desktopEntries = appStore.scanDesktopEntries();
  apps = desktopEntries.map((entry) => ({
    id: entry.id,
    name: entry.name,
    genericName: entry.genericName,
    icon: entry.iconName,
    terminal: entry.terminal,
    categories: entry.categories,
  }));
  const ids = new Set(desktopEntries.map((entry) => entry.id));
  pinned = pinned.filter((id) => ids.has(id));
  if (!pinned.length) pinned = appStore.loadPinned(desktopEntries);
}

function normalizeToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\.desktop$/i, "")
    .replace(/^org\.kde\./, "")
    .replace(/[^a-z0-9]+/g, "");
}

function findAppForWindow(windowInfo) {
  // Окна Winly Hub (Параметры, Магазин, Терминал, установщик, OOBE, askpass)
  // различаем по режиму в командной строке процесса, а не по общему WM_CLASS.
  const hubApp = appStore.hubWindowApp(windowInfo.pid);
  if (hubApp) return hubApp;
  const wm = windowInfo.wmClassLower;
  const clsClass = wm.includes(".") ? wm.slice(wm.lastIndexOf(".") + 1) : wm;
  const candidates = [];
  for (const entry of desktopEntries) {
    const execBase = (entry.exec.split(/\s+/).find((part) => !part.startsWith("%") && !part.startsWith("env") && !part.includes("=")) || "")
      .split("/")
      .pop();
    const tokens = [entry.startupWmClass, entry.id, entry.icon, execBase].map(normalizeToken).filter(Boolean);
    let score = 0;
    if (entry.startupWmClass && entry.startupWmClass.toLowerCase() === clsClass) score += 10;
    if (tokens.some((token) => token === normalizeToken(clsClass) || token === normalizeToken(wm))) score += 7;
    if (tokens.some((token) => token.length > 2 && (wm.replace(/\./g, "").includes(token) || token.includes(normalizeToken(clsClass))))) score += 4;
    if (entry.terminal && /terminal|konsole|alacritty|kitty|tilix|xterm/.test(wm)) score += 3;
    if (score > 0) candidates.push({ entry, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length) return candidates[0].entry;
  return {
    id: `window:${wm}`,
    name: windowInfo.wmClass || windowInfo.title,
    iconName: "generic",
  };
}

function readDesktopItems() {
  const dir = path.join(os.homedir(), "Desktop");
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => !entry.name.startsWith("."))
      .slice(0, 24)
      .map((entry) => ({
        name: entry.name.replace(/\.desktop$/i, ""),
        path: path.join(dir, entry.name),
        isDirectory: entry.isDirectory(),
      }));
  } catch {
    return [];
  }
}

function buildSnapshot() {
  return {
    config: { ...config, wallpaperUrl: configStore.wallpaperUrl(config) },
    user: { name: os.userInfo().username, home: os.homedir() },
    hostname: os.hostname(),
    apps,
    pinned,
    windows,
    activeWindowId: windows.find((w) => w.active)?.id || null,
    notifications: notifications.slice(0, 80),
    system: systemStatus,
    desktopItems: readDesktopItems(),
    showDesktop: hideByUs.length > 0,
  };
}

function sendSnapshot(force = false) {
  const snapshot = buildSnapshot();
  const serialized = JSON.stringify(snapshot);
  if (!force && serialized === lastSerialized) return;
  lastSerialized = serialized;
  const targets = [desktopWin, taskbarWin, toastWin, ...surfaces.values()];
  for (const win of targets) {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send("shell:snapshot", snapshot);
    }
  }
}

async function pollWindows() {
  if (pollBusy || !display) return;
  pollBusy = true;
  try {
    const raw = await x11.listWindows();
    const mapped = raw.map((win) => {
      const app = findAppForWindow(win);
      return {
        ...win,
        appId: app.id,
        appName: app.name,
        icon: app.iconName,
      };
    });
    windows = mapped;
    // Полноэкранные окна (видео, игры, установщик) не должны перекрываться панелью задач.
    if (taskbarWin && !taskbarWin.isDestroyed()) {
      const fullscreenActive = mapped.some((win) => win.active && win.fullscreen);
      if (fullscreenActive) {
        if (taskbarWin.isVisible()) taskbarWin.hide();
        hideAllPopups();
      } else if (!taskbarWin.isVisible()) {
        taskbarWin.showInactive();
      }
    }
    const active = mapped.find((w) => w.active) || null;
    const activeId = active ? active.id : null;
    if (currentSurface && active && active.pid !== process.pid && activeId !== lastActiveWindow) {
      const activeSurface = surfaces.get(currentSurface);
      // The popup itself has our PID. A different PID means the user clicked an app.
      if (active.pid !== process.pid) hideAllPopups();
    }
    lastActiveWindow = activeId;
    sendSnapshot();
  } finally {
    pollBusy = false;
  }
}

async function refreshSystem() {
  if (systemBusy) return;
  systemBusy = true;
  try {
    const [volume, network, bluetooth] = await Promise.all([
      system.getVolume(),
      system.getNetwork(),
      system.getBluetooth(),
    ]);
    systemStatus = { volume, network, bluetooth, battery: system.getBattery() };
    sendSnapshot();
  } finally {
    systemBusy = false;
  }
}

function notificationPath() {
  const runtime = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`;
  return path.join(runtime, "winly", "notifications.json");
}

async function refreshNotifications() {
  if (notificationBusy) return;
  notificationBusy = true;
  try {
    const file = notificationPath();
    if (!fs.existsSync(file)) {
      if (notifications.length) {
        notifications = [];
        sendSnapshot();
      }
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      return;
    }
    if (!Array.isArray(parsed)) return;
    const clean = parsed.slice(0, 80);
    let fresh = false;
    for (const item of clean) {
      const key = `${item.id}:${item.timestamp}`;
      if (!notificationKeys.has(key)) {
        notificationKeys.add(key);
        fresh = true;
      }
    }
    if (JSON.stringify(clean) !== JSON.stringify(notifications)) {
      notifications = clean;
      sendSnapshot();
    }
    if (fresh && notifications.length) showToast();
  } finally {
    notificationBusy = false;
  }
}

function notifyCall(method, args = []) {
  return new Promise((resolve) => {
    const child = spawn(
      "gdbus",
      [
        "call",
        "--session",
        "--dest",
        "org.freedesktop.Notifications",
        "--object-path",
        "/org/freedesktop/Notifications",
        "--method",
        method,
        ...args,
      ],
      { stdio: "ignore" },
    );
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

async function clearNotifications() {
  const ok = await notifyCall("org.winly.Notifications.ClearAll");
  notifications = [];
  if (!ok) writeNotificationsFile([]);
  hideToast();
  sendSnapshot(true);
}

async function dismissNotification(id) {
  const ok = await notifyCall("org.freedesktop.Notifications.CloseNotification", [String(Number(id) || 0)]);
  if (!ok) writeNotificationsFile(notifications.filter((item) => Number(item.id) !== Number(id)));
  notifications = notifications.filter((item) => Number(item.id) !== Number(id));
  sendSnapshot(true);
}

function writeNotificationsFile(items) {
  try {
    const file = notificationPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(items) + "\n", "utf8");
    fs.renameSync(temp, file);
  } catch {
    // Notification cache is best-effort when the runtime dir is unavailable.
  }
}

function launchApp(id) {
  if (!apps.some((entry) => entry.id === id)) return false;
  hideAllPopups();
  return appStore.launchDesktopId(id);
}

function launchFileManager() {
  const candidates = [
    "org.kde.dolphin.desktop",
    "org.kde.dolphin",
    "dolphin",
    "org.gnome.nautilus",
    "thunar",
  ];
  const found = apps.find((entry) => candidates.includes(entry.id));
  if (found) return launchApp(found.id);
  return appStore.launchPath(os.homedir());
}

function runFromDialog(text) {
  const value = String(text || "").trim();
  if (!value) return { ok: false, error: "Введите команду, путь или URL" };
  hideSurface("run");
  if (/^https?:\/\//i.test(value) || (value.startsWith("/") && fs.existsSync(value))) {
    appStore.launchPath(value);
    return { ok: true };
  }
  try {
    const child = spawn("/bin/bash", ["-lc", value], {
      detached: true,
      stdio: "ignore",
      cwd: os.homedir(),
      env: { ...process.env },
    });
    child.on("error", () => {});
    child.unref();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: String(error.message || error) };
  }
}

function registerShortcuts() {
  const reg = (accelerator, callback) => {
    try {
      globalShortcut.register(accelerator, callback);
    } catch {
      // A shortcut may be reserved by KWin or the desktop; the UI remains usable.
    }
  };
  reg("Super+E", () => launchFileManager());
  reg("Super+R", () => showSurface("run"));
  reg("Super+S", () => showSurface("start"));
  reg("Super+A", () => showSurface(config.edition === "10" ? "actioncenter" : "quicksettings"));
  reg("Super+N", () => showSurface(config.edition === "10" ? "actioncenter" : "calendar"));
  reg("Super+Z", () => showSurface("snap"));
  reg("Super+X", () => showSurface("quicklink"));
  reg("Super+I", () => system.openSettings());
  reg("Super+L", () => {
    hideAllPopups();
    system.lockScreen(config.edition, config.colorMode);
  });
  reg("Super+Tab", () => showSurface("taskview"));
  for (let index = 1; index <= 9; index += 1) {
    reg(`Super+${index}`, () => {
      const target = pinned[index - 1];
      if (target) launchApp(target);
    });
  }
}

function updateForConfig(next) {
  const previousEdition = config.edition;
  config = next;
  if (!display) return;
  hideAllPopups();
  hideToast();
  if (previousEdition !== config.edition && taskbarWin && !taskbarWin.isDestroyed()) {
    const h = taskbarHeight();
    taskbarWin.setBounds({
      x: display.bounds.x,
      y: display.bounds.y + display.bounds.height - h,
      width: display.bounds.width,
      height: h,
    });
  }
  sendSnapshot(true);
  x11.setKeyboardLayoutToggle();
}

async function handleCommand(message) {
  if (!message || typeof message !== "object" || typeof message.type !== "string") {
    return { ok: false, error: "Некорректная команда" };
  }
  switch (message.type) {
    case "openSurface":
      showSurface(String(message.name || ""));
      return { ok: true };
    case "hideSurface":
      hideSurface(String(message.name || ""));
      return { ok: true };
    case "hidePopups":
      hideAllPopups();
      return { ok: true };
    case "launchApp":
      return { ok: launchApp(String(message.id || "")) };
    case "launchPath":
      hideAllPopups();
      return { ok: appStore.launchPath(String(message.path || "")) };
    case "togglePin": {
      const id = String(message.id || "");
      if (!apps.some((entry) => entry.id === id)) return { ok: false };
      pinned = pinned.includes(id) ? pinned.filter((item) => item !== id) : [...pinned, id];
      appStore.savePinned(pinned);
      sendSnapshot(true);
      return { ok: true };
    }
    case "windowAction": {
      const id = String(message.id || "");
      const action = String(message.action || "");
      hideAllPopups();
      const ok = await x11.windowAction(id, action);
      await pollWindows();
      return { ok };
    }
    case "toggleWindow": {
      const id = String(message.id || "");
      const target = windows.find((win) => win.id === id);
      if (!target) return { ok: false };
      hideAllPopups();
      const ok = target.active ? await x11.windowAction(id, "minimize") : await x11.windowAction(id, "activate");
      await pollWindows();
      return { ok };
    }
    case "snapWindow": {
      hideSurface("snap");
      const active = windows.find((win) => win.active) || windows.find((win) => win.id === message.id);
      if (!active) return { ok: false };
      const ok = await x11.snapWindow(active.id, String(message.mode || ""), display.bounds, taskbarHeight());
      await pollWindows();
      return { ok };
    }
    case "run":
      return runFromDialog(message.text);
    case "setVolume": {
      const ok = await system.setVolume(message.value);
      await refreshSystem();
      return { ok };
    }
    case "toggleMute": {
      const ok = await system.toggleMute();
      await refreshSystem();
      return { ok };
    }
    case "setWifi": {
      const ok = await system.setWifi(Boolean(message.enabled));
      setTimeout(refreshSystem, 700);
      return { ok };
    }
    case "setBluetooth": {
      const ok = await system.setBluetooth(Boolean(message.enabled));
      setTimeout(refreshSystem, 500);
      return { ok };
    }
    case "toggleShowDesktop": {
      if (hideByUs.length) {
        const restore = hideByUs;
        hideByUs = [];
        for (const id of restore) await x11.windowAction(id, "activate");
      } else {
        hideByUs = windows.filter((win) => !win.minimized).map((win) => win.id);
        await x11.minimizeAll(hideByUs);
      }
      await pollWindows();
      return { ok: true };
    }
    case "power": {
      const action = String(message.action || "");
      if (action === "lock") {
        hideAllPopups();
        return { ok: system.lockScreen(config.edition, config.colorMode) };
      }
      hideAllPopups();
      return { ok: system.powerAction(action) };
    }
    case "openSettings":
      hideAllPopups();
      return { ok: await system.openSettings(String(message.section || "")) };
    case "clearNotifications":
      await clearNotifications();
      return { ok: true };
    case "dismissNotification":
      await dismissNotification(message.id);
      return { ok: true };
    case "refreshApps":
      refreshApps();
      sendSnapshot(true);
      return { ok: true };
    case "quit":
      app.quit();
      return { ok: true };
    default:
      return { ok: false, error: "Неизвестная команда" };
  }
}

ipcMain.handle("shell:getSnapshot", () => buildSnapshot());
ipcMain.handle("shell:command", (_event, message) => handleCommand(message));

app.whenReady().then(() => {
  display = screen.getPrimaryDisplay();
  refreshApps();
  refreshSystem();
  createDesktopWindow();
  createTaskbarWindow();
  registerShortcuts();
  stopWatchingConfig = configStore.watchConfig(updateForConfig);
  pollWindows();
  setInterval(pollWindows, 500);
  setInterval(refreshSystem, 3000);
  setInterval(refreshNotifications, 600);
  setInterval(() => {
    // Pick up newly installed/removed desktop entries without restarting the shell.
    refreshApps();
    sendSnapshot();
  }, 8000);
  refreshNotifications();
  screen.on("display-metrics-changed", () => {
    display = screen.getPrimaryDisplay();
    hideAllPopups();
    if (desktopWin && !desktopWin.isDestroyed()) desktopWin.setBounds(display.bounds);
    if (taskbarWin && !taskbarWin.isDestroyed()) {
      const h = taskbarHeight();
      taskbarWin.setBounds({
        x: display.bounds.x,
        y: display.bounds.y + display.bounds.height - h,
        width: display.bounds.width,
        height: h,
      });
    }
    sendSnapshot(true);
  });
});

app.on("will-quit", () => {
  quitting = true;
  globalShortcut.unregisterAll();
  if (stopWatchingConfig) stopWatchingConfig();
});

app.on("window-all-closed", () => {
  if (!quitting) app.quit();
});
