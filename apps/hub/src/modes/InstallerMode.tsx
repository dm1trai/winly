import { useCallback, useEffect, useRef, useState } from "react";
import { call, errorText, listenEvent, setWindowTitle } from "../bridge";
import { Glyph } from "../Icon";
import type { ModeProps } from "../mode-props";
import type { DiskInfo, InstallLogEvent, InstallPlan, InstallSummary } from "../types";
import "../installer.css";

const STEPS = [
  { id: "welcome", label: "Приветствие" },
  { id: "disk", label: "Диск" },
  { id: "confirm", label: "Подтверждение" },
  { id: "install", label: "Установка" },
];

const MIN_DISK_BYTES = 16 * 1024 * 1024 * 1024;

function formatGib(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0";
  const gib = bytes / 1024 ** 3;
  return gib >= 100 ? Math.round(gib).toString() : gib.toFixed(1).replace(/\.0$/, "");
}

function transportLabel(transport: string): string {
  switch (transport) {
    case "nvme": return "NVMe";
    case "virtio": return "виртуальный диск";
    case "usb": return "USB";
    case "sata": return "SATA";
    case "ide": return "IDE";
    case "mmc": return "eMMC";
    default: return transport || "накопитель";
  }
}

function normalizeLogEvent(payload: unknown): InstallLogEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = payload as Record<string, unknown>;
  const percent = Number(raw.percent);
  return {
    stage: typeof raw.stage === "string" ? raw.stage : "log",
    message: typeof raw.message === "string" ? raw.message : "",
    percent: Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0,
    level: typeof raw.level === "string" ? raw.level : "info",
  };
}

type Phase = "idle" | "running" | "success" | "error";

/**
 * Установщик Winly. Спрашивает только диск и подтверждение стирания:
 * логин, пароль и имя компьютера задаются позже в OOBE при первом запуске.
 */
