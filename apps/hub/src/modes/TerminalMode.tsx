import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import "@xterm/xterm/css/xterm.css";
import "../terminal.css";
import { call, errorText } from "../bridge";
import { Glyph } from "../Icon";
import type { ModeProps } from "../mode-props";
import type { HistoryItem, TerminalHistory } from "../types";
import { normalizeAccent, TerminalPane, type TerminalPaneHandle } from "./TerminalPane";

const FAVORITES_KEY = "winly.terminal.favorites";
const RELOAD_AFTER_RUN_MS = 1700;
const CLEAR_CONFIRM_MS = 4000;
const TIME_TICK_MS = 30000;
const DEFAULT_TAB_TITLE = "bash";
const DEFAULT_COLS = 80;
const DEFAULT_ROWS = 24;
const SEARCH_QUERY_MAX = 48;
const FAVORITES_SEED_COUNT = 3;

interface TerminalTab {
  key: string;
  title: string;
}

interface TabsState {
  tabs: TerminalTab[];
  activeKey: string;
}

interface Dims {
  cols: number;
  rows: number;
}

type SortMode = "frequent" | "recent";

const countFormatter = new Intl.NumberFormat("ru-RU");
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

/* ------------------------------------------------------------------ */
/*  Чистые помощники панели «Память команд»                            */
/* ------------------------------------------------------------------ */

/** lastUsed из бэкенда — миллисекунды; на случай секунд приводим к мс. */
function normalizeTimestamp(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value < 1e11 ? value * 1000 : value;
}

function pluralRu(value: number, forms: [string, string, string]): string {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

function formatDayMonth(date: Date, withYear: boolean): string {
  const base = `${date.getDate()} ${MONTHS_SHORT[date.getMonth()] ?? ""}`.trim();
  return withYear ? `${base} ${date.getFullYear()}` : base;
}

/** «только что», «4 мин назад», «2 ч назад», «вчера», «3 дня назад», «12 дек». */
function formatRelativeTime(lastUsed: number, now: number): string {
  const timestamp = normalizeTimestamp(lastUsed);
  if (timestamp <= 0) return "давно";
  const diff = Math.max(0, now - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "только что";
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const startOfDay = new Date(timestamp);
  startOfDay.setHours(0, 0, 0, 0);
  const days = Math.round((startOfToday.getTime() - startOfDay.getTime()) / 86400000);
  if (days <= 1) return "вчера";
  if (days < 7) return `${days} ${pluralRu(days, ["день", "дня", "дней"])} назад`;
  const date = new Date(timestamp);
  return formatDayMonth(date, date.getFullYear() !== new Date(now).getFullYear());
}

function formatAbsoluteTime(lastUsed: number): string {
  const timestamp = normalizeTimestamp(lastUsed);
  if (timestamp <= 0) return "Время последнего запуска неизвестно";
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString("ru-RU");
  }
}

/** /home/dmitry/Projects/winly → ~/Projects/winly */
function shortenCwd(cwd: string, home: string): string {
  const path = (cwd || "").trim();
  if (!path) return "";
  const homePath = (home || "").replace(/\/+$/, "");
  if (homePath) {
    if (path === homePath) return "~";
    if (path.startsWith(homePath + "/")) return "~" + path.slice(homePath.length);
    return path;
  }
  // Запасной вариант, если домашний каталог не передан из bootstrap.
  const homeMatch = /^\/home\/[^/]+(\/.*)?$/.exec(path);
  if (homeMatch) return "~" + (homeMatch[1] || "");
  const rootMatch = /^\/root(\/.*)?$/.exec(path);
  if (rootMatch) return "~" + (rootMatch[1] || "");
  return path;
}

function byFrequency(a: HistoryItem, b: HistoryItem): number {
  return b.count - a.count || b.lastUsed - a.lastUsed || a.command.localeCompare(b.command);
}

function byRecent(a: HistoryItem, b: HistoryItem): number {
  return b.lastUsed - a.lastUsed || b.count - a.count || a.command.localeCompare(b.command);
}

function sanitizeItems(raw: HistoryItem[]): HistoryItem[] {
  const result: HistoryItem[] = [];
  for (const item of raw) {
    if (!item || typeof item.command !== "string") continue;
    const command = item.command.trim();
    if (!command) continue;
    result.push({
      command,
      count: Number.isFinite(item.count) && item.count > 0 ? Math.floor(item.count) : 0,
      lastUsed: Number.isFinite(item.lastUsed) ? item.lastUsed : 0,
      cwd: typeof item.cwd === "string" ? item.cwd : "",
    });
  }
  return result;
}

function readStoredFavorites(): string[] | null {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const value of parsed) {
      if (typeof value === "string" && value.length > 0 && !seen.has(value)) {
        seen.add(value);
        result.push(value);
      }
    }
    return result;
  } catch {
    return null;
  }
}

