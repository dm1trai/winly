const fs = require("node:fs");
const os = require("node:os");
const { execFile, spawn } = require("node:child_process");

function run(command, args, timeout = 2500) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { timeout, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" } },
      (error, stdout, stderr) => {
        resolve({ ok: !error, stdout: String(stdout || ""), stderr: String(stderr || "") });
      },
    );
  });
}

function spawnDetached(command, args, env = {}) {
  try {
    const child = spawn(command, args, {
      detached: true,
      stdio: "ignore",
      env: { ...process.env, ...env },
    });
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

async function getVolume() {
  const wp = await run("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"]);
  if (wp.ok) {
    const match = wp.stdout.match(/Volume:\s*([0-9.]+)/);
    if (match) {
      return {
        available: true,
        volume: Math.round(Math.min(1, Number(match[1])) * 100),
        muted: /\[MUTED\]/.test(wp.stdout),
      };
    }
  }
  const pactl = await run("pactl", ["get-sink-volume", "@DEFAULT_SINK@"]);
  if (pactl.ok) {
    const match = pactl.stdout.match(/(\d+)%/);
    if (match) {
      const mute = await run("pactl", ["get-sink-mute", "@DEFAULT_SINK@"]);
      return { available: true, volume: Number(match[1]), muted: /yes/i.test(mute.stdout) };
    }
  }
  return { available: false, volume: 0, muted: false };
}

async function setVolume(volume) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(volume) || 0)));
  if ((await run("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", `${clamped}%`])).ok) return true;
  return (await run("pactl", ["set-sink-volume", "@DEFAULT_SINK@", `${clamped}%`])).ok;
}

async function toggleMute() {
  if ((await run("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"])).ok) return true;
  return (await run("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "toggle"])).ok;
}

async function getNetwork() {
  const state = { available: false, connected: false, connection: "", type: "", wifiEnabled: false, device: "" };
  const general = await run("nmcli", ["-t", "-f", "NETWORKING", "general"]);
  if (!general.ok) return state;
  state.available = general.stdout.trim() === "enabled";
  const status = await run("nmcli", ["-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device", "status"]);
  if (status.ok) {
    for (const line of status.stdout.split(/\r?\n/)) {
      const [device, type, devState, ...rest] = line.split(":");
      if (!device || device === "lo" || type === "loopback") continue;
      if (devState === "connected") {
        state.connected = true;
        state.device = device;
        state.type = type;
        state.connection = rest.join(":").trim();
        break;
      }
    }
  }
  const wifi = await run("nmcli", ["radio", "wifi"]);
  state.wifiEnabled = wifi.ok && wifi.stdout.trim() === "enabled";
  return state;
}

async function setWifi(enabled) {
  return (await run("nmcli", ["radio", "wifi", enabled ? "on" : "off"], 8000)).ok;
}

async function getBluetooth() {
  const show = await run("bluetoothctl", ["show"]);
  if (!show.ok || !/Controller\s+[0-9A-F:]{17}/i.test(show.stdout)) {
    return { available: false, enabled: false };
  }
  return { available: true, enabled: /Powered:\s*yes/i.test(show.stdout) };
}

async function setBluetooth(enabled) {
  const result = await run("bluetoothctl", ["power", enabled ? "on" : "off"], 5000);
  return result.ok && !/Failed/i.test(result.stdout + result.stderr);
}

function getBattery() {
  try {
    const dirs = fs.readdirSync("/sys/class/power_supply").filter((name) => name.startsWith("BAT"));
    if (!dirs.length) return { available: false, percent: 0, charging: false };
    const base = `/sys/class/power_supply/${dirs[0]}`;
    const percent = Number(fs.readFileSync(`${base}/capacity`, "utf8").trim());
    const status = fs.readFileSync(`${base}/status`, "utf8").trim();
    return { available: true, percent, charging: status === "Charging" || status === "Full" };
  } catch {
    return { available: false, percent: 0, charging: false };
  }
}

function lockScreen(edition, colorMode) {
  const candidate = `/usr/share/backgrounds/winly/win${edition}-${colorMode}.png`;
  const args = ["-n", "-u"];
  if (fs.existsSync(candidate)) args.push("-i", candidate);
  else args.push("-c", "071426");
  return spawnDetached("i3lock", args);
}

function powerAction(action) {
  const user = os.userInfo().username;
  switch (action) {
    case "logout":
      return spawnDetached("loginctl", ["terminate-session", process.env.XDG_SESSION_ID || ""]);
    case "reboot":
    case "shutdown":
    case "suspend":
      return spawnDetached("pkexec", ["/usr/lib/winly/winly-helper", "power", action]);
    default:
      return false;
  }
}

async function openSettings(section = "") {
  const args = ["--mode", "settings"];
  if (section) args.push("--section", section);
  return spawnDetached("winly-hub", args);
}

module.exports = {
  run,
  spawnDetached,
  getVolume,
  setVolume,
  toggleMute,
  getNetwork,
  setWifi,
  getBluetooth,
  setBluetooth,
  getBattery,
  lockScreen,
  powerAction,
  openSettings,
};
