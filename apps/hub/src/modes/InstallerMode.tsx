import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { call, errorText, listenEvent } from "../bridge";
import { Glyph } from "../Icon";
import type { ModeProps } from "../mode-props";
import type {
  ColorMode,
  DiskInfo,
  Edition,
  InstallLogEvent,
  InstallPlan,
  InstallSummary,
} from "../types";
import "../installer.css";

/* -------------------------------------------------------------------------- */
/*  Константы                                                                 */
/* -------------------------------------------------------------------------- */

const PRODUCT_LINE = "Debian 13.8 trixie · Winly 0.1.0";
const GIB = 1024 * 1024 * 1024;

const STEPS = [
  { id: "appearance", label: "Оформление" },
  { id: "disk", label: "Диск" },
  { id: "region", label: "Язык и регион" },
  { id: "account", label: "Учётная запись" },
  { id: "install", label: "Установка" },
] as const;
const LAST_STEP = STEPS.length - 1;

const EDITIONS: readonly Edition[] = ["11", "10"];
const EDITION_NAME: Record<Edition, string> = { "11": "Winly 11", "10": "Winly 10" };
const EDITION_NOTE: Record<Edition, string> = {
  "11": "Скруглённые окна и панели, меню Пуск и рамки в стиле Windows 11.",
  "10": "Прямые углы, плотные панели и меню Пуск в стиле Windows 10.",
};
const ACCENT_BY_THEME: Record<Edition, Record<ColorMode, string>> = {
  "11": { light: "#0067c0", dark: "#4cc2ff" },
  "10": { light: "#0078d7", dark: "#4cc2ff" },
};
const COLOR_MODES: readonly ColorMode[] = ["light", "dark"];
const COLOR_MODE_LABEL: Record<ColorMode, string> = { light: "Светлая", dark: "Тёмная" };

interface Option {
  value: string;
  label: string;
}

const LOCALES: readonly Option[] = [
  { value: "ru_RU.UTF-8", label: "Русский" },
  { value: "en_US.UTF-8", label: "English (США)" },
];
const KEYMAPS: readonly Option[] = [
  { value: "us", label: "Английская (US)" },
  { value: "ru", label: "Русская (RU)" },
];
const TIMEZONES: readonly Option[] = [
  { value: "Europe/Moscow", label: "Москва" },
  { value: "Asia/Novosibirsk", label: "Новосибирск" },
  { value: "Europe/Berlin", label: "Берлин" },
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "Нью-Йорк" },
];

const USERNAME_PATTERN = /^[a-z_][a-z0-9_-]{0,31}$/;
const HOSTNAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

const LOG_LEVELS = ["info", "success", "warning", "error"] as const;
type LogLevel = (typeof LOG_LEVELS)[number];

type DiskStatus = "loading" | "ready" | "error";
type InstallPhase = "idle" | "running" | "success" | "error";
type RebootState = "idle" | "pending" | "sent" | "error";

interface AccountValues {
  fullName: string;
  username: string;
  password: string;
  confirm: string;
  hostname: string;
}
type AccountField = keyof AccountValues;
type AccountErrors = Record<AccountField, string>;

/* -------------------------------------------------------------------------- */
/*  Вспомогательные функции                                                   */
/* -------------------------------------------------------------------------- */

function defaultAccent(edition: Edition, colorMode: ColorMode): string {
  return ACCENT_BY_THEME[edition][colorMode];
}

function describeError(error: unknown, fallback: string): string {
  const text = errorText(error).trim();
  return text && text !== "undefined" && text !== "null" ? text : fallback;
}

function formatGib(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  return `${(bytes / GIB).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} GiB`;
}

function firmwareText(firmware: string): string {
  if (firmware === "uefi") return "UEFI";
  if (firmware === "bios") return "BIOS (Legacy)";
  return firmware || "—";
}

function optionLabel(options: readonly Option[], value: string): string {
  const found = options.find((item) => item.value === value);
  if (!found) return value || "—";
  return found.label === found.value ? found.label : `${found.label} (${found.value})`;
}

function selectOptionText(item: Option): string {
  return item.label === item.value ? item.label : `${item.label} — ${item.value}`;
}

function normalizeSummary(raw: unknown): InstallSummary {
  if (!raw || typeof raw !== "object") {
    throw new Error("Установщик не вернул сведения о режиме загрузки");
  }
  const source = raw as Partial<InstallSummary>;
  return {
    efi: source.efi === true,
    firmware: typeof source.firmware === "string" && source.firmware ? source.firmware : "—",
    kernel: typeof source.kernel === "string" && source.kernel ? source.kernel : "—",
    live: source.live === true,
    memoryKb: typeof source.memoryKb === "number" && Number.isFinite(source.memoryKb) ? source.memoryKb : 0,
  };
}