function writeStoredFavorites(favorites: Set<string>): void {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]));
  } catch {
    // localStorage может быть недоступен — избранное останется в памяти до конца сеанса.
  }
}

/* ------------------------------------------------------------------ */
/*  Панель «Память команд»                                             */
/* ------------------------------------------------------------------ */

interface CommandMemoryProps {
  home: string;
  /** Увеличивается после запуска команды, чтобы перечитать историю. */
  refreshSignal: number;
  onInsert: (command: string) => void;
  onRun: (command: string) => void;
}

function CommandMemory({ home, refreshSignal, onInsert, onRun }: CommandMemoryProps) {
  const [history, setHistory] = useState<TerminalHistory>({ items: [], total: 0, unique: 0 });
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("frequent");
  const [favorites, setFavorites] = useState<Set<string>>(() => new Set(readStoredFavorites() ?? []));
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const requestRef = useRef(0);
  const aliveRef = useRef(true);
  const favoritesSeededRef = useRef(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      requestRef.current += 1;
    };
  }, []);

  // Освежаем относительное время («4 мин назад») без перезагрузки истории.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TIME_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  // Двухшаговое подтверждение очистки: второй клик — в течение 4 секунд.
  useEffect(() => {
    if (!confirmClear) return;
    const timer = window.setTimeout(() => setConfirmClear(false), CLEAR_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  const loadHistory = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const data = await call<TerminalHistory>("terminal_history");
      if (!aliveRef.current || requestId !== requestRef.current) return;
      if (!data || !Array.isArray(data.items)) throw new Error("История команд вернула неожиданный формат");
      const items = sanitizeItems(data.items);
      const total =
        typeof data.total === "number" && Number.isFinite(data.total)
          ? data.total
          : items.reduce((sum, item) => sum + item.count, 0);
      const unique =
        typeof data.unique === "number" && Number.isFinite(data.unique) ? data.unique : items.length;

      setHistory({ items, total, unique });
      setError(null);
      setLoaded(true);

      // Первый успешный ответ: если избранного ещё нет в localStorage — предвыбираем топ-3 по частоте.
      if (!favoritesSeededRef.current) {
        const stored = readStoredFavorites();
        if (stored !== null) {
          favoritesSeededRef.current = true;
          setFavorites(new Set(stored));
        } else if (items.length > 0) {
          favoritesSeededRef.current = true;
          const top = [...items].sort(byFrequency).slice(0, FAVORITES_SEED_COUNT).map((item) => item.command);
          const seeded = new Set(top);
          setFavorites(seeded);
          writeStoredFavorites(seeded);
        }
      }
    } catch (err) {
      if (!aliveRef.current || requestId !== requestRef.current) return;
      setError(errorText(err));
    } finally {
      if (aliveRef.current && requestId === requestRef.current) setLoading(false);
    }
  }, []);

  // Первичная загрузка и перезагрузка после запуска команды.
  useEffect(() => {
    void loadHistory();
  }, [loadHistory, refreshSignal]);

  const items = history.items;
  const hasItems = items.length > 0;
  const trimmedQuery = query.trim();

  // Ранг — устойчивое место команды по частоте (не зависит от избранного и текущей сортировки).
  const ranks = useMemo(() => {
    const map = new Map<string, number>();
    [...items].sort(byFrequency).forEach((item, index) => map.set(item.command, index + 1));
    return map;
  }, [items]);

  const visible = useMemo(() => {
    const needle = trimmedQuery.toLowerCase();
    const filtered = needle ? items.filter((item) => item.command.toLowerCase().includes(needle)) : items;
    return [...filtered].sort((a, b) => {
      const favoriteDiff = Number(favorites.has(b.command)) - Number(favorites.has(a.command));
      if (favoriteDiff !== 0) return favoriteDiff;
      return sort === "frequent" ? byFrequency(a, b) : byRecent(a, b);
    });
  }, [items, trimmedQuery, favorites, sort]);

  function toggleFavorite(command: string) {
    const next = new Set(favorites);
    if (next.has(command)) next.delete(command);
    else next.add(command);
    setFavorites(next);
    writeStoredFavorites(next);
  }

  async function handleClearClick() {
    if (clearing) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setClearing(true);
    try {
      const cleared = await call<boolean>("terminal_history_clear");
      if (!aliveRef.current) return;
      if (cleared === false) throw new Error("Бэкенд не подтвердил очистку истории");
      setHistory({ items: [], total: 0, unique: 0 });
      setError(null);
      await loadHistory();
    } catch (err) {
      if (aliveRef.current) setError(errorText(err));
    } finally {
      if (aliveRef.current) setClearing(false);
    }
  }

  const showInitialLoading = loading && !loaded;
  const totalLabel = loaded ? countFormatter.format(history.total) : "—";
  const uniqueLabel = loaded ? countFormatter.format(history.unique) : "—";
  const clearDisabled = clearing || !hasItems;

  return (
    <aside className="tm-memory" aria-label="Память команд">
      <header className="tm-mem-head">
        <div className="tm-mem-titleline">
          <h2 className="tm-mem-title">Память команд</h2>
          <button
            type="button"
            className={`tm-icon-btn tm-refresh${loading ? " is-loading" : ""}`}
            onClick={() => {
              void loadHistory();
            }}
            disabled={loading}
            aria-label="Обновить историю команд"
            title="Обновить историю"
          >
            <Glyph name="update" size={16} />
          </button>
        </div>
        <div className="tm-mem-stats" aria-live="polite">
          <div className="tm-stat">
            <span className="tm-stat-value">{totalLabel}</span>
            <span className="tm-stat-label">Вызовов</span>
          </div>
          <div className="tm-stat">
            <span className="tm-stat-value">{uniqueLabel}</span>
            <span className="tm-stat-label">Уникальных</span>
          </div>
        </div>
      </header>

      <div className="tm-mem-tools">
        <div className="tm-search">
          <Glyph name="search" size={16} className="tm-search-icon" />
          <input
            ref={searchRef}
            className="tm-search-input"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.stopPropagation();
                setQuery("");
              }
            }}
            placeholder="Поиск по команде"
            aria-label="Поиск по команде"
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              className="tm-search-clear"
              aria-label="Очистить поиск"
              title="Очистить поиск"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
            >
              <Glyph name="close" size={14} />
            </button>
          ) : null}
        </div>
        <div className="tm-sort" role="group" aria-label="Сортировка команд">
          <button
            type="button"
            className="tm-sort-btn"
            aria-pressed={sort === "frequent"}
            onClick={() => setSort("frequent")}
          >
            По частоте
          </button>
          <button
            type="button"
            className="tm-sort-btn"
            aria-pressed={sort === "recent"}
            onClick={() => setSort("recent")}
          >
            Недавние
          </button>
        </div>
      </div>

      {error && hasItems ? (
        <div className="tm-mem-alert" role="alert">
          <span className="tm-mem-alert-text">Не удалось обновить историю: {error}</span>
          <button
            type="button"
            className="tm-btn tm-btn-ghost tm-btn-sm"
            onClick={() => {
              void loadHistory();
            }}
            disabled={loading}
          >
            Повторить
          </button>
        </div>
      ) : null}

      <div className="tm-mem-list">
        {showInitialLoading ? (
          <div className="tm-mem-state" role="status">
            <span className="tm-mem-state-icon">
              <Glyph name="update" size={20} className="tm-spin" />
            </span>
            <p className="tm-mem-state-title">Загружаем историю…</p>
          </div>
        ) : !hasItems && error ? (
          <div className="tm-mem-state" role="alert">
            <span className="tm-mem-state-icon is-error">
              <Glyph name="info" size={20} />
            </span>
            <p className="tm-mem-state-title">Не удалось загрузить историю</p>
            <p className="tm-mem-state-text">{error}</p>
            <button
              type="button"
              className="tm-btn tm-btn-ghost tm-btn-sm"
              onClick={() => {
                void loadHistory();
              }}
            >
              Повторить
            </button>
          </div>
        ) : !hasItems ? (
          <div className="tm-mem-state">
            <span className="tm-mem-state-icon">
              <Glyph name="terminal" size={20} />
            </span>
            <p className="tm-mem-state-title">История пока пуста</p>
            <p className="tm-mem-state-text">
              Выполненные в терминале команды появятся здесь. Часто используемые можно закрепить звездой.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <div className="tm-mem-state">
            <span className="tm-mem-state-icon">
              <Glyph name="search" size={20} />
            </span>
            <p className="tm-mem-state-title">Ничего не найдено</p>
            <p className="tm-mem-state-text">
              Среди истории нет команд, содержащих «{trimmedQuery.slice(0, SEARCH_QUERY_MAX)}».
            </p>
            <button
              type="button"
              className="tm-btn tm-btn-ghost tm-btn-sm"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
            >
              Сбросить поиск
            </button>
          </div>
        ) : (
          visible.map((item) => {
            const favorite = favorites.has(item.command);
            const rank = ranks.get(item.command) ?? 0;
            const cwdLabel = shortenCwd(item.cwd, home);
            return (
              <article key={item.command} className={`tm-cmd${favorite ? " is-fav" : ""}`}>
                <div className="tm-cmd-top">
                  <span className="tm-cmd-rank" title={`Место ${rank} по частоте`}>
                    {String(rank).padStart(2, "0")}
                  </span>
                  <code className="tm-cmd-text" title={item.command}>
                    {item.command}
                  </code>
                  <button
                    type="button"
                    className={`tm-cmd-star${favorite ? " is-on" : ""}`}
                    aria-pressed={favorite}
                    aria-label={
                      favorite
                        ? `Убрать команду «${item.command}» из избранного`
                        : `Добавить команду «${item.command}» в избранное`
                    }
                    title={favorite ? "Убрать из избранного" : "В избранное"}
                    onClick={() => toggleFavorite(item.command)}
                  >
                    <Glyph name="star" size={16} />
                  </button>
                </div>
                <div className="tm-cmd-meta">
                  <span className="tm-cmd-count" title={`Вызовов: ${item.count}`}>
                    ×{item.count}
                  </span>
                  <span className="tm-cmd-time" title={formatAbsoluteTime(item.lastUsed)}>
                    {formatRelativeTime(item.lastUsed, now)}
                  </span>
                  {cwdLabel ? (
                    <span className="tm-cmd-cwd" title={item.cwd}>
                      {cwdLabel}
                    </span>
                  ) : null}
                </div>
                <div className="tm-cmd-actions">
                  <button
                    type="button"
                    className="tm-btn tm-btn-ghost tm-btn-sm"
                    onClick={() => onInsert(item.command)}
                    title="Вставить команду в терминал без запуска"
                  >
                    Вставить
                  </button>
                  <button
                    type="button"
                    className="tm-btn tm-btn-accent tm-btn-sm"
                    onClick={() => onRun(item.command)}
                    title="Вставить и выполнить в активной вкладке"
                  >
                    <Glyph name="play" size={12} />
                    <span>Запустить</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      <footer className="tm-mem-foot">
        <button
          type="button"
          className={`tm-clear-history${confirmClear ? " is-confirm" : ""}`}
          onClick={() => {
            void handleClearClick();
          }}
          disabled={clearDisabled}
          title={
            !hasItems
              ? "История команд пуста"
              : confirmClear
                ? "Нажмите ещё раз в течение 4 секунд"
                : "Очистить историю команд"
          }
        >
          <Glyph name={confirmClear ? "check" : "trash"} size={15} />
          <span aria-live="polite">
            {clearing ? "Очищаем историю…" : confirmClear ? "Подтвердить очистку" : "Очистить историю"}
          </span>
        </button>
      </footer>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/*  Режим «Терминал»                                                   */
/* ------------------------------------------------------------------ */

export function TerminalMode({ bootstrap, theme }: ModeProps) {
  const accent = normalizeAccent(theme.accent);
  const [tabState, setTabState] = useState<TabsState>(() => ({
    tabs: [{ key: "tab-1", title: DEFAULT_TAB_TITLE }],
    activeKey: "tab-1",
  }));
  const [dimsMap, setDimsMap] = useState<Record<string, Dims>>({});
  const [historySignal, setHistorySignal] = useState(0);

  const tabCounterRef = useRef(1);
  const tabStateRef = useRef(tabState);
  const paneRefs = useRef(new Map<string, TerminalPaneHandle>());
  const tabElsRef = useRef(new Map<string, HTMLDivElement>());
  const reloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    tabStateRef.current = tabState;
  }, [tabState]);

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
    };
  }, []);

  const registerPane = useCallback((key: string, handle: TerminalPaneHandle | null) => {
    if (handle) paneRefs.current.set(key, handle);
    else paneRefs.current.delete(key);
  }, []);

  const selectTab = useCallback((key: string) => {
    setTabState((prev) => (prev.activeKey === key ? prev : { ...prev, activeKey: key }));
  }, []);

  const createTab = useCallback(() => {
    const key = `tab-${++tabCounterRef.current}`;
    setTabState((prev) => ({
      tabs: [...prev.tabs, { key, title: DEFAULT_TAB_TITLE }],
      activeKey: key,
    }));
  }, []);

  const closeTab = useCallback((key: string) => {
    setTabState((prev) => {
      if (prev.tabs.length <= 1) return prev;
      const index = prev.tabs.findIndex((tab) => tab.key === key);
      if (index === -1) return prev;
      const tabs = prev.tabs.filter((tab) => tab.key !== key);
      if (prev.activeKey !== key) return { ...prev, tabs };
      // Активируем соседа справа, а если закрыта последняя — слева.
      const nextActive = tabs[Math.min(index, tabs.length - 1)] ?? tabs[0];
      return { tabs, activeKey: nextActive.key };
    });
  }, []);

  const closeActiveTab = useCallback(() => {
    closeTab(tabStateRef.current.activeKey);
  }, [closeTab]);

  const handleTitle = useCallback((key: string, title: string) => {
    setTabState((prev) => {
      const tab = prev.tabs.find((item) => item.key === key);
      if (!tab || tab.title === title) return prev;
      return { ...prev, tabs: prev.tabs.map((item) => (item.key === key ? { ...item, title } : item)) };
    });
  }, []);

  const handleDims = useCallback((key: string, cols: number, rows: number) => {
    setDimsMap((prev) => {
      const current = prev[key];
      if (current && current.cols === cols && current.rows === rows) return prev;
      return { ...prev, [key]: { cols, rows } };
    });
  }, []);

  const scheduleHistoryReload = useCallback(() => {
    if (reloadTimerRef.current !== null) window.clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = null;
      setHistorySignal((value) => value + 1);
    }, RELOAD_AFTER_RUN_MS);
  }, []);

  const handleInsert = useCallback((command: string) => {
    paneRefs.current.get(tabStateRef.current.activeKey)?.insertCommand(command);
  }, []);

  const handleRun = useCallback(
    (command: string) => {
      paneRefs.current.get(tabStateRef.current.activeKey)?.runCommand(command);
      // История в бэкенде пополняется асинхронно — перечитываем её через ~1.7 с.
      scheduleHistoryReload();
    },
    [scheduleHistoryReload],
  );

  const handleClearScreen = useCallback(() => {
    paneRefs.current.get(tabStateRef.current.activeKey)?.clearScreen();
  }, []);

  // Ctrl+Shift+T — новая вкладка, Ctrl+Shift+W — закрыть активную (если вкладок больше одной).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return;
      if (event.code === "KeyT") {
        event.preventDefault();
        if (!event.repeat) createTab();
      } else if (event.code === "KeyW") {
        event.preventDefault();
        if (!event.repeat) closeActiveTab();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [createTab, closeActiveTab]);

  // Держим активную вкладку в зоне видимости полосы вкладок.
  useEffect(() => {
    const el = tabElsRef.current.get(tabState.activeKey);
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [tabState.activeKey, tabState.tabs.length]);

  const activeDims = dimsMap[tabState.activeKey];
  const cols = activeDims?.cols ?? DEFAULT_COLS;
  const rows = activeDims?.rows ?? DEFAULT_ROWS;
  const singleTab = tabState.tabs.length <= 1;

  return (
    <div
      className={`terminal-mode ed-${theme.edition} mode-${theme.colorMode}`}
      style={{ "--tm-accent": accent } as CSSProperties}
      data-motion={theme.animations === false ? "off" : "on"}
    >
      <header className="tm-header">
        <div className="tm-topbar">
          <div className="tm-brand">
            <img
              className="tm-logo"
              src="./logo/winly-mark.svg"
              alt=""
              width={30}
              height={30}
              draggable={false}
            />
            <div className="tm-brand-text">
              <h1 className="tm-brand-name">Терминал</h1>
              <p className="tm-brand-sub">Command Prompt · PowerShell · bash</p>
            </div>
          </div>
          <span className="tm-topbar-spacer" />
          <span className="tm-host" title="Пользователь и хост">
            {bootstrap.user.name}@{bootstrap.hostname}
          </span>
          <button
            type="button"
            className="tm-btn tm-btn-ghost tm-clear-screen"
            onClick={handleClearScreen}
            title="Очистить экран активной вкладки (Ctrl+L)"
          >
            Очистить экран
          </button>
        </div>

        <div className="tm-tabbar">
          <div className="tm-tabs" role="tablist" aria-label="Вкладки терминала">
            {tabState.tabs.map((tab) => {
              const isActive = tab.key === tabState.activeKey;
              return (
                <div
                  key={tab.key}
                  ref={(el) => {
                    if (el) tabElsRef.current.set(tab.key, el);
                    else tabElsRef.current.delete(tab.key);
                  }}
                  className={`tm-tab-item${isActive ? " is-active" : ""}`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className="tm-tab"
                    title={tab.title}
                    onClick={() => selectTab(tab.key)}
                  >
                    <span className="tm-tab-title">{tab.title}</span>
                  </button>
                  <button
                    type="button"
                    className="tm-tab-close"
                    disabled={singleTab}
                    aria-label={`Закрыть вкладку «${tab.title}»`}
                    title={singleTab ? "Нельзя закрыть единственную вкладку" : "Закрыть вкладку"}
                    onClick={() => closeTab(tab.key)}
                  >
                    <Glyph name="close" size={14} />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="tm-newtab"
            onClick={createTab}
            title="Новая вкладка (Ctrl+Shift+T)"
            aria-label="Новая вкладка"
          >
            <Glyph name="plus" size={16} />
            <span>Новая вкладка</span>
          </button>
        </div>
      </header>

      <main className="tm-body">
        <section className="tm-stage" aria-label="Терминал">
          <div className="tm-terminal-card">
            <div className="tm-panes">
              {tabState.tabs.map((tab) => (
                <TerminalPane
                  key={tab.key}
                  ref={(handle) => {
                    registerPane(tab.key, handle);
                  }}
                  active={tab.key === tabState.activeKey}
                  accent={accent}
                  onTitleChange={(title) => handleTitle(tab.key, title)}
                  onResize={(nextCols, nextRows) => handleDims(tab.key, nextCols, nextRows)}
                />
              ))}
            </div>
          </div>
        </section>

        <CommandMemory home={bootstrap.user.home} refreshSignal={historySignal} onInsert={handleInsert} onRun={handleRun} />
      </main>

      <footer className="tm-status">
        <span className="tm-status-left">
          <span className="tm-status-dot" aria-hidden="true" />
          <span className="tm-status-text">
            PTY · xterm.js 6 · UTF-8 · <span className="tm-status-dims">{cols}×{rows}</span>
          </span>
        </span>
        <span className="tm-status-right">Частые команды запоминаются автоматически</span>
      </footer>
    </div>
  );
}