export function InstallerMode({ theme }: ModeProps) {
  const [step, setStep] = useState(0);
  const [summary, setSummary] = useState<InstallSummary | null>(null);
  const [disks, setDisks] = useState<DiskInfo[]>([]);
  const [diskStatus, setDiskStatus] = useState<"loading" | "ready" | "error">("loading");
  const [diskError, setDiskError] = useState<string | null>(null);
  const [selectedDisk, setSelectedDisk] = useState<string>("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [currentStage, setCurrentStage] = useState("");
  const [currentMessage, setCurrentMessage] = useState("");
  const [logEntries, setLogEntries] = useState<InstallLogEvent[]>([]);
  const [installError, setInstallError] = useState<string | null>(null);
  const [rebootState, setRebootState] = useState<"idle" | "pending" | "sent">("idle");
  const [rebootError, setRebootError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);
  const runningRef = useRef(false);

  useEffect(() => {
    void setWindowTitle("Установка Winly");
  }, []);

  const loadMedia = useCallback(async () => {
    setDiskStatus("loading");
    setDiskError(null);
    try {
      const [nextSummary, nextDisks] = await Promise.all([
        call<InstallSummary>("get_install_summary"),
        call<DiskInfo[]>("list_disks"),
      ]);
      setSummary(nextSummary);
      const list = Array.isArray(nextDisks) ? nextDisks : [];
      setDisks(list);
      setDiskStatus("ready");
      setSelectedDisk((previous) => {
        if (previous && list.some((disk) => disk.path === previous && !disk.live)) return previous;
        const usable = list.filter((disk) => !disk.live && disk.sizeBytes >= MIN_DISK_BYTES);
        return usable.length === 1 ? usable[0].path : "";
      });
    } catch (reason) {
      setDiskError(errorText(reason));
      setDiskStatus("error");
    }
  }, []);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia, attempt]);

  useEffect(() => {
    const element = logRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [logEntries]);

  const disk = disks.find((item) => item.path === selectedDisk) || null;
  const diskReady = Boolean(disk && !disk.live && disk.sizeBytes >= MIN_DISK_BYTES);
  const firmware = summary?.efi ? "uefi" : "bios";

  const runInstall = useCallback(async () => {
    if (runningRef.current || !diskReady || !disk) return;
    runningRef.current = true;
    setStep(3);
    setPhase("running");
    setProgress(0);
    setCurrentStage("");
    setCurrentMessage("");
    setInstallError(null);
    setLogEntries([]);
    const plan: InstallPlan = {
      disk: disk.path,
      firmware,
      edition: theme.edition,
      colorMode: theme.colorMode,
      accent: theme.accent,
      locale: "ru_RU.UTF-8",
      keymap: "us",
      timezone: "Asia/Novosibirsk",
    };
    let unlisten: (() => void) | null = null;
    try {
      unlisten = await listenEvent<InstallLogEvent>("install-log", (payload) => {
        const event = normalizeLogEvent(payload);
        if (!event) return;
        setLogEntries((previous) => [...previous.slice(-220), event]);
        setProgress((previous) => Math.max(previous, event.percent));
        if (event.stage) setCurrentStage(event.stage);
        if (event.message) setCurrentMessage(event.message);
      });
    } catch {
      // Журнал не обязателен: установка всё равно идёт.
    }
    try {
      await call<string>("start_install", { plan });
      setProgress(100);
      setPhase("success");
    } catch (reason) {
      setPhase("error");
      setInstallError(errorText(reason));
    } finally {
      if (unlisten) unlisten();
      runningRef.current = false;
    }
  }, [disk, diskReady, firmware, theme.accent, theme.colorMode, theme.edition]);

  const handleReboot = async () => {
    if (rebootState !== "idle") return;
    setRebootState("pending");
    setRebootError(null);
    try {
      await call("power_action", { action: "reboot" });
      setRebootState("sent");
    } catch (reason) {
      setRebootError(errorText(reason));
      setRebootState("idle");
    }
  };

  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [step, phase]);

  const percentValue = Math.max(0, Math.min(100, Math.round(progress)));
  const busy = phase === "running";

  return (
    <div className={`installer-mode ed-${theme.edition} mode-${theme.colorMode}`}>
      <div className="installer-backdrop" aria-hidden="true"><span /><span /></div>
      <div className="installer-shell">
        <header className="installer-header">
          <div className="installer-brand">
            <img src="./logo/winly-mark.svg" width={40} height={40} alt="" />
            <div>
              <strong>Установка Winly</strong>
              <span>Winly 1.0.0 · Debian 13.8 trixie · {summary?.firmware || (theme.edition === "11" ? "Winly 11" : "Winly 10")}</span>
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

        <main className="installer-main">
          {step === 0 && (
            <section className="installer-step installer-welcome">
              <img className="installer-welcome-mark" src="./logo/winly-mark.svg" width={88} height={88} alt="" />
              <div className="installer-step-head">
                <span className="installer-eyebrow">Winly 1.0.0 · Debian 13.8 trixie</span>
                <h1 ref={headingRef} tabIndex={-1}>Добро пожаловать в Winly</h1>
                <p>
                  Система будет установлена на выбранный диск целиком. Пользователь, пароль и имя компьютера
                  настраиваются при первом запуске — как в OOBE Windows.
                </p>
              </div>
              {summary && (
                <div className="installer-boot-summary">
                  <span><Glyph name="monitor" size={17} /> Загрузка: <strong>{summary.firmware}</strong></span>
                  <span><Glyph name="memory" size={17} /> Память: <strong>{Math.round((summary.memoryKb / 1024 / 1024) * 10) / 10} ГиБ</strong></span>
                  <span><Glyph name="terminal" size={17} /> Ядро: <strong>{summary.kernel}</strong></span>
                </div>
              )}
              <div className="installer-info-strip">
                <Glyph name="info" size={16} />
                <span>Установщик не спрашивает логин и пароль — только диск и подтверждение. Аккаунт создаётся в мастере первого запуска.</span>
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">Шаг 2 из 4</span>
                <h1 ref={headingRef} tabIndex={-1}>Выберите диск для Winly</h1>
                <p>Нужен чистый диск или виртуальная машина. Разметка: GPT, EFI-раздел 512 МиБ, корень ext4 и swapfile.</p>
              </div>
              {diskStatus === "loading" ? (
                <div className="installer-inline-status"><span className="hub-spinner dark" /> Поиск дисков…</div>
              ) : diskStatus === "error" ? (
                <div className="installer-alert error" role="alert">
                  <Glyph name="warning" size={16} /><span>{diskError || "Не удалось получить список дисков"}</span>
                  <button type="button" className="hub-button secondary compact" onClick={() => setAttempt((value) => value + 1)}>Повторить</button>
                </div>
              ) : disks.length === 0 ? (
                <div className="installer-empty"><Glyph name="memory" size={26} /><strong>Диски не найдены</strong><span>Установщику нужен отдельный диск или виртуальный диск не меньше 16 ГиБ.</span></div>
              ) : (
                <div className="installer-disk-list" role="radiogroup" aria-label="Диски">
                  {disks.map((item) => {
                    const selected = selectedDisk === item.path;
                    const tooSmall = item.sizeBytes < MIN_DISK_BYTES;
                    const disabled = item.live || tooSmall;
                    return (
                      <button
                        key={item.path}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={disabled}
                        className={`installer-disk${selected ? " selected" : ""}${item.live ? " is-live" : ""}`}
                        onClick={() => setSelectedDisk(item.path)}
                      >
                        <span className="installer-disk-icon"><Glyph name="memory" size={22} /></span>
                        <span className="installer-disk-copy">
                          <strong>{item.path} · {item.model || "Диск"}</strong>
                          <small>
                            {formatGib(item.sizeBytes)} ГиБ · {transportLabel(item.transport)}
                            {item.live ? " · загрузочный носитель live-среды" : tooSmall ? " · слишком маленький (нужно ≥ 16 ГиБ)" : ""}
                          </small>
                        </span>
                        <span className="installer-disk-radio" aria-hidden="true">{selected && <Glyph name="check" size={13} />}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {diskStatus === "ready" && disks.length > 0 && !disks.some((item) => !item.live && item.sizeBytes >= MIN_DISK_BYTES) && (
                <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} />Нет диска, доступного для установки (нужен отдельный диск ≥ 16 ГиБ).</div>
              )}
            </section>
          )}

          {step === 2 && disk && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">Шаг 3 из 4</span>
                <h1 ref={headingRef} tabIndex={-1}>Подтвердите установку</h1>
                <p>Проверьте диск. После начала установки отменить её или сохранить данные будет нельзя.</p>
              </div>
              <div className="installer-plan">
                <div className="installer-plan-row"><span>Целевой диск</span><strong>{disk.path} · {disk.model || "Диск"} · {formatGib(disk.sizeBytes)} ГиБ</strong></div>
                <div className="installer-plan-row"><span>Режим загрузки</span><strong>{summary?.firmware || firmware} · {summary?.efi ? "UEFI" : "Legacy BIOS"}</strong></div>
                <div className="installer-plan-row"><span>Редакция</span><strong>Winly {theme.edition} · {theme.colorMode === "dark" ? "тёмная" : "светлая"} тема</strong></div>
                <div className="installer-plan-row"><span>Язык и регион</span><strong>Русский · US · Asia/Novosibirsk</strong></div>
                <div className="installer-plan-row"><span>Учётная запись</span><strong>Будет создана в мастере первого запуска</strong></div>
              </div>
              <div className="installer-danger-box" role="alert">
                <Glyph name="warning" size={20} />
                <div>
                  <strong>Все данные на диске {disk.path} будут безвозвратно удалены</strong>
                  <p>Будут созданы новые таблица разделов GPT, EFI-раздел, корневой ext4 и swapfile. Существующие ОС, файлы и разделы не сохраняются.</p>
                </div>
              </div>
            </section>
          )}

          {step === 3 && (
            <section className="installer-step">
              <div className="installer-step-head">
                <span className="installer-eyebrow">{phase === "running" ? "Идёт установка" : phase === "success" ? "Готово" : phase === "error" ? "Ошибка установки" : "Шаг 4 из 4"}</span>
                <h1 ref={headingRef} tabIndex={-1}>
                  {phase === "running" ? "Устанавливаем Winly" : phase === "success" ? "Winly установлена" : phase === "error" ? "Установка не завершена" : "Установка Winly"}
                </h1>
                <p>
                  {phase === "running" ? (currentMessage || "Подготовка установщика…") :
                    phase === "success" ? "Система записана на диск. Извлеките установочный носитель и перезагрузите компьютер." :
                      phase === "error" ? (installError || "Установщик завершился с ошибкой. Журнал ниже поможет понять причину.") :
                        (currentMessage || "Запуск установщика…")}
                </p>
              </div>
              {phase !== "error" && (
                <div className="installer-progress">
                  <div className="installer-progress-head"><span>{currentStage || (phase === "success" ? "Готово" : "Подготовка")}</span><strong>{percentValue}%</strong></div>
                  <div className="installer-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentValue}>
                    <span style={{ width: `${percentValue}%` }} />
                  </div>
                  {phase === "running" && <small>{currentMessage || "Ожидание первых сообщений установщика…"}</small>}
                </div>
              )}
              {phase === "success" && (
                <div className="installer-success-banner">
                  <span><Glyph name="check" size={26} /></span>
                  <div>
                    <strong>Установка завершена успешно</strong>
                    <p>При первом запуске откроется мастер Winly OOBE: он создаст вашу учётную запись, задаст пароль и имя компьютера. Secure Boot оставьте выключенным.</p>
                  </div>
                </div>
              )}
              {phase === "error" && installError && (
                <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} /><span>{installError}</span></div>
              )}
              {(phase !== "idle" || logEntries.length > 0) && (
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
                    <button type="button" className="hub-button primary large" disabled={rebootState !== "idle"} onClick={() => void handleReboot()}>
                      {rebootState === "pending" ? "Запрос перезагрузки…" : rebootState === "sent" ? "Перезагрузка запрошена" : "Перезагрузить компьютер"}
                      <Glyph name={rebootState === "sent" ? "check" : "restart"} size={17} />
                    </button>
                  </div>
                  {rebootState === "sent" && <div className="installer-alert success" role="status"><Glyph name="check_circle" size={16} />Команда перезагрузки отправлена. Если компьютер не перезагрузился, перезагрузите его вручную.</div>}
                  {rebootError && <div className="installer-alert error" role="alert"><Glyph name="warning" size={16} />{rebootError}</div>}
                </>
              )}
              {phase === "error" && (
                <div className="installer-error-actions">
                  <button type="button" className="hub-button secondary" onClick={() => { setPhase("idle"); setStep(2); }}>Назад к выбору диска</button>
                  <button type="button" className="hub-button primary" onClick={() => void runInstall()}>Повторить установку</button>
                </div>
              )}
            </section>
          )}
        </main>

        <footer className="installer-footer">
          <div className="installer-footer-info">
            {step === 0 && <span>Установка на весь диск · без dual-boot</span>}
            {step === 1 && <span className={diskReady ? "ok" : ""}>{disk && diskReady ? `Выбран диск ${disk.path}` : "Выберите диск для установки"}</span>}
            {step === 2 && <span>Диск {disk?.path || "—"} будет полностью очищен</span>}
            {step === 3 && phase === "running" && <span>Не выключайте компьютер во время установки</span>}
          </div>
          <div className="installer-footer-actions">
            {step > 0 && step < 3 && (
              <button type="button" className="hub-button secondary" disabled={busy} onClick={() => { if (step === 2 && phase === "idle") { setStep(1); } else { setStep((value) => Math.max(0, value - 1)); } }}>
                <Glyph name="back" size={15} /> Назад
              </button>
            )}
            {step === 0 && (
              <button type="button" className="hub-button primary large" onClick={() => setStep(1)}>
                Начать установку <Glyph name="chevronRight" size={16} />
              </button>
            )}
            {step === 1 && (
              <button type="button" className="hub-button primary" disabled={!diskReady} onClick={() => setStep(2)}>
                Далее <Glyph name="chevronRight" size={15} />
              </button>
            )}
            {step === 2 && (
              <button type="button" className="hub-button danger large" onClick={() => void runInstall()}>
                Стереть диск и установить <Glyph name="download" size={17} />
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