function normalizeDisks(raw: unknown): DiskInfo[] {
  if (!Array.isArray(raw)) {
    throw new Error("Установщик не вернул список дисков");
  }
  const disks: DiskInfo[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const source = item as Partial<DiskInfo>;
    const path = typeof source.path === "string" ? source.path.trim() : "";
    if (!path || seen.has(path)) continue;
    seen.add(path);
    disks.push({
      path,
      name: typeof source.name === "string" && source.name ? source.name : path.replace(/^\/dev\//, ""),
      sizeBytes:
        typeof source.sizeBytes === "number" && Number.isFinite(source.sizeBytes) ? source.sizeBytes : 0,
      model: typeof source.model === "string" ? source.model.trim() : "",
      transport: typeof source.transport === "string" ? source.transport.trim() : "",
      live: source.live === true,
    });
  }
  return disks;
}

function normalizeLogEvent(payload: unknown): InstallLogEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const source = payload as Partial<InstallLogEvent>;
  const stage = typeof source.stage === "string" ? source.stage : "";
  const message = typeof source.message === "string" ? source.message : "";
  if (!stage && !message) return null;
  const rawPercent = typeof source.percent === "number" ? source.percent : Number(source.percent);
  const percent = Number.isFinite(rawPercent) ? Math.max(0, Math.min(100, rawPercent)) : 0;
  const rawLevel = typeof source.level === "string" ? source.level.toLowerCase() : "info";
  const level: LogLevel = (LOG_LEVELS as readonly string[]).includes(rawLevel) ? (rawLevel as LogLevel) : "info";
  return { stage, message, percent, level };
}

function validateFullName(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "Укажите имя и фамилию";
  if (trimmed.length < 2) return "Имя должно содержать минимум 2 символа";
  return "";
}

function validateUsername(value: string): string {
  if (value.length === 0) return "Придумайте имя пользователя";
  if (value === "root") return "Имя root зарезервировано системой";
  if (!USERNAME_PATTERN.test(value)) {
    return "Строчные латинские буквы, цифры, дефис и подчёркивание; первый символ — буква или подчёркивание, не длиннее 32 символов";
  }
  return "";
}

function validatePassword(value: string): string {
  if (value.length === 0) return "Придумайте пароль";
  if (value.length < 8) return "Пароль должен содержать минимум 8 символов";
  return "";
}

function validateConfirm(password: string, value: string): string {
  if (value.length === 0) return "Повторите пароль";
  if (value !== password) return "Пароли не совпадают";
  return "";
}

function validateHostname(value: string): string {
  if (value.length === 0) return "Укажите имя компьютера";
  if (!HOSTNAME_PATTERN.test(value)) {
    return "Строчные латинские буквы, цифры и дефис; от 2 до 63 символов, первый символ — буква или цифра";
  }
  if (value.endsWith("-")) return "Имя компьютера не может заканчиваться дефисом";
  return "";
}

/* -------------------------------------------------------------------------- */
/*  Небольшие компоненты                                                      */
/* -------------------------------------------------------------------------- */

function WarnIcon({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 3.7 22.1 20.3H1.9L12 3.7Z" />
      <path d="M12 9.6v4.7" />
      <path d="M12 17.2h.01" />
    </svg>
  );
}

function FieldNote({ id, error, hint }: { id: string; error: string; hint?: string }) {
  if (error) {
    return (
      <p className="installer-field-note is-error" id={id}>
        <WarnIcon size={13} className="installer-field-note-icon" />
        <span>{error}</span>
      </p>
    );
  }
  return (
    <p className="installer-field-note" id={id}>
      {hint ?? ""}
    </p>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="installer-field">
      <label className="installer-field-label" htmlFor={id}>
        {label}
      </label>
      <div className="installer-select-wrap">
        <select id={id} className="installer-select" value={value} onChange={(event) => onChange(event.target.value)}>
          {children}
        </select>
        <Glyph name="chevronDown" size={16} className="installer-select-icon" />
      </div>
    </div>
  );
}

function PlanRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="installer-plan-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function InstallLog({ entries, emptyText }: { entries: readonly InstallLogEvent[]; emptyText: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [entries]);
  return (
    <div className="installer-log" ref={boxRef} role="log" aria-label="Журнал установки" tabIndex={0}>
      {entries.length === 0 ? (
        <p className="installer-log-empty">{emptyText}</p>
      ) : (
        entries.map((entry, index) => (
          <div className="installer-log-line" data-level={entry.level} key={index}>
            <span className="installer-log-stage">{entry.stage}</span>
            <span className="installer-log-text">{entry.message}</span>
          </div>
        ))
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Мастер установки                                                          */
/* -------------------------------------------------------------------------- */

export function InstallerMode({ bootstrap, theme, onThemeChange }: ModeProps) {
  void bootstrap;

  const uid = useId();
  const colorLabelId = `${uid}-color-label`;
  const diskGroupId = `${uid}-disk-group`;
  const fullNameId = `${uid}-fullname`;
  const usernameId = `${uid}-username`;
  const passwordId = `${uid}-password`;
  const confirmId = `${uid}-confirm`;
  const hostnameId = `${uid}-hostname`;
  const localeId = `${uid}-locale`;
  const keymapId = `${uid}-keymap`;
  const timezoneId = `${uid}-timezone`;

  const aliveRef = useRef(true);
  const mainRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  /* ------------------------------ шаг и план ------------------------------ */

  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState<InstallPlan>(() => {
    const edition: Edition = theme.edition === "10" ? "10" : "11";
    const colorMode: ColorMode = theme.colorMode === "light" ? "light" : "dark";
    return {
      disk: "",
      firmware: "",
      edition,
      colorMode,
      accent: defaultAccent(edition, colorMode),
      locale: "ru_RU.UTF-8",
      keymap: "us",
      timezone: "Europe/Moscow",
      fullName: "",
      username: "",
      password: "",
      hostname: "",
    };
  });

  /* ------------------------------- шаг 1 ---------------------------------- */

  const themePendingRef = useRef(false);
  const [themePending, setThemePending] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);

  /* ------------------------------- шаг 2 ---------------------------------- */

  const diskSeqRef = useRef(0);
  const [diskStatus, setDiskStatus] = useState<DiskStatus>("loading");
  const [diskError, setDiskError] = useState<string | null>(null);
  const [summary, setSummary] = useState<InstallSummary | null>(null);
  const [disks, setDisks] = useState<DiskInfo[]>([]);
  const [confirmed, setConfirmed] = useState(false);

  /* ------------------------------- шаг 4 ---------------------------------- */

  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<Record<AccountField, boolean>>({
    fullName: false,
    username: false,
    password: false,
    confirm: false,
    hostname: false,
  });

  /* ------------------------------- шаг 5 ---------------------------------- */

  const runningRef = useRef(false);
  const [phase, setPhase] = useState<InstallPhase>("idle");
  const [logEntries, setLogEntries] = useState<InstallLogEvent[]>([]);
  const [progress, setProgress] = useState(0);
  const [currentStage, setCurrentStage] = useState("");
  const [currentMessage, setCurrentMessage] = useState("");
  const [installError, setInstallError] = useState<string | null>(null);
  const rebootPendingRef = useRef(false);
  const [rebootState, setRebootState] = useState<RebootState>("idle");
  const [rebootError, setRebootError] = useState<string | null>(null);

  /* ------------------------------ монтирование ---------------------------- */

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadMedia = useCallback(async () => {
    const seq = ++diskSeqRef.current;
    setDiskStatus("loading");
    setDiskError(null);
    try {
      const [rawSummary, rawDisks] = await Promise.all([
        call<InstallSummary>("get_install_summary"),
        call<DiskInfo[]>("list_disks"),
      ]);
      if (seq !== diskSeqRef.current || !aliveRef.current) return;
      const nextSummary = normalizeSummary(rawSummary);
      const nextDisks = normalizeDisks(rawDisks);
      setSummary(nextSummary);
      setDisks(nextDisks);
      setPlan((prev) => ({ ...prev, firmware: nextSummary.efi ? "uefi" : "bios" }));
      setDiskStatus("ready");
    } catch (error) {
      if (seq !== diskSeqRef.current || !aliveRef.current) return;
      setDiskError(describeError(error, "Не удалось получить сведения о дисках"));
      setDiskStatus("error");
    }
  }, []);

  useEffect(() => {
    void loadMedia();
    return () => {
      diskSeqRef.current += 1;
    };
  }, [loadMedia]);

  /* ------------------------------ производные ----------------------------- */

  const selectedDisk = useMemo(
    () => (plan.disk ? disks.find((disk) => disk.path === plan.disk && !disk.live) ?? null : null),
    [disks, plan.disk],
  );
  const hasInstallableDisk = useMemo(() => disks.some((disk) => !disk.live), [disks]);

  const errors: AccountErrors = {
    fullName: validateFullName(plan.fullName),
    username: validateUsername(plan.username),
    password: validatePassword(plan.password),
    confirm: validateConfirm(plan.password, confirm),
    hostname: validateHostname(plan.hostname),
  };
  const accountValid = Object.values(errors).every((message) => message === "");
  const fieldValues: AccountValues = {
    fullName: plan.fullName,
    username: plan.username,
    password: plan.password,
    confirm,
    hostname: plan.hostname,
  };
  const showError = (field: AccountField): string =>
    touched[field] || fieldValues[field].length > 0 ? errors[field] : "";

  const planReady =
    accountValid && Boolean(plan.disk) && plan.firmware !== "" && selectedDisk !== null;

  const diskStepReady = diskStatus === "ready" && selectedDisk !== null && confirmed;
  const canAdvance =
    step === 0
      ? !themePending
      : step === 1
        ? diskStepReady
        : step === 2
          ? true
          : step === 3
            ? accountValid
            : planReady;

  let nextBlockReason: string | null = null;
  if (step === 0) {
    if (themePending) nextBlockReason = "Применяем оформление…";
  } else if (step === 1) {
    if (diskStatus === "loading") nextBlockReason = "Загружаем сведения о дисках…";
    else if (diskStatus === "error") nextBlockReason = "Сначала устраните ошибку загрузки сведений о дисках";
    else if (disks.length === 0) nextBlockReason = "Диски не найдены";
    else if (!selectedDisk) {
      nextBlockReason = hasInstallableDisk
        ? "Выберите диск для установки"
        : "Нет диска, доступного для установки";
    } else if (!confirmed) nextBlockReason = "Подтвердите удаление данных на выбранном диске";
  } else if (step === 3) {
    if (!accountValid) nextBlockReason = "Заполните все поля без ошибок";
  } else if (step === LAST_STEP) {
    if (!planReady) nextBlockReason = "План установки заполнен не полностью";
  }

  /* ------------------------------- действия ------------------------------- */

  const applyAppearance = useCallback(
    async (edition: Edition, colorMode: ColorMode) => {
      if (themePendingRef.current) return;
      const accent = defaultAccent(edition, colorMode);
      themePendingRef.current = true;
      setThemePending(true);
      setThemeError(null);
      setPlan((prev) => ({ ...prev, edition, colorMode, accent }));
      try {
        await onThemeChange({ edition, colorMode, accent, animations: true, wallpaper: "" });
      } catch (error) {
        if (aliveRef.current) {
          const fallbackEdition: Edition = theme.edition === "10" ? "10" : "11";
          const fallbackMode: ColorMode = theme.colorMode === "light" ? "light" : "dark";
          setPlan((prev) => ({
            ...prev,
            edition: fallbackEdition,
            colorMode: fallbackMode,
            accent: defaultAccent(fallbackEdition, fallbackMode),
          }));
          setThemeError(describeError(error, "Не удалось применить оформление"));
        }
      } finally {
        themePendingRef.current = false;
        if (aliveRef.current) setThemePending(false);
      }
    },
    [onThemeChange, theme.colorMode, theme.edition],
  );

  const selectDisk = (disk: DiskInfo) => {
    if (disk.live) return;
    setPlan((prev) => (prev.disk === disk.path ? prev : { ...prev, disk: disk.path }));
  };

  const updateAccount = (field: "fullName" | "username" | "password" | "hostname", value: string) => {
    setPlan((prev) => (prev[field] === value ? prev : { ...prev, [field]: value }));
  };

  const touch = useCallback((field: AccountField) => {
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
  }, []);

  const markTouchedAll = () => {
    setTouched({ fullName: true, username: true, password: true, confirm: true, hostname: true });
  };

  const handleAccountSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (accountValid) setStep(4);
    else markTouchedAll();
  };

  const handleAccountKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter") return;
    const target = event.target as HTMLElement | null;
    if (!target || target.tagName !== "INPUT") return;
    event.preventDefault();
    if (accountValid) setStep(4);
    else markTouchedAll();
  };

  const resetInstallView = useCallback(() => {
    setPhase("idle");
    setLogEntries([]);
    setProgress(0);
    setCurrentStage("");
    setCurrentMessage("");
    setInstallError(null);
    setRebootState("idle");
    setRebootError(null);
  }, []);

  const runInstall = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setPhase("running");
    setLogEntries([]);
    setProgress(0);
    setCurrentStage("");
    setCurrentMessage("");
    setInstallError(null);
    setRebootState("idle");
    setRebootError(null);

    const snapshot: InstallPlan = { ...plan, fullName: plan.fullName.trim() };
    let unlisten: (() => void) | null = null;
    try {
      // Подписка на журнал должна быть активна до запуска установщика,
      // иначе первые сообщения о разметке и форматировании потеряются.
      unlisten = await listenEvent<InstallLogEvent>("install-log", (payload) => {
        if (!aliveRef.current) return;
        const entry = normalizeLogEvent(payload);
        if (!entry) return;
        setLogEntries((prev) => [...prev, entry]);
        setProgress((prev) => Math.max(prev, entry.percent));
        setCurrentStage(entry.stage);
        setCurrentMessage(entry.message);
      });
      if (!aliveRef.current) return;
      await call<string>("start_install", { plan: snapshot });
      if (!aliveRef.current) return;
      setProgress(100);
      setPhase("success");
    } catch (error) {
      if (!aliveRef.current) return;
      setInstallError(describeError(error, "Установщик завершился с ошибкой"));
      setPhase("error");
    } finally {
      if (unlisten) {
        try {
          unlisten();
        } catch {
          // Подписка уже закрыта.
        }
      }
      runningRef.current = false;
    }
  }, [plan]);

  const backToPlan = () => {
    if (runningRef.current) return;
    resetInstallView();
  };

  const handleReboot = useCallback(async () => {
    if (rebootPendingRef.current) return;
    rebootPendingRef.current = true;
    setRebootState("pending");
    setRebootError(null);
    try {
      await call<string>("power_action", { action: "reboot" });
      if (!aliveRef.current) return;
      setRebootState("sent");
    } catch (error) {
      if (!aliveRef.current) return;
      setRebootState("error");
      setRebootError(describeError(error, "Не удалось запросить перезагрузку"));
    } finally {
      rebootPendingRef.current = false;
    }
  }, []);

  const handleNext = () => {
    if (step === 0) {
      if (!themePending) setStep(1);
      return;
    }
    if (step === 1) {
      if (diskStepReady) setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
    if (step === 3) {
      if (accountValid) setStep(4);
      return;
    }
    if (planReady && !runningRef.current) void runInstall();
  };

  const handleBack = () => {
    if (runningRef.current || step <= 0) return;
    if (step === LAST_STEP) resetInstallView();
    setStep(step - 1);
  };

  /* ------------------------ прокрутка и фокус заголовка ------------------- */

  useEffect(() => {
    const main = mainRef.current;
    if (main) main.scrollTop = 0;
  }, [step, phase]);

  useEffect(() => {
    const heading = headingRef.current;
    if (heading) heading.focus({ preventScroll: true });
  }, [step, phase]);

  const footerVisible = step < LAST_STEP || phase === "idle";

  const isDirty = Boolean(plan.disk) || step > 0;
  const errorClass = (message: string, show: boolean) => (show && message ? "installer-field-note is-error" : "installer-field-note");
  const stepOk = [true, diskStepReady, true, accountValid, planReady][step] ?? false;
  const percentText = `${Math.max(0, Math.min(100, Math.round(progress)))}%`;
  const shownError = (field: AccountField): boolean => Boolean(showError(field));

  const renderField = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: { placeholder?: string; type?: string; autoComplete?: string; hint?: string; note?: string; showNote?: boolean; disabled?: boolean; action?: ReactNode } = {},
  ) => (
    <div className="installer-field">
      <label className="installer-field-label" htmlFor={id}>{label}</label>
      {options.action ? (
        <div className="input-with-action">
          <input
            id={id}
            type={options.type || "text"}
            value={value}
            disabled={options.disabled}
            placeholder={options.placeholder}
            autoComplete={options.autoComplete || "off"}
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
            aria-invalid={Boolean(options.note)}
          />
          {options.action}
        </div>
      ) : (
        <input
          id={id}
          type={options.type || "text"}
          value={value}
          disabled={options.disabled}
          placeholder={options.placeholder}
          autoComplete={options.autoComplete || "off"}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(options.note)}
        />
      )}
      {options.note ? (
        <p className="installer-field-note is-error" id={`${id}-note`}><WarnIcon size={13} className="installer-field-note-icon" />{options.note}</p>
      ) : options.hint ? (
        <p className="installer-field-note" id={`${id}-note`}>{options.hint}</p>
      ) : null}
    </div>
  );

  const renderSelect = (id: string, label: string, value: string, onChange: (value: string) => void, options: { value: string; label: string }[]) => (
    <div className="installer-field">
      <label className="installer-field-label" htmlFor={id}>{label}</label>
      <div className="installer-select-wrap">
        <select id={id} className="installer-select" value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Glyph name="chevronDown" size={16} className="installer-select-icon" />
      </div>
    </div>
  );

  const renderPlanRows = () => (
    <div className="installer-plan">
      <div className="installer-plan-row"><span>Редакция</span><strong>Winly {plan.edition} · {plan.colorMode === "dark" ? "тёмная" : "светлая"} тема</strong></div>
      <div className="installer-plan-row"><span>Целевой диск</span><strong>{selectedDisk ? `${selectedDisk.path} · ${formatGib(selectedDisk.sizeBytes)} ГиБ` : "не выбран"}</strong></div>
      <div className="installer-plan-row"><span>Режим загрузки</span><strong>{summary?.efi ? "UEFI" : "Legacy BIOS"} · {plan.firmware || "—"}</strong></div>
      <div className="installer-plan-row"><span>Система</span><strong>{summary?.kernel || "—"} · {plan.locale}</strong></div>
      <div className="installer-plan-row"><span>Раскладка и регион</span><strong>{plan.keymap.toUpperCase()} · {plan.timezone}</strong></div>
      <div className="installer-plan-row"><span>Локальный пользователь</span><strong>{plan.fullName || "—"} ({plan.username || "—"})</strong></div>
      <div className="installer-plan-row"><span>Компьютер</span><strong>{plan.hostname || "—"}</strong></div>
    </div>
  );

  const progressValue = Math.max(0, Math.min(100, phase === "success" ? 100 : progress));

  return (
    <div className={`installer-mode ed-${theme.edition} mode-${theme.colorMode}`}>
      <div className="installer-backdrop" aria-hidden="true">
        <span /><span />
      </div>
      <div className="installer-shell">
        <header className="installer-header">
          <div className="installer-brand">
            <img src="./logo/winly-mark.svg" width={38} height={38} alt="" />
            <div>
              <strong>Установка Winly</strong>
              <span>Debian 13.8 trixie · Winly 0.1.0 · {summary?.firmware || (theme.edition === "11" ? "Winly 11" : "Winly 10")}</span>
            </div>
          </div>
          <ol className="installer-steps" aria-label="Шаги установки">
            {STEPS.map((item, index) => (
              <li key={item.id} className={`${index === step ? "active" : ""}${index < step ? " passed" : ""}`}>
                <span>{index < step ? <Glyph name="check" size={12} /> : index + 1}</span>
                <small>{item.label}</small>
              </li>
            ))}
          </ol>
        </header>

        <main className="installer-main" ref={mainRef}>
          {step === 0 && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">Шаг 1 из 5</span>
                <h1 ref={headingRef} tabIndex={-1}>Выберите оформление</h1>
                <p>Установщик, будущий рабочий стол и звуки будут оформлены в выбранной редакции Winly. Всё это можно переключить позже в параметрах.</p>
              </div>
              <div className="installer-edition-grid" role="radiogroup" aria-label="Редакция Winly">
                {(["11", "10"] as const).map((edition) => (
                  <button
                    key={edition}
                    type="button"
                    role="radio"
                    aria-checked={plan.edition === edition}
                    className={`installer-edition${plan.edition === edition ? " selected" : ""}`}
                    disabled={themePending}
                    onClick={() => void applyAppearance(edition, plan.colorMode)}
                  >
                    <img src={`./wallpapers/win${edition}-${plan.colorMode}.svg`} alt="" />
                    <span><strong>Winly {edition}</strong><small>{edition === "11" ? "Современный Fluent-стиль: плавные формы, акрил, скругления" : "Классический плотный стиль: квадратные формы и панель задач Win10"}</small></span>
                    <i aria-hidden="true">{plan.edition === edition && <Glyph name="check" size={12} />}</i>
                  </button>
                ))}
              </div>
              <div className="installer-mode-row">
                <span id={colorLabelId}>Цветовая тема редакции</span>
                <div className="segmented-control" role="group" aria-labelledby={colorLabelId}>
                  <button type="button" className={plan.colorMode === "light" ? "active" : ""} aria-pressed={plan.colorMode === "light"} disabled={themePending} onClick={() => void applyAppearance(plan.edition, "light")}><Glyph name="brightness" size={16} /> Светлая</button>
                  <button type="button" className={plan.colorMode === "dark" ? "active" : ""} aria-pressed={plan.colorMode === "dark"} disabled={themePending} onClick={() => void applyAppearance(plan.edition, "dark")}><Glyph name="moon" size={16} /> Тёмная</button>
                </div>
              </div>
              {themePending && <div className="installer-inline-status"><span className="hub-spinner dark" /> Применяем оформление…</div>}
              {themeError && <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} />{themeError}</div>}
            </section>
          )}

          {step === 1 && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">Шаг 2 из 5</span>
                <h1 ref={headingRef} tabIndex={-1}>Выберите диск для Winly</h1>
                <p>Нужен чистый диск или виртуальная машина. Разметка: GPT, EFI-раздел 512 МиБ, корень ext4 и swapfile 4 ГиБ.</p>
              </div>
              {summary && (
                <div className="installer-boot-summary">
                  <span><Glyph name="monitor" size={17} /> Режим загрузки: <strong>{summary.firmware}</strong> ({summary.efi ? "UEFI" : "BIOS"})</span>
                  <span><Glyph name="terminal" size={17} /> Ядро live-среды: <strong>{summary.kernel}</strong></span>
                  <span><Glyph name="memory" size={17} /> Память: <strong>{Math.round(summary.memoryKb / 1024 / 1024 * 10) / 10} ГиБ</strong></span>
                </div>
              )}
              {diskStatus === "loading" ? (
                <div className="installer-inline-status"><span className="hub-spinner dark" /> Поиск дисков и разметки…</div>
              ) : diskStatus === "error" ? (
                <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} /><span>{diskError || "Не удалось получить список дисков"}</span><button type="button" className="hub-button secondary compact" onClick={() => void loadMedia()}>Повторить</button></div>
              ) : disks.length === 0 ? (
                <div className="installer-empty"><Glyph name="memory" size={26} /><strong>Диски не найдены</strong><span>Установщику нужен отдельный диск или виртуальный диск. Загрузочный носитель в список не входит.</span></div>
              ) : (
                <div className="installer-disk-list" role="radiogroup" id={diskGroupId} aria-label="Диски">
                  {disks.map((disk) => {
                    const selected = plan.disk === disk.path;
                    return (
                      <button
                        key={disk.path}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={disk.live || phase === "running"}
                        className={`installer-disk${selected ? " selected" : ""}${disk.live ? " is-live" : ""}`}
                        onClick={() => selectDisk(disk)}
                      >
                        <span className="installer-disk-icon"><Glyph name="memory" size={22} /></span>
                        <span className="installer-disk-copy">
                          <strong>{disk.path} · {disk.model || "Диск"}</strong>
                          <small>{formatGib(disk.sizeBytes)} ГиБ · {disk.transport || "storage"}{disk.live ? " · загрузочный носитель live-среды" : ""}</small>
                        </span>
                        <span className="installer-disk-radio" aria-hidden="true">{selected && <Glyph name="check" size={13} />}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedDisk && (
                <>
                  <div className="installer-danger-box" role="alert">
                    <Glyph name="warning" size={20} />
                    <div>
                      <strong>Все данные на диске {selectedDisk.path} будут безвозвратно удалены</strong>
                      <p>Будут созданы новые таблица разделов GPT, EFI-раздел, корневой ext4 и swapfile. Существующие ОС, файлы и разделы не сохраняются.</p>
                    </div>
                  </div>
                  <label className="installer-confirm-check">
                    <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
                    <span>Я подтверждаю, что выбрал(а) правильный диск и согласен(на) на полное удаление его данных</span>
                  </label>
                </>
              )}
              {diskStatus === "ready" && disks.length > 0 && !hasInstallableDisk && (
                <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} />Не найдено ни одного диска, доступного для установки (≥ 16 ГиБ).</div>
              )}
            </section>
          )}

          {step === 2 && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">Шаг 3 из 5</span>
                <h1 ref={headingRef} tabIndex={-1}>Язык и регион</h1>
                <p>Локаль системы, раскладка клавиатуры и часовой пояс. Переключение раскладки — Win+Space.</p>
              </div>
              <div className="installer-form-grid two-col">
                {renderSelect(localeId, "Язык системы", plan.locale, (value) => setPlan((prev) => ({ ...prev, locale: value })), [
                  { value: "ru_RU.UTF-8", label: "Русский (ru_RU.UTF-8)" },
                  { value: "en_US.UTF-8", label: "English (en_US.UTF-8)" },
                ])}
                {renderSelect(keymapId, "Раскладка клавиатуры", plan.keymap, (value) => setPlan((prev) => ({ ...prev, keymap: value })), [
                  { value: "us", label: "Английская (US), переключение на RU" },
                  { value: "ru", label: "Русская (RU), переключение на US" },
                ])}
                {renderSelect(timezoneId, "Часовой пояс", plan.timezone, (value) => setPlan((prev) => ({ ...prev, timezone: value })), [
                  { value: "Europe/Moscow", label: "Москва (UTC+3)" },
                  { value: "Asia/Novosibirsk", label: "Новосибирск (UTC+7)" },
                  { value: "Europe/Berlin", label: "Берлин (UTC+1/UTC+2)" },
                  { value: "UTC", label: "UTC" },
                  { value: "America/New_York", label: "Нью-Йорк (UTC−5/UTC−4)" },
                ])}
              </div>
              <div className="installer-info-strip"><Glyph name="info" size={16} /><span>После установки язык, раскладку и часовой пояс можно изменить в параметрах или стандартными средствами Debian.</span></div>
            </section>
          )}

          {step === 3 && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">Шаг 4 из 5</span>
                <h1 ref={headingRef} tabIndex={-1}>Локальная учётная запись</h1>
                <p>Аккаунт Microsoft не нужен. Пользователь создаётся локально на этом компьютере и получает права администратора через sudo/polkit.</p>
              </div>
              <form className="installer-account-form" onSubmit={handleAccountSubmit} onKeyDown={handleAccountKeyDown} autoComplete="off">
                <div className="installer-form-grid two-col">
                  {renderField(fullNameId, "Полное имя", plan.fullName, (value) => { updateAccount("fullName", value); }, {
                    placeholder: "Например, Дмитрий",
                    autoComplete: "name",
                    showNote: shownError("fullName"),
                    note: errors.fullName,
                    hint: "Отображается на экране входа и в параметрах.",
                  })}
                  {renderField(usernameId, "Имя пользователя", plan.username, (value) => { updateAccount("username", value.toLowerCase()); }, {
                    placeholder: "dmitry",
                    autoComplete: "username",
                    showNote: shownError("username"),
                    note: errors.username,
                    hint: "Строчные латинские буквы, цифры, _ и -; не root.",
                  })}
                  {renderField(passwordId, "Пароль", plan.password, (value) => updateAccount("password", value), {
                    type: showPassword ? "text" : "password",
                    autoComplete: "new-password",
                    placeholder: "Не короче 8 символов",
                    showNote: shownError("password"),
                    note: errors.password,
                    action: <button type="button" className="input-action" aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} title={showPassword ? "Скрыть пароль" : "Показать пароль"} onClick={() => setShowPassword((value) => !value)}><Glyph name={showPassword ? "visibility" : "lock"} size={16} /></button>,
                  })}
                  {renderField(confirmId, "Повторите пароль", confirm, (value) => { setConfirm(value); if (!touched.confirm) setTouched((prev) => ({ ...prev, confirm: true })); }, {
                    type: showPassword ? "text" : "password",
                    autoComplete: "new-password",
                    placeholder: "Ещё раз",
                    showNote: Boolean(confirm) || touched.confirm,
                    note: errors.confirm,
                  })}
                  {renderField(hostnameId, "Имя компьютера", plan.hostname, (value) => updateAccount("hostname", value.toLowerCase()), {
                    placeholder: "winly-pc",
                    autoComplete: "off",
                    showNote: shownError("hostname"),
                    note: errors.hostname,
                    hint: "Строчные латинские буквы, цифры и дефис; используется в сети.",
                  })}
                </div>
              </form>
            </section>
          )}

          {step === LAST_STEP && (
            <section className="installer-step">
              {phase === "idle" && (
                <>
                  <div className="installer-step-head">
                    <span className="installer-eyebrow">Шаг 5 из 5</span>
                    <h1 ref={headingRef} tabIndex={-1}>Проверьте план установки</h1>
                    <p>После нажатия «Установить Winly» начнётся разметка диска и копирование системы. Отменить это будет нельзя.</p>
                  </div>
                  {renderPlanRows()}
                  <div className="installer-danger-box compact" role="alert">
                    <Glyph name="warning" size={20} />
                    <div><strong>Диск {plan.disk} будет полностью очищен</strong><p>Установка выполняется без dual-boot и без сохранения данных. Убедитесь, что резервные копии сделаны.</p></div>
                  </div>
                  {!planReady && <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} />{nextBlockReason || "Заполните план установки полностью"}</div>}
                </>
              )}
              {(phase === "running" || phase === "success" || phase === "error") && (
                <>
                  <div className="installer-step-head">
                    <span className="installer-eyebrow">{phase === "running" ? "Идёт установка" : phase === "success" ? "Готово" : "Ошибка установки"}</span>
                    <h1 ref={headingRef} tabIndex={-1}>{phase === "running" ? "Устанавливаем Winly" : phase === "success" ? "Winly установлена" : "Установка не завершена"}</h1>
                    <p>{phase === "running" ? (currentMessage || "Подготовка установщика…") : phase === "success" ? "Система записана на диск. Извлеките установочный носитель и перезагрузите компьютер." : (installError || "Установщик завершился с ошибкой. Журнал ниже поможет понять причину.")}</p>
                  </div>
                  {phase !== "error" && (
                    <div className="installer-progress">
                      <div className="installer-progress-head"><span>{currentStage || (phase === "success" ? "done" : "prepare")}</span><strong>{percentText}</strong></div>
                      <div className="installer-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressValue}><span style={{ width: `${progressValue}%` }} /></div>
                      {phase === "running" && <small>{currentMessage || "Ожидание первых сообщений установщика…"}</small>}
                    </div>
                  )}
                  {phase === "success" && (
                    <div className="installer-success-banner"><span><Glyph name="check" size={26} /></span><div><strong>Установка завершена успешно</strong><p>Первый запуск начнётся с мастера Winly OOBE и локальной учётной записи. Secure Boot оставьте выключенным.</p></div></div>
                  )}
                  {phase === "error" && installError && (
                    <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} /><span>{installError}</span></div>
                  )}
                </>
              )}
              {(phase === "running" || phase === "success" || phase === "error" || logEntries.length > 0) && (
                <div className="installer-log" ref={logRef} role="log" aria-label="Журнал установки" tabIndex={0}>
                  {logEntries.length === 0 ? (
                    <p className="installer-log-empty">Журнал появится после запуска установки.</p>
                  ) : (
                    logEntries.map((entry, index) => (
                      <div className="installer-log-line" data-level={entry.level} key={`${index}-${entry.stage}`}>
                        <span className="installer-log-stage">{entry.stage}</span>
                        <span className="installer-log-text">{entry.message}</span>
                      </div>
                    ))
                  )}
                </div>
              )}
              {phase === "success" && (
                <>
                  <div className="installer-success-actions">
                    <button type="button" className="hub-button primary large" disabled={rebootState === "pending" || rebootState === "sent"} onClick={() => void handleReboot()}>
                      {rebootState === "pending" ? "Запрос перезагрузки…" : rebootState === "sent" ? "Перезагрузка запрошена" : "Перезагрузить компьютер"} <Glyph name={rebootState === "sent" ? "check" : "restart"} size={17} />
                    </button>
                  </div>
                  {rebootState === "sent" && <div className="installer-alert success" role="status"><Glyph name="check_circle" size={16} />Команда перезагрузки отправлена. Если компьютер не перезагрузился, перезагрузите его вручную.</div>}
                  {rebootError && <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} />{rebootError}</div>}
                </>
              )}
              {phase === "error" && (
                <div className="installer-error-actions">
                  <button type="button" className="hub-button secondary" onClick={backToPlan}>Назад к плану</button>
                  <button type="button" className="hub-button primary" onClick={() => void runInstall()}>Повторить установку</button>
                </div>
              )}
            </section>
          )}
        </main>

        <footer className="installer-footer">
          <div className="installer-footer-info">
            {step === 1 && <span className={confirmed && selectedDisk ? "ok" : ""}>{confirmed && selectedDisk ? "Диск подтверждён" : "Требуется подтверждение диска"}</span>}
            {step === 3 && <span className={accountValid ? "ok" : ""}>{accountValid ? "Данные учётной записи корректны" : "Заполните поля учётной записи"}</span>}
            {step === 4 && phase === "idle" && <span>Установка изменит диск {plan.disk || "—"} без возможности отмены</span>}
          </div>
          <div className="installer-footer-actions">
            {footerVisible && step > 0 && (
              <button type="button" className="hub-button secondary" onClick={handleBack} disabled={phase === "running"}>
                <Glyph name="back" size={15} /> Назад
              </button>
            )}
            {footerVisible && step < LAST_STEP && (
              <button type="button" className="hub-button primary" onClick={handleNext} disabled={!canAdvance || themePending}>
                {step === 3 ? "Далее" : step === 2 ? "Далее" : "Далее"} <Glyph name="chevronRight" size={15} />
              </button>
            )}
            {footerVisible && step === LAST_STEP && (
              <button type="button" className="hub-button primary large" onClick={handleNext} disabled={!planReady}>
                Установить Winly <Glyph name="download" size={17} />
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
