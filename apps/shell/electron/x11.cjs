const { execFile } = require("node:child_process");

function run(command, args, timeout = 3000) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { timeout, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" } },
      (error, stdout) => {
        resolve({ ok: !error, stdout: String(stdout || ""), error });
      },
    );
  });
}

function normalizeWindowId(value) {
  const hex = String(value || "").replace(/^0x/i, "").toLowerCase();
  const clean = hex.replace(/[^0-9a-f]/g, "") || "0";
  return `0x${clean.padStart(8, "0")}`;
}

async function getActiveWindowId() {
  const result = await run("xprop", ["-root", "_NET_ACTIVE_WINDOW"]);
  const match = result.stdout.match(/window id #\s*(0x[0-9a-fA-F]+)/);
  if (!match) return null;
  const normalized = normalizeWindowId(match[1]);
  return normalized === "0x00000000" ? null : normalized;
}

async function getWindowState(id) {
  const result = await run("xprop", ["-id", id, "_NET_WM_STATE"]);
  const state = result.stdout;
  return {
    maximized: state.includes("_NET_WM_STATE_MAXIMIZED_VERT") && state.includes("_NET_WM_STATE_MAXIMIZED_HORZ"),
    minimized: state.includes("_NET_WM_STATE_HIDDEN"),
    fullscreen: state.includes("_NET_WM_STATE_FULLSCREEN"),
  };
}

async function listWindows() {
  const result = await run("wmctrl", ["-lpGx"]);
  if (!result.ok) return [];
  const activeId = await getActiveWindowId();
  const lines = result.stdout.split(/\r?\n/).filter(Boolean);
  const windows = [];
  for (const line of lines) {
    const match = line.match(/^(\S+)\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.*)$/);
    if (!match) continue;
    const [, rawId, desktop, pidText, xText, yText, wText, hText, wmClass, host, title] = match;
    const id = normalizeWindowId(rawId);
    const pid = Number(pidText);
    const wmClassLower = wmClass.toLowerCase();
    // Shell surfaces are never listed as user windows.
    if (pid === process.pid) continue;
    if (/(^|\.)winly-shell($|\.)/.test(wmClassLower)) continue;
    const geometry = {
      x: Number(xText),
      y: Number(yText),
      width: Number(wText),
      height: Number(hText),
      desktop: Number(desktop),
    };
    const state = await getWindowState(id);
    windows.push({
      id,
      pid,
      wmClass,
      wmClassLower,
      title: title.trim() || "Окно",
      geometry,
      active: id === activeId,
      ...state,
    });
  }
  return windows;
}

async function windowAction(id, action) {
  if (!/^0x[0-9a-f]{8}$/.test(String(id))) return false;
  switch (action) {
    case "activate":
      return (await run("wmctrl", ["-i", "-a", id])).ok;
    case "minimize":
      return (await run("xdotool", ["windowminimize", id])).ok;
    case "close":
      return (await run("wmctrl", ["-i", "-c", id])).ok;
    case "maximize":
      return (await run("wmctrl", ["-i", "-r", id, "-b", "add,maximized_vert,maximized_horz"])).ok;
    case "restore":
      return (await run("wmctrl", ["-i", "-r", id, "-b", "remove,maximized_vert,maximized_horz"])).ok;
    default:
      return false;
  }
}

async function toggleMaximize(id, maximized) {
  return windowAction(id, maximized ? "restore" : "maximize");
}

async function snapWindow(id, mode, screen, taskbarHeight) {
  if (!/^0x[0-9a-f]{8}$/.test(String(id))) return false;
  const width = screen.width;
  const height = Math.max(200, screen.height - taskbarHeight);
  const halfW = Math.round(width / 2);
  const halfH = Math.round(height / 2);
  let x = 0;
  let y = 0;
  let w = halfW;
  let h = height;
  switch (mode) {
    case "left":
      break;
    case "right":
      x = halfW;
      w = width - halfW;
      break;
    case "top-left":
      w = halfW;
      h = halfH;
      break;
    case "top-right":
      x = halfW;
      w = width - halfW;
      h = halfH;
      break;
    case "bottom-left":
      w = halfW;
      y = halfH;
      h = height - halfH;
      break;
    case "bottom-right":
      x = halfW;
      y = halfH;
      w = width - halfW;
      h = height - halfH;
      break;
    case "wide-left":
      w = Math.round(width * 0.62);
      break;
    case "narrow-right":
      x = Math.round(width * 0.62);
      w = width - x;
      break;
    case "narrow-left":
      w = Math.round(width * 0.38);
      break;
    case "wide-right":
      x = Math.round(width * 0.38);
      w = width - x;
      break;
    case "maximize":
      return windowAction(id, "maximize");
    case "center": {
      w = Math.round(width * 0.7);
      h = Math.round(height * 0.78);
      x = Math.round((width - w) / 2);
      y = Math.round((height - h) / 2);
      break;
    }
    default:
      return false;
  }
  await run("wmctrl", ["-i", "-r", id, "-b", "remove,maximized_vert,maximized_horz"]);
  const moved = await run("xdotool", [
    "windowsize",
    "--sync",
    id,
    String(w),
    String(h),
    "windowmove",
    "--sync",
    id,
    String(x),
    String(y),
  ]);
  return moved.ok;
}

async function minimizeAll(ids) {
  for (const id of ids) {
    await run("xdotool", ["windowminimize", id]);
  }
}

async function setKeyboardLayoutToggle() {
  return run("dbus-send", [
    "--session",
    "--dest=org.kde.KWin",
    "/KWin",
    "org.kde.KWin.reconfigure",
  ]);
}

module.exports = {
  listWindows,
  windowAction,
  toggleMaximize,
  snapWindow,
  minimizeAll,
  getActiveWindowId,
  setKeyboardLayoutToggle,
  run,
};
