import { useEffect, useRef, useState } from "react";
import type { CommandFn, ShellNotification, ShellSnapshot } from "../types";
import { AppIcon, Glyph, type GlyphName } from "../Icon";
import { useNow } from "../bridge";

function formatClock(timestamp: number): string {
  return new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(new Date(timestamp));
}

function formatRelative(timestamp: number, now: Date): string {
  const diff = Math.max(0, now.getTime() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "сейчас";
  if (minutes < 60) return `${minutes} мин назад`;
  return formatClock(timestamp);
}

function QuickTiles({ snapshot, command, onNavigate }: { snapshot: ShellSnapshot; command: CommandFn; onNavigate?: () => void }) {
  const { volume, network, bluetooth } = snapshot.system;
  return (
    <div className="quick-tiles">
      <button
        type="button"
        className={`quick-tile${network.wifiEnabled ? " active" : ""}`}
        disabled={!network.available}
        aria-pressed={network.wifiEnabled}
        title={network.available ? "Включить или выключить Wi-Fi" : "NetworkManager недоступен"}
        onClick={() => command({ type: "setWifi", enabled: !network.wifiEnabled })}
      >
        <span className="quick-tile-icon"><Glyph name={network.wifiEnabled ? "wifi" : "wifiOff"} size={19} /></span>
        <span>
          <strong>Wi-Fi</strong>
          <small>{!network.available ? "Недоступен" : network.wifiEnabled ? network.connection || "Включён" : "Выключен"}</small>
        </span>
      </button>
      <button
        type="button"
        className={`quick-tile${bluetooth.available && bluetooth.enabled ? " active" : ""}`}
        disabled={!bluetooth.available}
        aria-pressed={bluetooth.enabled}
        title={bluetooth.available ? "Включить или выключить Bluetooth" : "Bluetooth-адаптер не найден"}
        onClick={() => command({ type: "setBluetooth", enabled: !bluetooth.enabled })}
      >
        <span className="quick-tile-icon"><Glyph name="bluetooth" size={19} /></span>
        <span>
          <strong>Bluetooth</strong>
          <small>{!bluetooth.available ? "Не найден" : bluetooth.enabled ? "Включён" : "Выключен"}</small>
        </span>
      </button>
      <button
        type="button"
        className={`quick-tile${volume.available && volume.muted ? " active" : ""}`}
        disabled={!volume.available}
        aria-pressed={volume.muted}
        title={volume.available ? "Выключить или включить звук" : "Аудиовыход не найден"}
        onClick={() => command({ type: "toggleMute" })}
      >
        <span className="quick-tile-icon"><Glyph name={volume.muted ? "volumeMute" : "volume"} size={19} /></span>
        <span>
          <strong>Звук</strong>
          <small>{!volume.available ? "Нет выхода" : volume.muted ? "Выключен" : `${volume.volume}%`}</small>
        </span>
      </button>
      <button
        type="button"
        className="quick-tile"
        title="Открыть Winly Settings"
        onClick={async () => {
          onNavigate?.();
          await command({ type: "openSettings" });
        }}
      >
        <span className="quick-tile-icon"><Glyph name="settings" size={19} /></span>
        <span>
          <strong>Параметры</strong>
          <small>Все настройки</small>
        </span>
      </button>
    </div>
  );
}

export function QuickSettings({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const { volume, network } = snapshot.system;
  const close = () => command({ type: "hideSurface", name: "quicksettings" });
  return (
    <div className="flyout-panel quick-settings" role="dialog" aria-label="Быстрые настройки">
      <QuickTiles snapshot={snapshot} command={command} onNavigate={close} />
      <div className="qs-slider-row">
        <Glyph name={volume.muted || volume.volume === 0 ? "volumeMute" : "volume"} size={18} />
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={volume.volume}
          disabled={!volume.available}
          aria-label="Громкость"
          onChange={(event) => command({ type: "setVolume", value: Number(event.target.value) })}
        />
        <span className="qs-volume-value">{volume.volume}%</span>
      </div>
      <div className="qs-footer">
        <span className="qs-network-name">
          {network.available ? (network.connected ? network.connection || "Подключено" : "Нет подключения") : "NetworkManager недоступен"}
        </span>
        <button type="button" className="icon-button" aria-label="Открыть параметры сети" title="Сеть и Интернет" onClick={async () => { close(); await command({ type: "openSettings", section: "network" }); }}>
          <Glyph name="network" size={17} />
        </button>
      </div>
    </div>
  );
}

function NotificationCard({
  item,
  now,
  onDismiss,
  compact = false,
}: {
  item: ShellNotification;
  now: Date;
  onDismiss: (id: number) => void;
  compact?: boolean;
}) {
  return (
    <div className={`notification-card${compact ? " compact" : ""}`}>
      <div className="notification-app-icon">
        <Glyph name="bell" size={16} />
      </div>
      <div className="notification-copy">
        <div className="notification-meta">
          <span>{item.appName}</span>
          <small>{formatRelative(item.timestamp, now)}</small>
        </div>
        <strong>{item.summary}</strong>
        {item.body && <p>{item.body}</p>}
      </div>
      <button type="button" className="notification-dismiss" aria-label="Закрыть уведомление" title="Закрыть" onClick={() => onDismiss(item.id)}>
        <Glyph name="close" size={13} />
      </button>
    </div>
  );
}

export function ActionCenter({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const now = useNow(30000);
  const items = snapshot.notifications;
  const close = () => command({ type: "hideSurface", name: "actioncenter" });
  return (
    <div className="flyout-panel action-center" role="dialog" aria-label="Центр уведомлений">
      <div className="action-center-head">
        <span>Центр уведомлений</span>
        <button
          type="button"
          className="text-button"
          disabled={items.length === 0}
          onClick={() => command({ type: "clearNotifications" })}
        >
          Очистить всё
        </button>
      </div>
      <div className="notification-list">
        {items.length === 0 ? (
          <div className="notifications-empty">
            <div className="empty-orb"><Glyph name="bell" size={26} /></div>
            <strong>Новых уведомлений нет</strong>
            <span>Здесь появятся уведомления приложений и Winly.</span>
          </div>
        ) : (
          items.map((item) => (
            <NotificationCard
              key={`${item.id}-${item.timestamp}`}
              item={item}
              now={now}
              onDismiss={(id) => command({ type: "dismissNotification", id })}
            />
          ))
        )}
      </div>
      <div className="action-center-quick">
        <QuickTiles snapshot={snapshot} command={command} onNavigate={close} />
        <button type="button" className="action-settings-link" onClick={async () => { close(); await command({ type: "openSettings" }); }}>
          <Glyph name="settings" size={16} />
          <span>Все параметры</span>
        </button>
      </div>
    </div>
  );
}

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const MONTH_FORMAT = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" });
const FULL_TIME = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const FULL_DATE = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" });

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function CalendarFlyout({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const now = useNow();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [viewDate, setViewDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const items = snapshot.notifications;
  const leading = (new Date(viewDate.getFullYear(), viewDate.getMonth(), 1).getDay() + 6) % 7;
  const daysInMonth = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < leading; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  const moveMonth = (delta: number) => setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  return (
    <div className="flyout-panel calendar-flyout" role="dialog" aria-label="Календарь и уведомления">
      <div className="calendar-now">
        <div className="calendar-time">{FULL_TIME.format(now)}</div>
        <div className="calendar-date">{FULL_DATE.format(now)}</div>
      </div>
      <div className="calendar-head">
        <strong className="calendar-month">{MONTH_FORMAT.format(viewDate)}</strong>
        <div className="calendar-nav">
          <button type="button" className="icon-button" aria-label="Предыдущий месяц" title="Предыдущий месяц" onClick={() => moveMonth(-1)}>
            <Glyph name="back" size={16} />
          </button>
          <button type="button" className="icon-button" aria-label="Следующий месяц" title="Следующий месяц" onClick={() => moveMonth(1)}>
            <Glyph name="chevronRight" size={16} />
          </button>
        </div>
      </div>
      <div className="calendar-weekdays">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="calendar-grid">
        {cells.map((day, index) => {
          if (day === null) return <span key={`blank-${index}`} className="calendar-cell blank" />;
          const date = new Date(viewDate.getFullYear(), viewDate.getMonth(), day);
          const isToday = sameDay(date, today);
          const isSelected = sameDay(date, selectedDate);
          return (
            <button
              type="button"
              key={`${viewDate.getMonth()}-${day}`}
              className={`calendar-cell${isToday ? " today" : ""}${isSelected ? " selected" : ""}`}
              aria-label={date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}
              aria-pressed={isSelected}
              onClick={() => setSelectedDate(date)}
            >
              {day}
            </button>
          );
        })}
      </div>
      <div className="calendar-notifications-head">
        <span>Уведомления</span>
        {items.length > 0 && (
          <button type="button" className="text-button" onClick={() => command({ type: "clearNotifications" })}>Очистить</button>
        )}
      </div>
      <div className="calendar-notifications">
        {items.length === 0 ? (
          <div className="calendar-no-notifications">Новых уведомлений нет</div>
        ) : (
          items.slice(0, 3).map((item) => (
            <NotificationCard
              key={`${item.id}-${item.timestamp}`}
              item={item}
              now={now}
              compact
              onDismiss={(id) => command({ type: "dismissNotification", id })}
            />
          ))
        )}
      </div>
    </div>
  );
}

export function RunDialog({
  snapshot,
  command,
  focusSignal = 0,
}: {
  snapshot: ShellSnapshot;
  command: CommandFn;
  focusSignal?: number;
}) {
  const edition = snapshot.config.edition;
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => command({ type: "hideSurface", name: "run" });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [focusSignal]);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await command({ type: "run", text: value });
    setBusy(false);
    if (!result.ok) {
      setError(result.error || "Не удалось выполнить команду");
      const audio = new Audio(`./sounds/error-${edition}.wav`);
      audio.volume = 0.5;
      audio.play().catch(() => {});
      inputRef.current?.focus();
    }
  };
  return (
    <div className={`flyout-panel run-dialog ed-${edition}`} role="dialog" aria-label="Выполнить">
      <div className="run-head">
        <div className="run-icon"><Glyph name="run" size={22} /></div>
        <div>
          <strong>Выполнить</strong>
          <p>Введите команду, путь или URL — Winly откроет это в вашей учётной записи.</p>
        </div>
      </div>
      <div className="run-input-row">
        <label htmlFor="winly-run-input">Открыть:</label>
        <input
          id="winly-run-input"
          ref={inputRef}
          type="text"
          value={value}
          placeholder="Например, winly-settings или https://..."
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
            if (event.key === "Escape") close();
          }}
        />
      </div>
      {error && <div className="run-error" role="alert">{error}</div>}
      <div className="dialog-actions">
        <button type="button" className="secondary-button" onClick={close}>Отмена</button>
        <button type="button" className="accent-button" disabled={busy || !value.trim()} onClick={submit}>ОК</button>
      </div>
    </div>
  );
}

const QUICK_LINK_ITEMS: { label: string; icon: GlyphName; action: "terminal" | "home" | "settings" | "components" | "network" | "power" | "account" | "lock" | "logout" | "reboot" | "shutdown" }[] = [
  { label: "Терминал", icon: "terminal", action: "terminal" },
  { label: "Проводник", icon: "folder", action: "home" },
  { label: "Параметры", icon: "settings", action: "settings" },
  { label: "Приложения и компоненты", icon: "apps", action: "components" },
  { label: "Сеть и Интернет", icon: "network", action: "network" },
  { label: "Электропитание", icon: "power", action: "power" },
  { label: "Учётная запись", icon: "user", action: "account" },
  { label: "Блокировка", icon: "lock", action: "lock" },
  { label: "Выход", icon: "signout", action: "logout" },
  { label: "Перезагрузка", icon: "restart", action: "reboot" },
  { label: "Завершение работы", icon: "shutdown", action: "shutdown" },
];

export function QuickLink({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const home = snapshot.user.home;
  const run = async (action: (typeof QUICK_LINK_ITEMS)[number]["action"]) => {
    switch (action) {
      case "terminal":
        await command({ type: "launchApp", id: "winly-terminal" });
        break;
      case "home":
        await command({ type: "launchPath", path: home });
        break;
      case "settings":
      case "components":
      case "network":
      case "power":
      case "account":
        await command({ type: "openSettings", section: action === "settings" ? "" : action });
        break;
      default:
        await command({ type: "power", action });
        break;
    }
    await command({ type: "hideSurface", name: "quicklink" });
  };
  return (
    <div className="flyout-panel quick-link" role="menu" aria-label="Быстрые ссылки">
      {QUICK_LINK_ITEMS.map((item, index) => (
        <div key={item.action}>
          {(index === 0 || index === 7) && <div className="menu-divider" />}
          <button type="button" className="menu-row" role="menuitem" onClick={() => run(item.action)}>
            <Glyph name={item.icon} size={18} />
            <span>{item.label}</span>
          </button>
        </div>
      ))}
    </div>
  );
}

export function NotificationToast({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const now = useNow(30000);
  const item = snapshot.notifications[0];
  const playedRef = useRef("");
  useEffect(() => {
    if (!item) return;
    const key = `${item.id}:${item.timestamp}`;
    if (playedRef.current === key) return;
    playedRef.current = key;
    const audio = new Audio(`./sounds/notification-${snapshot.config.edition}.wav`);
    audio.volume = 0.7;
    audio.play().catch(() => {});
  }, [item, snapshot.config.edition]);
  if (!item) return null;
  return (
    <div className="flyout-panel notification-toast" role="status" aria-live="polite">
      <div className="toast-icon"><Glyph name="bell" size={20} /></div>
      <div className="toast-copy">
        <div className="notification-meta"><span>{item.appName}</span><small>{formatRelative(item.timestamp, now)}</small></div>
        <strong>{item.summary}</strong>
        {item.body && <p>{item.body}</p>}
      </div>
      <button type="button" className="notification-dismiss" aria-label="Закрыть уведомление" title="Закрыть" onClick={() => command({ type: "dismissNotification", id: item.id })}>
        <Glyph name="close" size={14} />
      </button>
    </div>
  );
}
