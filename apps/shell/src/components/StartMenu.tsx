import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { AppEntry, CommandFn, ShellConfig, ShellSnapshot } from "../types";
import { AppIcon, Glyph } from "../Icon";
import { ContextMenu } from "./ContextMenu";

interface Props {
  snapshot: ShellSnapshot;
  command: CommandFn;
  focusSignal?: number;
}

const POWER_ITEMS = [
  { label: "Блокировка", action: "lock", icon: "lock" as const },
  { label: "Выход", action: "logout", icon: "signout" as const },
  { label: "Перезагрузка", action: "reboot", icon: "restart" as const },
  { label: "Завершение работы", action: "shutdown", icon: "shutdown" as const },
];

function firstLetter(name: string): string {
  const trimmed = name.trim();
  return (trimmed[0] || "#").toLocaleUpperCase("ru-RU");
}

function PowerPopover({
  command,
  onClose,
  onDone,
}: {
  command: CommandFn;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <div className="power-popover" role="menu" onPointerDown={(event) => event.stopPropagation()}>
      {POWER_ITEMS.map((item) => (
        <button
          type="button"
          role="menuitem"
          key={item.action}
          className="menu-row"
          onClick={async () => {
            await command({ type: "power", action: item.action });
            onDone();
          }}
        >
          <Glyph name={item.icon} size={17} />
          <span>{item.label}</span>
        </button>
      ))}
      <button type="button" className="menu-row subtle" onClick={onClose}>
        <Glyph name="back" size={17} />
        <span>Назад</span>
      </button>
    </div>
  );
}

