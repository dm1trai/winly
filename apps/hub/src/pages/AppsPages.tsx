import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { call, errorText, runWithLogs } from "../bridge";
import { APP_CATALOG, COMPONENTS } from "../data";
import { AppIcon, Glyph } from "../Icon";
import type {
  AppDef,
  Bootstrap,
  ComponentDef,
  Edition,
  StoreState,
  UpdateItem,
  UpdatesState,
} from "../types";
import "../apps.css";

/* -------------------------------------------------------------------------- */
/*  Общие утилиты                                                             */
/* -------------------------------------------------------------------------- */

const COLLATOR = new Intl.Collator("ru", { sensitivity: "base", numeric: true });
const ANSI_ESCAPE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

type OperationStatus = "running" | "done" | "error";
type StoreAction = "install" | "remove";

interface OperationLog {
  title: string;
  lines: string[];
  status: OperationStatus;
  error: string;
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function normalizeSearch(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/ё/g, "е");
}

function cleanLogChunk(raw: string): string {
  return raw.replace(ANSI_ESCAPE, "").replace(/\r/g, "");
}

function splitLogChunk(raw: string): string[] {
  const text = cleanLogChunk(raw);
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function normalizeStoreState(next: StoreState | null | undefined): StoreState {
  return {
    installedApps: Array.isArray(next?.installedApps) ? next.installedApps : [],
    installedPackages: Array.isArray(next?.installedPackages) ? next.installedPackages : [],
    components: next?.components && typeof next.components === "object" ? next.components : {},
  };
}

function normalizeUpdates(next: UpdatesState | null | undefined): UpdatesState {
  const items: UpdateItem[] = Array.isArray(next?.items)
    ? next.items
        .filter(
          (item): item is UpdateItem =>
            Boolean(item) &&
            typeof item.package === "string" &&
            typeof item.newVersion === "string" &&
            typeof item.oldVersion === "string",
        )
        .map((item) => ({ ...item, description: typeof item.description === "string" ? item.description : "" }))
    : [];
  return {
    items,
    checkedAt: typeof next?.checkedAt === "string" && next.checkedAt.length > 0 ? next.checkedAt : null,
    source: typeof next?.source === "string" ? next.source : "",
  };
}

/* -------------------------------------------------------------------------- */
/*  Редакция Winly для иконок приложений                                      */
/* -------------------------------------------------------------------------- */

let editionRequest: Promise<Edition> | null = null;

function requestEdition(): Promise<Edition> {
  if (!editionRequest) {
    editionRequest = call<Bootstrap>("bootstrap")
      .then((boot) => (boot?.theme?.edition === "10" ? "10" : "11"))
      .catch(() => {
        // Позволим повторить запрос при следующем монтировании страницы.
        editionRequest = null;
        return "11" as Edition;
      });
  }
  return editionRequest;
}

/** Один запрос bootstrap на сессию страницы; при ошибке — редакция 11. */
function useEdition(): Edition {
  const [edition, setEdition] = useState<Edition>("11");
  useEffect(() => {
    let alive = true;
    void requestEdition().then((value) => {
      if (alive) setEdition(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  return edition;
}

/* -------------------------------------------------------------------------- */
/*  Журнал операций (модальное окно)                                          */
/* -------------------------------------------------------------------------- */

function useOperationLog() {
  const [log, setLog] = useState<OperationLog | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorSeen, setErrorSeen] = useState(false);
  const busyRef = useRef(false);

  const begin = useCallback((title: string): boolean => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setErrorSeen(false);
    setLog({ title, lines: [], status: "running", error: "" });
    setOpen(true);
    return true;
  }, []);

  const push = useCallback((chunk: string) => {
    const lines = splitLogChunk(chunk);
    if (lines.length === 0) return;
    setLog((prev) => (prev && prev.status === "running" ? { ...prev, lines: [...prev.lines, ...lines] } : prev));
  }, []);

  const end = useCallback((error?: string) => {
    busyRef.current = false;
    setBusy(false);
    setLog((prev) => {
      if (!prev) return prev;
      return error ? { ...prev, status: "error", error } : { ...prev, status: "done" };
    });
  }, []);

  const dismissError = useCallback(() => setErrorSeen(true), []);

  const errorNotice = !open && !errorSeen && log?.status === "error" ? log.error : null;

  return { log, open, setOpen, busy, begin, push, end, errorNotice, dismissError };
}

function JournalButton({ log, onOpen, className }: { log: OperationLog | null; onOpen: () => void; className: string }) {
  if (!log) return null;
  return (
    <button type="button" className={className} onClick={onOpen} aria-label="Открыть журнал операций">
      <Glyph name="terminal" size={16} />
      <span>Журнал</span>
      {log.status === "running" ? <span className="log-spinner" aria-hidden="true" /> : null}
    </button>
  );
}

function Alert({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="log-alert" role="alert">
      <span className="log-alert-icon" aria-hidden="true">
        <Glyph name="info" size={18} />
      </span>
      <div className="log-alert-text">
        <p className="log-alert-title">{title}</p>
        {detail ? <p className="log-alert-detail">{detail}</p> : null}
      </div>
      {children ? <div className="log-alert-actions">{children}</div> : null}
    </div>
  );
}

function LogDialog({ open, log, onClose }: { open: boolean; log: OperationLog | null; onClose: () => void }) {
  const titleId = useId();
  const stateId = useId();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const hasLog = log !== null;

  // Фокус: при открытии — на «Закрыть», при закрытии возвращаем туда, откуда пришли.
  useEffect(() => {
    if (!open || !hasLog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => closeRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      if (previous && document.contains(previous) && !previous.hasAttribute("disabled")) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, hasLog]);

  // Escape закрывает, Tab не выпускает фокус за пределы диалога.
  useEffect(() => {
    if (!open || !hasLog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, hasLog, onClose]);

  const lineCount = log?.lines.length ?? 0;
  const error = log?.error ?? "";
  const status = log?.status;

  // Автопрокрутка журнала к последней строке.
  useEffect(() => {
    if (!open) return;
    const element = bodyRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [open, lineCount, error, status]);

  if (!open || !log) return null;

  const running = log.status === "running";
  const stateLabel = running ? "Выполняется…" : log.status === "done" ? "Операция завершена" : "Операция не выполнена";

  return (
    <div
      className="log-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="log-dialog"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={stateId}
      >
        <header className="log-head">
          <div className="log-head-text">
            <h2 id={titleId} className="log-title">
              {log.title}
            </h2>
            <p id={stateId} className={`log-state is-${log.status}`} role="status">
              {stateLabel}
            </p>
          </div>
          <button type="button" className="log-close" onClick={onClose} aria-label="Закрыть журнал">
            <Glyph name="close" size={16} />
          </button>
        </header>

        <div className="log-body" ref={bodyRef} tabIndex={0} role="log" aria-label="Вывод операции" aria-live="polite">
          {lineCount === 0 && running ? <p className="log-placeholder">Ожидание вывода команды…</p> : null}
          {lineCount === 0 && !running && !log.error ? (
            <p className="log-placeholder">Команда завершилась без текстового вывода.</p>
          ) : null}
          {log.lines.map((line, index) => (
            <div className="log-line" key={index}>
              {line.length > 0 ? line : "\u00a0"}
            </div>
          ))}
          {log.error ? (
            <div className="log-line log-line-error">
              <Glyph name="info" size={14} />
              <span>{log.error}</span>
            </div>
          ) : null}
        </div>

        <footer className="log-foot">
          <span className="log-meta">
            {lineCount} {plural(lineCount, "строка", "строки", "строк")} вывода
          </span>
          <button ref={closeRef} type="button" className="log-btn log-btn-secondary" onClick={onClose}>
            Закрыть
          </button>
        </footer>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Winly Store                                                               */
/* -------------------------------------------------------------------------- */

type StoreSort = "name" | "name-desc" | "package" | "category" | "installed";

const STORE_SORTS: { value: StoreSort; label: string }[] = [
  { value: "name", label: "По названию (А–Я)" },
  { value: "name-desc", label: "По названию (Я–А)" },
  { value: "package", label: "По имени пакета" },
  { value: "category", label: "По категории" },
  { value: "installed", label: "Сначала установленные" },
];

const STORE_CATEGORIES = Object.entries(APP_CATALOG.categories);
const STORE_TOTAL = APP_CATALOG.apps.length;

const STORE_CATEGORY_COUNTS = APP_CATALOG.apps.reduce<Record<string, number>>((counts, app) => {
  counts[app.category] = (counts[app.category] ?? 0) + 1;
  return counts;
}, {});

const STORE_SEARCH_INDEX = APP_CATALOG.apps.map((app) => ({
  app,
  haystack: normalizeSearch(`${app.name}\n${app.summary}\n${app.package}`),
}));

function compareApps(a: AppDef, b: AppDef, sort: StoreSort, installed: Set<string>): number {
  switch (sort) {
    case "name-desc":
      return COLLATOR.compare(b.name, a.name);
    case "package":
      return COLLATOR.compare(a.package, b.package);
    case "category": {
      const byCategory = COLLATOR.compare(
        APP_CATALOG.categories[a.category] ?? a.category,
        APP_CATALOG.categories[b.category] ?? b.category,
      );
      return byCategory !== 0 ? byCategory : COLLATOR.compare(a.name, b.name);
    }
    case "installed": {
      const byInstalled = Number(installed.has(b.id)) - Number(installed.has(a.id));
      return byInstalled !== 0 ? byInstalled : COLLATOR.compare(a.name, b.name);
    }
    default:
      return COLLATOR.compare(a.name, b.name);
  }
}

interface StoreCardProps {
  app: AppDef;
  edition: Edition;
  installed: boolean;
  pending: StoreAction | null;
  disabled: boolean;
  onAction: (app: AppDef, action: StoreAction) => void;
}

const StoreCard = memo(function StoreCard({ app, edition, installed, pending, disabled, onAction }: StoreCardProps) {
  const isPending = pending !== null;
  const label = isPending
    ? pending === "install"
      ? "Установка…"
      : "Удаление…"
    : installed
      ? "Удалить"
      : "Установить";
  const action: StoreAction = installed ? "remove" : "install";

  return (
    <article
      className={`store-card${installed ? " is-installed" : ""}${isPending ? " is-pending" : ""}`}
      aria-busy={isPending || undefined}
      data-app={app.id}
    >
      <div className="store-card-head">
        <AppIcon icon={app.icon} edition={edition} size={40} className="store-card-icon" />
        <div className="store-card-heading">
          <h2 className="store-card-name">{app.name}</h2>
          <p className="store-card-summary">{app.summary}</p>
        </div>
      </div>

      <dl className="store-card-meta">
        <div className="store-card-meta-row">
          <dt>Пакет</dt>
          <dd className="store-mono">{app.package}</dd>
        </div>
        <div className="store-card-meta-row">
          <dt>Источник</dt>
          <dd>{app.source}</dd>
        </div>
      </dl>

      <div className="store-card-foot">
        {installed ? (
          <span className="store-badge">
            <Glyph name="check" size={13} strokeWidth={2.1} />
            <span>Установлено</span>
          </span>
        ) : null}
        <button
          type="button"
          className={`store-btn ${installed ? "store-btn-quiet" : "store-btn-primary"}`}
          disabled={disabled}
          aria-busy={isPending || undefined}
          aria-label={`${label} ${app.name}`}
          onClick={() => onAction(app, action)}
        >
          {isPending ? <span className="log-spinner" aria-hidden="true" /> : null}
          <span>{label}</span>
        </button>
      </div>
    </article>
  );
});

export function StorePage() {
  const edition = useEdition();
  const [state, setState] = useState<StoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [onlyInstalled, setOnlyInstalled] = useState(false);
  const [sort, setSort] = useState<StoreSort>("name");
  const [pending, setPending] = useState<{ id: string; action: StoreAction } | null>(null);
  const searchId = useId();
  const sortId = useId();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const { log, open: logOpen, setOpen: setLogOpen, busy, begin, push, end, errorNotice, dismissError } =
    useOperationLog();

  const reload = useCallback(async (): Promise<StoreState | null> => {
    setLoading(true);
    try {
      const next = normalizeStoreState(await call<StoreState>("get_store_state"));
      setState(next);
      setLoadError(null);
      return next;
    } catch (error) {
      setLoadError(errorText(error) || "Неизвестная ошибка");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const installedSet = useMemo(() => new Set(state?.installedApps ?? []), [state]);

  const installedCount = useMemo(() => {
    if (!state) return 0;
    let count = 0;
    for (const app of APP_CATALOG.apps) if (installedSet.has(app.id)) count += 1;
    return count;
  }, [installedSet, state]);

  const normalizedQuery = normalizeSearch(query.trim());

  const visible = useMemo(() => {
    const matched: AppDef[] = [];
    for (const entry of STORE_SEARCH_INDEX) {
      const { app } = entry;
      if (category !== "all" && app.category !== category) continue;
      if (onlyInstalled && !installedSet.has(app.id)) continue;
      if (normalizedQuery && !entry.haystack.includes(normalizedQuery)) continue;
      matched.push(app);
    }
    matched.sort((a, b) => compareApps(a, b, sort, installedSet));
    return matched;
  }, [category, installedSet, normalizedQuery, onlyInstalled, sort]);

  const resetFilters = useCallback(() => {
    setQuery("");
    setCategory("all");
    setOnlyInstalled(false);
    searchRef.current?.focus();
  }, []);

  const handleAction = useCallback(
    async (app: AppDef, action: StoreAction) => {
      const title = `${action === "install" ? "Установка" : "Удаление"} · ${app.name}`;
      if (!begin(title)) return;
      setPending({ id: app.id, action });
      let failure = "";
      try {
        await runWithLogs<unknown>(action === "install" ? "install_app" : "remove_app", { id: app.id }, push);
      } catch (error) {
        failure = errorText(error) || "Не удалось выполнить операцию";
      }
      await reload();
      end(failure || undefined);
      setPending(null);
    },
    [begin, end, push, reload],
  );

  const onCardAction = useCallback(
    (app: AppDef, action: StoreAction) => {
      void handleAction(app, action);
    },
    [handleAction],
  );

  const closeLog = useCallback(() => setLogOpen(false), [setLogOpen]);

  const noInstalled = onlyInstalled && installedCount === 0;

  return (
    <div className="store-page">
      <header className="store-head">
        <div className="store-head-text">
          <h1 className="store-title">Winly Store</h1>
          <p className="store-subtitle">205 сторонних приложений из Debian 13 trixie</p>
        </div>
        <div className="store-head-actions">
          <JournalButton
            log={log}
            onOpen={() => setLogOpen(true)}
            className="store-btn store-btn-ghost store-btn-with-icon"
          />
        </div>
      </header>

      {loadError ? (
        <Alert title="Не удалось загрузить каталог" detail={loadError}>
          <button
            type="button"
            className="store-btn store-btn-secondary"
            onClick={() => void reload()}
            disabled={loading}
          >
            {loading ? <span className="log-spinner" aria-hidden="true" /> : null}
            <span>Повторить</span>
          </button>
        </Alert>
      ) : null}

      {errorNotice ? (
        <Alert title="Операция не выполнена" detail={errorNotice}>
          <button type="button" className="store-btn store-btn-secondary" onClick={() => setLogOpen(true)}>
            Открыть журнал
          </button>
          <button type="button" className="store-btn store-btn-ghost" onClick={dismissError}>
            Скрыть
          </button>
        </Alert>
      ) : null}

      <section className="store-toolbar" aria-label="Поиск, фильтры и сортировка">
        <div className="store-toolbar-row">
          <div className="store-search">
            <label htmlFor={searchId} className="log-sr">
              Поиск приложений
            </label>
            <Glyph name="search" size={16} className="store-search-icon" />
            <input
              id={searchId}
              ref={searchRef}
              type="search"
              className="store-search-input"
              placeholder="Поиск"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query.length > 0) {
                  event.preventDefault();
                  setQuery("");
                }
              }}
              autoComplete="off"
              spellCheck={false}
            />
            {query.length > 0 ? (
              <button
                type="button"
                className="store-search-clear"
                aria-label="Очистить поиск"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
              >
                <Glyph name="close" size={14} />
              </button>
            ) : null}
          </div>

          <div className="store-select-wrap">
            <label htmlFor={sortId} className="log-sr">
              Сортировка приложений
            </label>
            <select
              id={sortId}
              className="store-select"
              value={sort}
              onChange={(event) => setSort(event.target.value as StoreSort)}
            >
              {STORE_SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Glyph name="chevronDown" size={14} className="store-select-chevron" />
          </div>

          <label className="store-check">
            <input
              type="checkbox"
              checked={onlyInstalled}
              onChange={(event) => setOnlyInstalled(event.target.checked)}
            />
            <span>Только установленные</span>
          </label>
        </div>

        <div className="store-chips" role="group" aria-label="Категории приложений">
          <button
            type="button"
            className="store-chip"
            aria-pressed={category === "all"}
            onClick={() => setCategory("all")}
          >
            <span>Все</span>
            <span className="store-chip-count">{STORE_TOTAL}</span>
          </button>
          {STORE_CATEGORIES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="store-chip"
              aria-pressed={category === key}
              onClick={() => setCategory(key)}
            >
              <span>{label}</span>
              <span className="store-chip-count">{STORE_CATEGORY_COUNTS[key] ?? 0}</span>
            </button>
          ))}
        </div>
      </section>

      {state ? (
        <p className="store-result" role="status" aria-live="polite">
          <span>
            {visible.length === 0
              ? "Ничего не найдено"
              : `Найдено ${visible.length} ${plural(visible.length, "приложение", "приложения", "приложений")} из ${STORE_TOTAL}`}
          </span>
          <span className="store-result-dot" aria-hidden="true">
            ·
          </span>
          <span>Установлено {installedCount}</span>
        </p>
      ) : null}

      {!state && loading ? (
        <div className="store-loading" role="status">
          <span className="log-spinner" aria-hidden="true" />
          <span>Загрузка установленных приложений…</span>
        </div>
      ) : null}

      {state && visible.length === 0 ? (
        <div className="store-empty" role="status">
          <span className="store-empty-icon" aria-hidden="true">
            <Glyph name={noInstalled ? "apps" : "search"} size={22} />
          </span>
          <h2 className="store-empty-title">{noInstalled ? "Пока ничего не установлено" : "Ничего не найдено"}</h2>
          <p className="store-empty-text">
            {noInstalled
              ? "Установите приложение из каталога — оно появится в этом списке."
              : normalizedQuery
                ? `По запросу «${query.trim()}» ничего нет. Измените запрос или сбросьте фильтры.`
                : "В выбранной категории нет подходящих приложений. Сбросьте фильтры, чтобы увидеть весь каталог."}
          </p>
          <button type="button" className="store-btn store-btn-secondary store-empty-action" onClick={resetFilters}>
            {noInstalled ? "Показать весь каталог" : "Сбросить фильтры"}
          </button>
        </div>
      ) : null}

      {state && visible.length > 0 ? (
        <section className="store-grid" aria-label="Приложения каталога">
          {visible.map((app) => (
            <StoreCard
              key={app.id}
              app={app}
              edition={edition}
              installed={installedSet.has(app.id)}
              pending={pending && pending.id === app.id ? pending.action : null}
              disabled={busy}
              onAction={onCardAction}
            />
          ))}
        </section>
      ) : null}

      <LogDialog open={logOpen} log={log} onClose={closeLog} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Компоненты                                                                */
/* -------------------------------------------------------------------------- */

type ComponentTone = "installed" | "partial" | "missing";

interface ComponentView {
  tone: ComponentTone;
  label: string;
  installedCount: number;
  total: number;
  installedPackages: string[];
  missingPackages: string[];
}

function viewComponent(def: ComponentDef, state: StoreState | null): ComponentView {
  const total = def.packages.length;
  const raw = state?.components?.[def.id];

  if (raw?.installed) {
    return {
      tone: "installed",
      label: "Установлен",
      installedCount: total,
      total,
      installedPackages: def.packages,
      missingPackages: [],
    };
  }

  const source = raw && Array.isArray(raw.installedPackages) ? raw.installedPackages : (state?.installedPackages ?? []);
  const present = new Set(source);
  const installedPackages = def.packages.filter((pkg) => present.has(pkg));
  const missingPackages = def.packages.filter((pkg) => !present.has(pkg));

  if (installedPackages.length === 0) {
    return { tone: "missing", label: "Не установлен", installedCount: 0, total, installedPackages: [], missingPackages: def.packages };
  }
  if (missingPackages.length === 0) {
    return {
      tone: "installed",
      label: "Установлен",
      installedCount: total,
      total,
      installedPackages: def.packages,
      missingPackages: [],
    };
  }
  return {
    tone: "partial",
    label: `Частично ${installedPackages.length} из ${total}`,
    installedCount: installedPackages.length,
    total,
    installedPackages,
    missingPackages,
  };
}

export function ComponentsPage() {
  const edition = useEdition();
  const [state, setState] = useState<StoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ id: string; action: StoreAction } | null>(null);
  const { log, open: logOpen, setOpen: setLogOpen, busy, begin, push, end, errorNotice, dismissError } =
    useOperationLog();

  const reload = useCallback(async (): Promise<StoreState | null> => {
    setLoading(true);
    try {
      const next = normalizeStoreState(await call<StoreState>("get_store_state"));
      setState(next);
      setLoadError(null);
      return next;
    } catch (error) {
      setLoadError(errorText(error) || "Неизвестная ошибка");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const views = useMemo(() => COMPONENTS.map((def) => ({ def, view: viewComponent(def, state) })), [state]);

  const installedTotal = views.filter((entry) => entry.view.tone === "installed").length;
  const partialTotal = views.filter((entry) => entry.view.tone === "partial").length;

  const handleAction = useCallback(
    async (def: ComponentDef, action: StoreAction, partial: boolean) => {
      const verb = action === "install" ? (partial ? "Доустановка" : "Установка") : "Удаление";
      if (!begin(`${verb} компонента · ${def.name}`)) return;
      setPending({ id: def.id, action });
      let failure = "";
      try {
        await runWithLogs<unknown>(
          action === "install" ? "install_component" : "remove_component",
          { id: def.id },
          push,
        );
      } catch (error) {
        failure = errorText(error) || "Не удалось выполнить операцию";
      }
      await reload();
      end(failure || undefined);
      setPending(null);
    },
    [begin, end, push, reload],
  );

  const onCardAction = useCallback(
    (def: ComponentDef, action: StoreAction, partial: boolean) => {
      void handleAction(def, action, partial);
    },
    [handleAction],
  );

  const closeLog = useCallback(() => setLogOpen(false), [setLogOpen]);

  return (
    <div className="components-page">
      <header className="components-head">
        <div className="components-head-text">
          <h1 className="components-title">Компоненты</h1>
          <p className="components-subtitle">
            {COMPONENTS.length} {plural(COMPONENTS.length, "набор", "набора", "наборов")} программ: ставьте целиком
            или доустанавливайте недостающие пакеты
          </p>
        </div>
        <div className="components-head-actions">
          <JournalButton
            log={log}
            onOpen={() => setLogOpen(true)}
            className="components-btn components-btn-ghost components-btn-with-icon"
          />
        </div>
      </header>

      {loadError ? (
        <Alert title="Не удалось загрузить компоненты" detail={loadError}>
          <button
            type="button"
            className="components-btn components-btn-secondary"
            onClick={() => void reload()}
            disabled={loading}
          >
            {loading ? <span className="log-spinner" aria-hidden="true" /> : null}
            <span>Повторить</span>
          </button>
        </Alert>
      ) : null}

      {errorNotice ? (
        <Alert title="Операция не выполнена" detail={errorNotice}>
          <button type="button" className="components-btn components-btn-secondary" onClick={() => setLogOpen(true)}>
            Открыть журнал
          </button>
          <button type="button" className="components-btn components-btn-ghost" onClick={dismissError}>
            Скрыть
          </button>
        </Alert>
      ) : null}

      {state ? (
        <p className="components-summary" role="status" aria-live="polite">
          <span>
            Установлено {installedTotal} из {COMPONENTS.length}
          </span>
          {partialTotal > 0 ? (
            <>
              <span className="components-summary-dot" aria-hidden="true">
                ·
              </span>
              <span>
                частично {partialTotal} {plural(partialTotal, "компонент", "компонента", "компонентов")}
              </span>
            </>
          ) : null}
        </p>
      ) : null}

      {!state && loading ? (
        <div className="components-loading" role="status">
          <span className="log-spinner" aria-hidden="true" />
          <span>Загрузка состояния компонентов…</span>
        </div>
      ) : null}

      {state ? (
        <section className="components-grid" aria-label="Наборы компонентов">
          {views.map(({ def, view }) => {
            const isPending = pending !== null && pending.id === def.id;
            const pendingAction = isPending ? pending.action : null;
            const label = isPending
              ? pendingAction === "remove"
                ? "Удаление…"
                : view.tone === "partial"
                  ? "Доустановка…"
                  : "Установка…"
              : view.tone === "installed"
                ? "Удалить"
                : view.tone === "partial"
                  ? "Доустановить"
                  : "Установить";
            const action: StoreAction = view.tone === "installed" ? "remove" : "install";
            const missingSet = view.tone === "partial" ? new Set(view.missingPackages) : null;

            return (
              <article
                key={def.id}
                className={`components-card${view.tone === "installed" ? " is-installed" : ""}${isPending ? " is-pending" : ""}`}
                aria-busy={isPending || undefined}
                data-component={def.id}
              >
                <div className="components-card-head">
                  <AppIcon icon={def.icon} edition={edition} size={40} className="components-card-icon" />
                  <div className="components-card-heading">
                    <h2 className="components-card-name">{def.name}</h2>
                    <p className="components-card-summary">{def.summary}</p>
                  </div>
                </div>

                <ul className="components-packages" aria-label={`Пакеты компонента «${def.name}»`}>
                  {def.packages.map((pkg) => {
                    const missing = missingSet?.has(pkg) ?? false;
                    return (
                      <li
                        key={pkg}
                        className="components-package"
                        data-missing={missing ? "true" : undefined}
                        title={missing ? "Пакет не установлен" : undefined}
                      >
                        {pkg}
                        {missing ? <span className="log-sr"> (не установлен)</span> : null}
                      </li>
                    );
                  })}
                </ul>

                <div className="components-card-foot">
                  <span className={`components-status is-${view.tone}`}>
                    <span className="components-status-dot" aria-hidden="true" />
                    <span>{view.label}</span>
                  </span>
                  <button
                    type="button"
                    className={`components-btn ${view.tone === "installed" ? "components-btn-quiet" : "components-btn-primary"}`}
                    disabled={busy}
                    aria-busy={isPending || undefined}
                    aria-label={`${label} ${def.name}`}
                    onClick={() => onCardAction(def, action, view.tone === "partial")}
                  >
                    {isPending ? <span className="log-spinner" aria-hidden="true" /> : null}
                    <span>{label}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      ) : null}

      <LogDialog open={logOpen} log={log} onClose={closeLog} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Центр обновлений                                                          */
/* -------------------------------------------------------------------------- */

function formatCheckedAt(value: string | null): { label: string; iso: string | null; missed: boolean } {
  if (!value) return { label: "Проверка ещё не выполнялась", iso: null, missed: true };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { label: value, iso: null, missed: false };
  return { label: date.toLocaleString("ru-RU"), iso: date.toISOString(), missed: false };
}

export function UpdatesPage() {
  const [data, setData] = useState<UpdatesState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<"refresh" | "install" | null>(null);
  const { log, open: logOpen, setOpen: setLogOpen, busy, begin, push, end, errorNotice, dismissError } =
    useOperationLog();

  const reload = useCallback(async (): Promise<UpdatesState | null> => {
    setLoading(true);
    try {
      const next = normalizeUpdates(await call<UpdatesState>("get_updates"));
      setData(next);
      setLoadError(null);
      return next;
    } catch (error) {
      setLoadError(errorText(error) || "Неизвестная ошибка");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const items = data?.items ?? [];

  const runOperation = useCallback(
    async (kind: "refresh" | "install", title: string): Promise<void> => {
      if (kind === "install" && items.length === 0) return;
      if (!begin(title)) return;
      setPending(kind);
      let failure = "";
      try {
        await runWithLogs<unknown>(kind === "refresh" ? "refresh_updates" : "install_updates", {}, push);
      } catch (error) {
        failure = errorText(error) || "Не удалось выполнить операцию";
      }
      await reload();
      end(failure || undefined);
      setPending(null);
    },
    [begin, end, items.length, push, reload],
  );

  const handleRefresh = useCallback(() => {
    void runOperation("refresh", "Проверка обновлений");
  }, [runOperation]);

  const handleInstallAll = useCallback(() => {
    const count = items.length;
    if (count === 0) return;
    void runOperation(
      "install",
      `Установка обновлений · ${count} ${plural(count, "пакет", "пакета", "пакетов")}`,
    );
  }, [items.length, runOperation]);

  const closeLog = useCallback(() => setLogOpen(false), [setLogOpen]);

  const checked = formatCheckedAt(data?.checkedAt ?? null);
  const initialLoading = !data && loading;

  return (
    <div className="updates-page">
      <header className="updates-head">
        <div className="updates-head-text">
          <h1 className="updates-title">Центр обновлений</h1>
          <p className="updates-subtitle">Проверка и установка обновлений пакетов Debian 13</p>
        </div>
        <div className="updates-head-actions">
          <JournalButton
            log={log}
            onOpen={() => setLogOpen(true)}
            className="updates-btn updates-btn-ghost updates-btn-with-icon"
          />
        </div>
      </header>

      {loadError ? (
        <Alert title="Не удалось получить список обновлений" detail={loadError}>
          <button
            type="button"
            className="updates-btn updates-btn-secondary"
            onClick={() => void reload()}
            disabled={loading}
          >
            {loading ? <span className="log-spinner" aria-hidden="true" /> : null}
            <span>Повторить</span>
          </button>
        </Alert>
      ) : null}

      {errorNotice ? (
        <Alert title="Операция не выполнена" detail={errorNotice}>
          <button type="button" className="updates-btn updates-btn-secondary" onClick={() => setLogOpen(true)}>
            Открыть журнал
          </button>
          <button type="button" className="updates-btn updates-btn-ghost" onClick={dismissError}>
            Скрыть
          </button>
        </Alert>
      ) : null}

      <section className="updates-panel" aria-label="Источник обновлений и действия">
        <dl className="updates-meta">
          <div className="updates-meta-item">
            <dt>Источник</dt>
            <dd>{data ? data.source || "Не указан" : initialLoading ? "Загрузка…" : "—"}</dd>
          </div>
          <div className="updates-meta-item">
            <dt>Последняя проверка</dt>
            <dd>
              {!data ? (
                initialLoading ? (
                  "Загрузка…"
                ) : (
                  "—"
                )
              ) : checked.iso ? (
                <time dateTime={checked.iso}>{checked.label}</time>
              ) : (
                checked.label
              )}
            </dd>
          </div>
        </dl>

        <div className="updates-actions">
          <button
            type="button"
            className="updates-btn updates-btn-secondary"
            onClick={handleRefresh}
            disabled={busy || initialLoading}
            aria-busy={pending === "refresh" || undefined}
          >
            {pending === "refresh" ? (
              <span className="log-spinner" aria-hidden="true" />
            ) : (
              <Glyph name="update" size={16} />
            )}
            <span>{pending === "refresh" ? "Проверка…" : "Проверить обновления"}</span>
          </button>
          <button
            type="button"
            className="updates-btn updates-btn-primary"
            onClick={handleInstallAll}
            disabled={busy || items.length === 0}
            aria-busy={pending === "install" || undefined}
            title={items.length === 0 ? "Нет доступных обновлений" : undefined}
          >
            {pending === "install" ? (
              <span className="log-spinner" aria-hidden="true" />
            ) : (
              <Glyph name="download" size={16} />
            )}
            <span>{pending === "install" ? "Установка…" : "Установить все"}</span>
          </button>
        </div>
      </section>

      {initialLoading ? (
        <div className="updates-loading" role="status">
          <span className="log-spinner" aria-hidden="true" />
          <span>Загрузка состояния обновлений…</span>
        </div>
      ) : null}

      {data && items.length > 0 ? (
        <section className="updates-list-wrap" aria-label="Доступные обновления">
          <p className="updates-count" role="status" aria-live="polite">
            Доступно {items.length} {plural(items.length, "обновление", "обновления", "обновлений")}
          </p>
          <ul className="updates-list">
            {items.map((item) => (
              <li className="updates-row" key={item.package}>
                <p className="updates-package">{item.package}</p>
                <p className="updates-versions">
                  <span className="updates-old">{item.oldVersion}</span>
                  <span className="updates-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="log-sr">обновление до версии </span>
                  <span className="updates-new">{item.newVersion}</span>
                </p>
                <p className="updates-description">{item.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data && items.length === 0 ? (
        <div className="updates-empty" role="status">
          <span className="updates-empty-icon" aria-hidden="true">
            <Glyph name="check" size={22} strokeWidth={2} />
          </span>
          <h2 className="updates-empty-title">Система обновлена</h2>
          <p className="updates-empty-text">
            Все установленные пакеты имеют актуальные версии. Когда появятся новые обновления, они отобразятся здесь.
          </p>
          <span className="updates-empty-note">
            {checked.missed ? "Проверка ещё не выполнялась — запустите её кнопкой выше." : `Проверено: ${checked.label}`}
          </span>
        </div>
      ) : null}

      <LogDialog open={logOpen} log={log} onClose={closeLog} />
    </div>
  );
}
