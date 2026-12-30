import type { AppEntry, ShellSnapshot, WindowInfo } from "../types";
import type { CommandFn } from "../types";
import { AppIcon, Glyph } from "../Icon";
import { useNow } from "../bridge";

const TIME_FORMAT = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const DATE_FORMAT = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
const FULL_DATE_FORMAT = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

type TaskbarItem =
  | { kind: "app"; key: string; app: AppEntry; pinned: true }
  | { kind: "window"; key: string; app: Pick<AppEntry, "id" | "name" | "icon">; win: WindowInfo; pinned: boolean };

export function Taskbar({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const { config, system } = snapshot;
  const edition = config.edition;
  const now = useNow();
  const pinnedSet = new Set(snapshot.pinned);
  const appMap = new Map(snapshot.apps.map((app) => [app.id, app]));
  const items: TaskbarItem[] = [];
  for (const id of snapshot.pinned) {
    const app = appMap.get(id);
    if (!app) continue;
    const appWindows = snapshot.windows.filter((win) => win.appId === id);
    if (appWindows.length === 0) {
      items.push({ kind: "app", key: `app:${id}`, app, pinned: true });
    } else {
      appWindows.forEach((win) => items.push({ kind: "window", key: `win:${win.id}`, app, win, pinned: true }));
    }
  }
  for (const win of snapshot.windows) {
    if (pinnedSet.has(win.appId)) continue;
    items.push({
      kind: "window",
      key: `win:${win.id}`,
      app: { id: win.appId, name: win.appName, icon: win.icon },
      win,
      pinned: false,
    });
  }

  const open = (name: string) => command({ type: "openSurface", name });
  const notificationCount = snapshot.notifications.length;
  const net = system.network;
  const vol = system.volume;
  const bat = system.battery;
  const bt = system.bluetooth;
  const wifiGlyph = net.connected && net.type !== "ethernet" && net.wifiEnabled ? "wifi" : net.available ? "network" : "wifiOff";
  const traySurface = "quicksettings";
  const bellSurface = edition === "11" ? "calendar" : "actioncenter";

  return (
    <div className={`taskbar taskbar-${edition}`} role="toolbar" aria-label="Панель задач">
      {edition === "11" && (
        <div className="tb-side tb-side-left" aria-hidden="true">
          {/* The left slot stays quiet, like the Windows 11 weather slot without fake data. */}
        </div>
      )}
      <div className="tb-main">
        <button
          type="button"
          className="tb-start"
          aria-label="Пуск"
          title="Пуск"
          onClick={() => open("start")}
        >
          <img src="./logo/winly-mark.svg" width={edition === "11" ? 27 : 23} height={edition === "11" ? 27 : 23} alt="" draggable={false} />
        </button>
        {edition === "10" ? (
          <button
            type="button"
            className="tb-searchbox"
            aria-label="Поиск"
            onClick={() => open("start")}
          >
            <Glyph name="search" size={17} />
            <span>Введите здесь текст для поиска</span>
          </button>
        ) : (
          <button
            type="button"
            className="tb-button tb-search-icon"
            aria-label="Поиск"
            title="Поиск"
            onClick={() => open("start")}
          >
            <Glyph name="search" size={21} />
          </button>
        )}
        <button
          type="button"
          className="tb-button tb-taskview"
          aria-label="Представление задач"
          title="Представление задач"
          onClick={() => open("taskview")}
        >
          <Glyph name="taskview" size={21} />
        </button>
        <div className="tb-apps" role="group" aria-label="Закреплённые и открытые приложения">
          {items.map((item) => {
            if (item.kind === "app") {
              return (
                <button
                  type="button"
                  className="tb-app tb-pinned"
                  key={item.key}
                  title={item.app.name}
                  aria-label={`Открыть ${item.app.name}`}
                  onClick={() => command({ type: "launchApp", id: item.app.id })}
                >
                  <AppIcon icon={item.app.icon} edition={edition} size={edition === "11" ? 30 : 26} />
                </button>
              );
            }
            const win = item.win;
            const showLabel = edition === "10" || win.active || !item.pinned;
            return (
              <button
                type="button"
                className={`tb-app tb-window${win.active ? " active" : ""}${item.pinned ? " tb-pinned" : ""}${showLabel ? " show-label" : ""}${win.minimized ? " minimized" : ""}`}
                key={item.key}
                title={`${win.title} — ${item.app.name}`}
                aria-label={win.title}
                onClick={() => command({ type: "toggleWindow", id: win.id })}
              >
                <span className="tb-app-icon-wrap">
                  <AppIcon icon={item.app.icon} edition={edition} size={edition === "11" ? 30 : 26} />
                </span>
                <span className="tb-label">{win.title}</span>
                <span className="tb-indicator" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
      <div className="tb-tray">
        {edition === "10" && (
          <button
            type="button"
            className="tray-button tray-chevron"
            aria-label="Скрытые значки"
            title={bt.available ? `Bluetooth ${bt.enabled ? "включён" : "выключен"}` : "Bluetooth недоступен"}
            disabled={!bt.available}
            onClick={() => command({ type: "setBluetooth", enabled: !bt.enabled })}
          >
            <Glyph name="chevronUp" size={16} />
          </button>
        )}
        <button
          type="button"
          className="tray-button tray-status"
          aria-label="Сеть"
          title={!net.available ? "NetworkManager недоступен" : net.connected ? `Подключено: ${net.connection}` : "Нет подключения"}
          onClick={() => open(traySurface)}
        >
          <Glyph name={wifiGlyph} size={19} />
        </button>
        <button
          type="button"
          className="tray-button tray-status"
          aria-label="Звук"
          title={vol.available ? `Громкость: ${vol.volume}%${vol.muted ? " (выключен)" : ""}` : "Аудиовыход не найден"}
          onClick={() => open(traySurface)}
        >
          <Glyph name={vol.muted || vol.volume === 0 ? "volumeMute" : "volume"} size={20} />
        </button>
        {bat.available && (
          <button
            type="button"
            className="tray-button tray-battery"
            aria-label={`Батарея ${bat.percent}%`}
            title={`Батарея: ${bat.percent}%${bat.charging ? ", зарядка" : ""}`}
            onClick={() => open(traySurface)}
          >
            <Glyph name="battery" size={22} />
            <span>{bat.percent}%</span>
          </button>
        )}
        <button
          type="button"
          className="tray-clock"
          title={FULL_DATE_FORMAT.format(now)}
          aria-label={`${TIME_FORMAT.format(now)}, ${DATE_FORMAT.format(now)}`}
          onClick={() => open("calendar")}
        >
          <span className="tray-time">{TIME_FORMAT.format(now)}</span>
          <span className="tray-date">{DATE_FORMAT.format(now)}</span>
        </button>
        <button
          type="button"
          className="tray-button tray-bell"
          aria-label={`Уведомления: ${notificationCount}`}
          title="Центр уведомлений"
          onClick={() => open(bellSurface)}
        >
          <Glyph name="bell" size={19} />
          {notificationCount > 0 && <span className="tray-badge">{notificationCount > 9 ? "9+" : notificationCount}</span>}
        </button>
        <button
          type="button"
          className="show-desktop"
          aria-label="Показать рабочий стол"
          title="Показать рабочий стол"
          onClick={() => command({ type: "toggleShowDesktop" })}
        />
      </div>
    </div>
  );
}