function AppGrid({
  edition,
  apps,
  pinned,
  onLaunch,
  onMenu,
}: {
  edition: "11" | "10";
  apps: AppEntry[];
  pinned: string[];
  onLaunch: (app: AppEntry) => void;
  onMenu: (event: ReactMouseEvent, app: AppEntry) => void;
}) {
  return (
    <div className="start-app-grid" role="list">
      {apps.map((app) => (
        <div className="start-app-tile-wrap" key={app.id} role="listitem">
          <button
            type="button"
            className="start-app-tile"
            title={app.name}
            onClick={() => onLaunch(app)}
            onContextMenu={(event) => onMenu(event, app)}
          >
            <AppIcon icon={app.icon} edition={edition} size={32} />
            <span className="start-app-name">{app.name}</span>
          </button>
          <button
            type="button"
            className="tile-more"
            aria-label={`Действия с ${app.name}`}
            title={pinned.includes(app.id) ? "Открепить или открыть" : "Закрепить или открыть"}
            onClick={(event) => onMenu(event, app)}
          >
            <Glyph name="more" size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

function SearchResults({
  snapshot,
  query,
  command,
  close,
}: {
  snapshot: ShellSnapshot;
  query: string;
  command: CommandFn;
  close: () => void;
}) {
  const q = query.trim().toLocaleLowerCase("ru-RU");
  const edition = snapshot.config.edition;
  const matchingApps = snapshot.apps
    .filter((app) => `${app.name} ${app.genericName || ""}`.toLocaleLowerCase("ru-RU").includes(q))
    .slice(0, 8);
  const matchingWindows = snapshot.windows
    .filter((win) => `${win.title} ${win.appName}`.toLocaleLowerCase("ru-RU").includes(q))
    .slice(0, 5);
  const launchFirst = async () => {
    if (matchingApps.length) {
      await command({ type: "launchApp", id: matchingApps[0].id });
      close();
    } else if (matchingWindows.length) {
      await command({ type: "windowAction", id: matchingWindows[0].id, action: "activate" });
      close();
    } else {
      await command({ type: "openSettings", section: "store" });
      close();
    }
  };
  return (
    <div
      className="start-results"
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          launchFirst();
        }
      }}
    >
      {matchingApps.length > 0 && <div className="section-caption">Лучшее совпадение</div>}
      {matchingApps.length > 0 && (
        <button
          type="button"
          className="result-feature"
          onClick={async () => {
            await command({ type: "launchApp", id: matchingApps[0].id });
            close();
          }}
        >
          <AppIcon icon={matchingApps[0].icon} edition={edition} size={42} />
          <span>
            <strong>{matchingApps[0].name}</strong>
            <small>Приложение · нажмите Enter, чтобы открыть</small>
          </span>
        </button>
      )}
      {matchingApps.length > 1 && (
        <>
          <div className="section-caption">Приложения</div>
          <div className="result-list">
            {matchingApps.slice(1).map((app) => (
              <button
                type="button"
                className="result-row"
                key={app.id}
                onClick={async () => {
                  await command({ type: "launchApp", id: app.id });
                  close();
                }}
              >
                <AppIcon icon={app.icon} edition={edition} size={24} />
                <span>{app.name}</span>
                <small>{app.genericName}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {matchingWindows.length > 0 && (
        <>
          <div className="section-caption">Окна</div>
          <div className="result-list">
            {matchingWindows.map((win) => (
              <button
                type="button"
                className="result-row"
                key={win.id}
                onClick={async () => {
                  await command({ type: "windowAction", id: win.id, action: "activate" });
                  close();
                }}
              >
                <AppIcon icon={win.icon} edition={edition} size={24} />
                <span>{win.title}</span>
                <small>{win.appName}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {matchingApps.length === 0 && matchingWindows.length === 0 && (
        <div className="start-empty">
          <div className="empty-orb">
            <Glyph name="search" size={26} />
          </div>
          <strong>Ничего не найдено</strong>
          <span>Проверьте запрос или откройте Winly Store, чтобы установить приложение.</span>
          <button
            type="button"
            className="accent-button"
            onClick={async () => {
              await command({ type: "openSettings", section: "store" });
              close();
            }}
          >
            Открыть Winly Store
          </button>
        </div>
      )}
    </div>
  );
}

export function StartMenu({ snapshot, command, focusSignal = 0 }: Props) {
  const config: ShellConfig = snapshot.config;
  const edition = config.edition;
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [powerOpen, setPowerOpen] = useState(false);
  const [context, setContext] = useState<{ x: number; y: number; app: AppEntry } | null>(null);

  useEffect(() => {
    setPowerOpen(false);
    setContext(null);
  }, [config.edition]);

  useEffect(() => {
    if (focusSignal > 0) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [focusSignal]);

  const appById = useMemo(() => new Map(snapshot.apps.map((app) => [app.id, app])), [snapshot.apps]);
  const pinnedApps = useMemo(
    () => snapshot.pinned.map((id) => appById.get(id)).filter((app): app is AppEntry => Boolean(app)),
    [snapshot.pinned, appById],
  );
  const sortedApps = useMemo(
    () => [...snapshot.apps].sort((a, b) => a.name.localeCompare(b.name, "ru", { sensitivity: "base" })),
    [snapshot.apps],
  );
  const grouped = useMemo(() => {
    const groups: { letter: string; apps: AppEntry[] }[] = [];
    for (const app of sortedApps) {
      const letter = firstLetter(app.name);
      const last = groups[groups.length - 1];
      if (last && last.letter === letter) last.apps.push(app);
      else groups.push({ letter, apps: [app] });
    }
    return groups;
  }, [sortedApps]);

  const close = () => {
    command({ type: "hideSurface", name: "start" });
  };

  const launch = async (app: AppEntry) => {
    setContext(null);
    setPowerOpen(false);
    await command({ type: "launchApp", id: app.id });
    setQuery("");
  };

  const openAppMenu = (event: ReactMouseEvent, app: AppEntry) => {
    event.preventDefault();
    event.stopPropagation();
    const x = Math.min(event.clientX, Math.max(12, window.innerWidth - 268));
    const y = Math.min(event.clientY, Math.max(12, window.innerHeight - 130));
    setContext({ x, y, app });
  };

  const recommend = (snapshot.windows.length
    ? snapshot.windows.slice(0, 4).map((win) => ({ key: win.id, app: appById.get(win.appId), title: win.title, subtitle: win.appName, winId: win.id }))
    : pinnedApps.slice(0, 4).map((app) => ({ key: app.id, app, title: app.name, subtitle: app.genericName || "Приложение", winId: null }))
  ).slice(0, 4);

  if (edition === "10") {
    return (
      <div className="start-menu start-win10" role="dialog" aria-label="Меню Пуск">
        <div className="start10-rail">
          <button
            type="button"
            className="rail-button"
            title={showAll ? "Скрыть полный список" : "Показать все приложения"}
            aria-label="Все приложения"
            onClick={() => setShowAll((value) => !value)}
          >
            <Glyph name="apps" size={18} />
          </button>
          <div className="rail-spacer" />
          <button type="button" className="rail-button" title="Учётная запись" aria-label="Учётная запись" onClick={async () => { await command({ type: "openSettings", section: "account" }); close(); }}>
            <Glyph name="user" size={18} />
          </button>
          <button type="button" className="rail-button" title="Документы" aria-label="Документы" onClick={() => { command({ type: "launchPath", path: `${snapshot.user.home}/Documents` }); close(); }}>
            <Glyph name="folder" size={18} />
          </button>
          <button type="button" className="rail-button" title="Изображения" aria-label="Изображения" onClick={() => { command({ type: "launchPath", path: `${snapshot.user.home}/Pictures` }); close(); }}>
            <Glyph name="monitor" size={18} />
          </button>
          <button type="button" className="rail-button" title="Параметры" aria-label="Параметры" onClick={async () => { await command({ type: "openSettings" }); close(); }}>
            <Glyph name="settings" size={18} />
          </button>
          <button type="button" className="rail-button" title="Питание" aria-label="Питание" onClick={() => setPowerOpen((value) => !value)}>
            <Glyph name="power" size={18} />
          </button>
        </div>
        <div className="start10-apps">
          <div className="start10-list-head">{showAll ? "Все приложения" : "Недавние и закреплённые"}</div>
          <div className="start10-app-list">
            {!showAll && (
              <div className="start10-group">
                <div className="start10-letter">Закреплено</div>
                {pinnedApps.map((app) => (
                  <button type="button" className="start10-row" key={app.id} onClick={() => launch(app)} onContextMenu={(event) => openAppMenu(event, app)}>
                    <AppIcon icon={app.icon} edition="10" size={24} />
                    <span>{app.name}</span>
                  </button>
                ))}
              </div>
            )}
            {grouped.map((group) => (
              <div className="start10-group" key={group.letter}>
                <div className="start10-letter">{group.letter}</div>
                {group.apps.map((app) => (
                  <button type="button" className="start10-row" key={app.id} onClick={() => launch(app)} onContextMenu={(event) => openAppMenu(event, app)}>
                    <AppIcon icon={app.icon} edition="10" size={24} />
                    <span>{app.name}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="start10-tiles" aria-label="Плитки">
          {sortedApps.slice(0, 12).map((app, index) => (
            <button
              type="button"
              className={`live-tile tile-tone-${index % 6} ${index === 0 || index === 3 ? "live-tile-wide" : ""}`}
              key={app.id}
              onClick={() => launch(app)}
              onContextMenu={(event) => openAppMenu(event, app)}
              title={app.name}
            >
              <AppIcon icon={app.icon} edition="10" size={index === 0 ? 46 : 34} />
              <span className="live-tile-name">{app.name}</span>
              {index === 0 && <small>{app.genericName || "Открыть приложение"}</small>}
            </button>
          ))}
        </div>
        {powerOpen && <PowerPopover command={command} onClose={() => setPowerOpen(false)} onDone={() => { setPowerOpen(false); close(); }} />}
        {context && (
          <ContextMenu
            x={context.x}
            y={context.y}
            items={[
              {
                label: snapshot.pinned.includes(context.app.id) ? "Открепить от панели задач" : "Закрепить на панели задач",
                icon: snapshot.pinned.includes(context.app.id) ? "unpin" : "pin",
                onClick: () => command({ type: "togglePin", id: context.app.id }),
              },
              { label: "Открыть", icon: "play", onClick: () => launch(context.app) },
            ]}
            onClose={() => setContext(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="start-menu start-win11" role="dialog" aria-label="Меню Пуск">
      <div className="start-search">
        <Glyph name="search" size={18} />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              if (query) setQuery("");
              else close();
            }
          }}
          placeholder="Поиск приложений, файлов и окон"
          aria-label="Поиск в меню Пуск"
          spellCheck={false}
          autoComplete="off"
        />
        {query && (
          <button type="button" className="search-clear" aria-label="Очистить поиск" onClick={() => setQuery("")}>
            <Glyph name="close" size={14} />
          </button>
        )}
      </div>
      {query.trim() ? (
        <SearchResults snapshot={snapshot} query={query} command={command} close={close} />
      ) : (
        <div className="start-scroll">
          <div className="start-section-head">
            <span>{showAll ? "Все приложения" : "Закреплено"}</span>
            <button type="button" className="text-button" onClick={() => setShowAll((value) => !value)}>
              {showAll ? "Назад" : "Все приложения"}
              <Glyph name={showAll ? "back" : "chevronRight"} size={15} />
            </button>
          </div>
          {showAll ? (
            <div className="all-apps-list">
              {grouped.map((group) => (
                <div className="all-apps-group" key={group.letter}>
                  <div className="all-apps-letter">{group.letter}</div>
                  {group.apps.map((app) => (
                    <div className="all-apps-row-wrap" key={app.id}>
                      <button
                        type="button"
                        className="all-apps-row"
                        onClick={() => launch(app)}
                        onContextMenu={(event) => openAppMenu(event, app)}
                      >
                        <AppIcon icon={app.icon} edition="11" size={26} />
                        <span>{app.name}</span>
                        {snapshot.pinned.includes(app.id) && <span className="pinned-dot" title="Закреплено" />}
                      </button>
                      <button type="button" className="tile-more always" aria-label={`Действия с ${app.name}`} onClick={(event) => openAppMenu(event, app)}>
                        <Glyph name="more" size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <>
              <AppGrid edition="11" apps={pinnedApps} pinned={snapshot.pinned} onLaunch={launch} onMenu={openAppMenu} />
              <div className="start-section-head recommended-head">
                <span>Рекомендуем</span>
              </div>
              <div className="recommended-grid">
                {recommend.map((item) => {
                  const app = item.app;
                  if (!app) return null;
                  return (
                    <button
                      type="button"
                      className="recommended-item"
                      key={item.key}
                      onClick={async () => {
                        if (item.winId) await command({ type: "windowAction", id: item.winId, action: "activate" });
                        else await launch(app);
                        close();
                      }}
                    >
                      <AppIcon icon={app.icon} edition="11" size={30} />
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.subtitle}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
      <div className="start-footer">
        <button
          type="button"
          className="start-user"
          onClick={async () => {
            await command({ type: "openSettings", section: "account" });
            close();
          }}
        >
          <span className="avatar">{snapshot.user.name.slice(0, 1).toUpperCase()}</span>
          <span>{snapshot.user.name}</span>
        </button>
        <button type="button" className="start-power" aria-label="Питание" title="Питание" onClick={() => setPowerOpen((value) => !value)}>
          <Glyph name="power" size={18} />
        </button>
      </div>
      {powerOpen && <PowerPopover command={command} onClose={() => setPowerOpen(false)} onDone={() => { setPowerOpen(false); close(); }} />}
      {context && (
        <ContextMenu
          x={context.x}
          y={context.y}
          items={[
            {
              label: snapshot.pinned.includes(context.app.id) ? "Открепить от панели задач" : "Закрепить на панели задач",
              icon: snapshot.pinned.includes(context.app.id) ? "unpin" : "pin",
              onClick: () => command({ type: "togglePin", id: context.app.id }),
            },
            { label: "Открыть", icon: "play", onClick: () => launch(context.app) },
          ]}
          onClose={() => setContext(null)}
        />
      )}
    </div>
  );
}
