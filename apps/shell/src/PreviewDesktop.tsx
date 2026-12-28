import { useCallback, useMemo, useState } from "react";
import type { CommandFn, CommandResult, ShellCommand, ShellSnapshot } from "./types";
import { makePreviewSnapshot } from "./preview";
import { themeStyle } from "./theme";
import { Desktop } from "./components/Desktop";
import { Taskbar } from "./components/Taskbar";
import { StartMenu } from "./components/StartMenu";
import {
  ActionCenter,
  CalendarFlyout,
  NotificationToast,
  QuickLink,
  QuickSettings,
  RunDialog,
} from "./components/Flyouts";
import { SnapLayouts, TaskView } from "./components/Overlays";
import { AppIcon } from "./Icon";

const TIPS = [
  { keys: "Win + Z", title: "Snap Layouts", text: "Прикрепите окно к половине, четверти или широкой зоне." },
  { keys: "Win + A", title: "Быстрые настройки", text: "Wi-Fi, Bluetooth, звук и параметры в одном месте." },
  { keys: "Win + S", title: "Поиск", text: "Приложения, окна и команды без мыши." },
  { keys: "Win + E", title: "Проводник", text: "Файлы и папки открываются мгновенно." },
];

export function PreviewDesktop() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const edition = params.get("edition") === "10" ? "10" : "11";
  const colorMode = params.get("mode") === "light" ? "light" : "dark";
  const wallpaper = params.get("wallpaper");
  const requestedOverlay = params.get("overlay") || "none";
  const [snapshot, setSnapshot] = useState<ShellSnapshot>(() => makePreviewSnapshot(edition, colorMode, wallpaper));
  const [overlay, setOverlay] = useState(requestedOverlay);
  const taskbarH = edition === "11" ? 48 : 40;
  const resolvedOverlay = edition === "10" && overlay === "quicksettings" ? "actioncenter" : overlay;

  const command = useCallback<CommandFn>(
    async (msg: ShellCommand): Promise<CommandResult> => {
      switch (msg.type) {
        case "openSurface":
          setOverlay((prev) => (prev === msg.name ? "none" : msg.name));
          return { ok: true };
        case "hideSurface":
          setOverlay((prev) => (prev === msg.name ? "none" : prev));
          return { ok: true };
        case "hidePopups":
        case "power":
          setOverlay("none");
          return { ok: true };
        case "launchApp":
        case "launchPath":
        case "openSettings":
        case "snapWindow":
        case "toggleWindow":
          setOverlay("none");
          return { ok: true };
        case "windowAction":
          if (msg.action === "activate") {
            setSnapshot((prev) => ({
              ...prev,
              activeWindowId: msg.id,
              windows: prev.windows.map((win) => ({ ...win, active: win.id === msg.id, minimized: win.id === msg.id ? false : win.minimized })),
            }));
          }
          if (msg.action === "close") {
            setSnapshot((prev) => ({ ...prev, windows: prev.windows.filter((win) => win.id !== msg.id) }));
          }
          setOverlay("none");
          return { ok: true };
        case "togglePin":
          setSnapshot((prev) => ({
            ...prev,
            pinned: prev.pinned.includes(msg.id) ? prev.pinned.filter((id) => id !== msg.id) : [...prev.pinned, msg.id],
          }));
          return { ok: true };
        case "setWifi":
          setSnapshot((prev) => ({
            ...prev,
            system: {
              ...prev.system,
              network: {
                ...prev.system.network,
                wifiEnabled: msg.enabled,
                connected: msg.enabled ? prev.system.network.connected : false,
              },
            },
          }));
          return { ok: true };
        case "setBluetooth":
          setSnapshot((prev) => ({
            ...prev,
            system: { ...prev.system, bluetooth: { ...prev.system.bluetooth, enabled: msg.enabled } },
          }));
          return { ok: true };
        case "setVolume":
          setSnapshot((prev) => ({
            ...prev,
            system: { ...prev.system, volume: { ...prev.system.volume, volume: Math.max(0, Math.min(100, msg.value)) } },
          }));
          return { ok: true };
        case "toggleMute":
          setSnapshot((prev) => ({
            ...prev,
            system: { ...prev.system, volume: { ...prev.system.volume, muted: !prev.system.volume.muted } },
          }));
          return { ok: true };
        case "dismissNotification":
          setSnapshot((prev) => ({ ...prev, notifications: prev.notifications.filter((item) => item.id !== msg.id) }));
          return { ok: true };
        case "clearNotifications":
          setSnapshot((prev) => ({ ...prev, notifications: [] }));
          return { ok: true };
        case "toggleShowDesktop":
          setSnapshot((prev) => ({ ...prev, showDesktop: !prev.showDesktop }));
          return { ok: true };
        case "run":
          if (!msg.text.trim()) return { ok: false, error: "Введите команду, путь или URL" };
          setOverlay("none");
          return { ok: true };
        default:
          return { ok: true };
      }
    },
    [],
  );

  const showDemoWindow = !["start", "taskview", "snap", "run"].includes(resolvedOverlay);
  const showToast = resolvedOverlay === "none";

  return (
    <div
      className={`winly-ui shell-root preview-root ed-${edition} mode-${colorMode} no-anim`}
      style={{ ...themeStyle(snapshot.config), ["--preview-taskbar" as string]: `${taskbarH}px` }}
      data-surface="preview"
      data-overlay={resolvedOverlay}
    >
      <Desktop snapshot={snapshot} command={command} />
      {showDemoWindow && (
        <div className={`preview-window ed-${edition} mode-${colorMode}`} aria-hidden="true">
          <div className="preview-titlebar">
            <div className="preview-title">
              <img src="./logo/winly-mark.svg" width="16" height="16" alt="" />
              <span>Winly {edition === "11" ? "11" : "10"} — добро пожаловать</span>
            </div>
            <div className="preview-controls">
              <span>—</span><span>□</span><span>×</span>
            </div>
          </div>
          <div className="preview-window-body">
            <div className="preview-hero">
              <img src="./logo/winly-mark.svg" width="74" height="74" alt="" />
              <div>
                <h1>Winly {edition === "11" ? "11" : "10"}</h1>
                <p>Debian 13.8 · собственный шелл · {edition === "11" ? "плавный Fluent-стиль" : "классический плотный стиль"}</p>
              </div>
            </div>
            <div className="preview-tips">
              {TIPS.map((tip) => (
                <div className="preview-tip" key={tip.keys}>
                  <kbd>{tip.keys}</kbd>
                  <strong>{tip.title}</strong>
                  <span>{tip.text}</span>
                </div>
              ))}
            </div>
            <div className="preview-pinned-row">
              {snapshot.pinned.slice(0, 7).map((id) => {
                const app = snapshot.apps.find((entry) => entry.id === id);
                if (!app) return null;
                return (
                  <div className="preview-pinned" key={id}>
                    <AppIcon icon={app.icon} edition={edition} size={30} />
                    <span>{app.name}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <Taskbar snapshot={snapshot} command={command} />
      {resolvedOverlay === "start" && (
        <div className={`preview-overlay overlay-start overlay-ed-${edition}`}>
          <StartMenu snapshot={snapshot} command={command} focusSignal={0} />
        </div>
      )}
      {resolvedOverlay === "quicksettings" && (
        <div className="preview-overlay overlay-quicksettings">
          <QuickSettings snapshot={snapshot} command={command} />
        </div>
      )}
      {resolvedOverlay === "actioncenter" && (
        <div className="preview-overlay overlay-actioncenter">
          <ActionCenter snapshot={snapshot} command={command} />
        </div>
      )}
      {resolvedOverlay === "calendar" && (
        <div className="preview-overlay overlay-calendar">
          <CalendarFlyout snapshot={snapshot} command={command} />
        </div>
      )}
      {resolvedOverlay === "taskview" && (
        <div className="preview-overlay overlay-taskview">
          <TaskView snapshot={snapshot} command={command} />
        </div>
      )}
      {resolvedOverlay === "snap" && (
        <div className="preview-overlay overlay-snap">
          <SnapLayouts snapshot={snapshot} command={command} />
        </div>
      )}
      {resolvedOverlay === "run" && (
        <div className="preview-overlay overlay-run">
          <RunDialog snapshot={snapshot} command={command} focusSignal={0} />
        </div>
      )}
      {resolvedOverlay === "quicklink" && (
        <div className={`preview-overlay overlay-quicklink overlay-ed-${edition}`}>
          <QuickLink snapshot={snapshot} command={command} />
        </div>
      )}
      {resolvedOverlay === "toast" && showToast && (
        <div className="preview-overlay overlay-toast">
          <NotificationToast snapshot={snapshot} command={command} />
        </div>
      )}
    </div>
  );
}
