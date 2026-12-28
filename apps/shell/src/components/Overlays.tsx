import type { CommandFn, ShellSnapshot } from "../types";
import { AppIcon, Glyph } from "../Icon";

export function TaskView({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const edition = snapshot.config.edition;
  const close = () => command({ type: "hideSurface", name: "taskview" });
  return (
    <div className="overlay-surface taskview-overlay" role="dialog" aria-label="Представление задач">
      <div className="taskview-header">
        <strong>Представление задач</strong>
        <span>{snapshot.windows.length ? `${snapshot.windows.length} откр.` : "Нет открытых окон"}</span>
      </div>
      {snapshot.windows.length === 0 ? (
        <div className="taskview-empty">
          <div className="empty-orb"><Glyph name="taskview" size={30} /></div>
          <strong>Открытых окон пока нет</strong>
          <span>Запустите приложение из меню «Пуск» или нажмите Win+E, чтобы открыть Проводник.</span>
          <button type="button" className="accent-button" onClick={() => command({ type: "launchApp", id: "org.kde.dolphin" })}>
            Открыть Проводник
          </button>
        </div>
      ) : (
        <div className="taskview-grid">
          {snapshot.windows.map((win) => (
            <button
              type="button"
              key={win.id}
              className={`taskview-card${win.active ? " active" : ""}`}
              title={win.title}
              onClick={async () => {
                await command({ type: "windowAction", id: win.id, action: "activate" });
                close();
              }}
            >
              <div className={`taskview-thumb thumb-ed-${edition}`}>
                <div className="thumb-titlebar">
                  <AppIcon icon={win.icon} edition={edition} size={16} />
                  <span>{win.appName}</span>
                  <i /><i /><i />
                </div>
                <div className="thumb-body">
                  <div className="thumb-sidebar" />
                  <div className="thumb-lines">
                    <span /><span /><span /><span />
                  </div>
                </div>
              </div>
              <div className="taskview-card-caption">
                <AppIcon icon={win.icon} edition={edition} size={22} />
                <span>
                  <strong>{win.title}</strong>
                  <small>{win.appName}</small>
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
      <div className="taskview-hint"><kbd>Esc</kbd><span>закрыть представление задач</span></div>
    </div>
  );
}

const SNAP_LAYOUTS: { id: string; title: string; zones: { mode: string; label: string; className: string }[] }[] = [
  {
    id: "halves",
    title: "Две колонки",
    zones: [
      { mode: "left", label: "Левая половина", className: "zone-left" },
      { mode: "right", label: "Правая половина", className: "zone-right" },
    ],
  },
  {
    id: "quarters",
    title: "Четыре зоны",
    zones: [
      { mode: "top-left", label: "Сверху слева", className: "zone-tl" },
      { mode: "top-right", label: "Сверху справа", className: "zone-tr" },
      { mode: "bottom-left", label: "Снизу слева", className: "zone-bl" },
      { mode: "bottom-right", label: "Снизу справа", className: "zone-br" },
    ],
  },
  {
    id: "wide-left",
    title: "Акцент слева",
    zones: [
      { mode: "wide-left", label: "Широкая левая область", className: "zone-left" },
      { mode: "narrow-right", label: "Узкая правая область", className: "zone-right" },
    ],
  },
  {
    id: "wide-right",
    title: "Акцент справа",
    zones: [
      { mode: "narrow-left", label: "Узкая левая область", className: "zone-left" },
      { mode: "wide-right", label: "Широкая правая область", className: "zone-right" },
    ],
  },
];

const SNAP_MODE_LABELS: Record<string, string> = {
  left: "слева",
  right: "справа",
  "top-left": "сверху слева",
  "top-right": "сверху справа",
  "bottom-left": "снизу слева",
  "bottom-right": "снизу справа",
  "wide-left": "широко слева",
  "narrow-right": "узко справа",
  "narrow-left": "узко слева",
  "wide-right": "широко справа",
};

export function SnapLayouts({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const active = snapshot.windows.find((win) => win.active);
  const edition = snapshot.config.edition;
  if (!active) {
    return (
      <div className="flyout-panel snap-layouts empty" role="dialog" aria-label="Макеты прикрепления">
        <div className="empty-orb"><Glyph name="apps" size={26} /></div>
        <strong>Выберите окно для прикрепления</strong>
        <span>Активируйте окно и снова нажмите Win+Z.</span>
        <button type="button" className="secondary-button" onClick={() => command({ type: "hideSurface", name: "snap" })}>Закрыть</button>
      </div>
    );
  }
  return (
    <div className="flyout-panel snap-layouts" role="dialog" aria-label={`Макеты прикрепления для ${active.title}`}>
      <div className="snap-head">
        <AppIcon icon={active.icon} edition={edition} size={22} />
        <div>
          <strong>{active.title}</strong>
          <span>Выберите область на экране</span>
        </div>
      </div>
      <div className="snap-grid">
        {SNAP_LAYOUTS.map((layout) => (
          <div className="snap-card" key={layout.id}>
            <div className={`snap-diagram snap-${layout.id}`}>
              {layout.zones.map((zone) => (
                <button
                  type="button"
                  key={zone.mode}
                  className={`snap-zone ${zone.className}`}
                  aria-label={`${zone.label} — ${SNAP_MODE_LABELS[zone.mode] || zone.mode}`}
                  title={zone.label}
                  onClick={() => command({ type: "snapWindow", mode: zone.mode })}
                >
                  <span />
                </button>
              ))}
            </div>
            <div className="snap-card-title">{layout.title}</div>
          </div>
        ))}
      </div>
      <div className="snap-foot">Щёлкните по области — окно займёт её место</div>
    </div>
  );
}
