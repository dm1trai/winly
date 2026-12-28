import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { call, errorText, runWithLogs } from "../bridge";
import { Glyph } from "../Icon";
import type { DebInfo } from "../types";
import "../apps.css";

/* -------------------------------------------------------------------------- */
/*  Вспомогательные функции                                                   */
/* -------------------------------------------------------------------------- */

const ANSI_ESCAPE = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

interface InstallerLogLine {
  text: string;
  tone: "out" | "err";
}

function cleanLogChunk(raw: string): string {
  return raw.replace(ANSI_ESCAPE, "").replace(/\r/g, "");
}

function normalizeDebInfo(next: DebInfo | null | undefined, requestedPath: string): DebInfo {
  const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);
  return {
    path: text(next?.path, requestedPath),
    package: text(next?.package),
    version: text(next?.version),
    architecture: text(next?.architecture),
    maintainer: text(next?.maintainer),
    depends: text(next?.depends),
    description: text(next?.description),
    installedSizeKb:
      typeof next?.installedSizeKb === "number" && Number.isFinite(next.installedSizeKb) ? next.installedSizeKb : 0,
    installedVersion: text(next?.installedVersion),
  };
}

/** «8420» → «8,2 МБ»; неположительное или нечисловое значение → «—». */
function formatSizeKb(kb: number): string {
  if (!Number.isFinite(kb) || kb <= 0) return "—";
  if (kb < 1024) return `${Math.round(kb).toLocaleString("ru-RU")} КБ`;
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
  }
  return `${(mb / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ГБ`;
}

/* -------------------------------------------------------------------------- */
/*  Установщик .deb                                                           */
/* -------------------------------------------------------------------------- */

export function DebInstallerCore() {
  const inputId = useId();
  const hintId = useId();

  const [path, setPath] = useState("");
  const [info, setInfo] = useState<DebInfo | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [log, setLog] = useState<InstallerLogLine[]>([]);
  const [opError, setOpError] = useState<string | null>(null);
  const [installDone, setInstallDone] = useState(false);

  const seqRef = useRef(0);
  const aliveRef = useRef(true);
  const exclusiveRef = useRef(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      seqRef.current += 1;
    };
  }, []);

  const pushLines = useCallback((raw: string, tone: InstallerLogLine["tone"] = "out") => {
    const text = cleanLogChunk(raw);
    if (text === "") return;
    const parts = text.split("\n");
    if (parts.length > 1 && parts[parts.length - 1] === "") parts.pop();
    setLog((prev) => [...prev, ...parts.map((part) => ({ text: part, tone }))]);
  }, []);

  // Автопрокрутка журнала установки к последней строке.
  useEffect(() => {
    const element = logRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [log, installing]);

  const inspect = useCallback(async (target: string): Promise<DebInfo | null> => {
    const seq = ++seqRef.current;
    setInspecting(true);
    setInspectError(null);
    try {
      const next = normalizeDebInfo(await call<DebInfo>("inspect_deb", { path: target }), target);
      if (seq === seqRef.current && aliveRef.current) setInfo(next);
      return next;
    } catch (error) {
      if (seq === seqRef.current && aliveRef.current) {
        setInfo(null);
        setInspectError(errorText(error) || "Не удалось прочитать метаданные пакета");
      }
      return null;
    } finally {
      if (seq === seqRef.current && aliveRef.current) setInspecting(false);
    }
  }, []);

  const target = path.trim();
  const busy = inspecting || installing || browsing;
  const canInspect = target.length > 0 && !busy && info?.path !== target;
  const canInstall = target.length > 0 && !busy;

  const handlePathChange = useCallback((value: string) => {
    // Новый путь отменяет незавершённое чтение метаданных и устаревшие сведения о пакете.
    seqRef.current += 1;
    setInspecting(false);
    setPath(value);
    setInfo((prev) => (prev && prev.path !== value.trim() ? null : prev));
    setInspectError(null);
    setOpError(null);
    setInstallDone(false);
  }, []);

  const handleBrowse = useCallback(async () => {
    if (exclusiveRef.current || installing || inspecting) return;
    exclusiveRef.current = true;
    setBrowsing(true);
    setInspectError(null);
    let picked: string | null = null;
    try {
      picked = await call<string | null>("pick_deb_file");
    } catch (error) {
      if (aliveRef.current) {
        setInspectError(errorText(error) || "Не удалось открыть диалог выбора файла");
      }
      return;
    } finally {
      exclusiveRef.current = false;
      if (aliveRef.current) setBrowsing(false);
    }
    if (!aliveRef.current) return;
    const chosen = typeof picked === "string" ? picked.trim() : "";
    if (chosen === "") return;

    seqRef.current += 1;
    setInspecting(false);
    setPath(chosen);
    setInfo(null);
    setOpError(null);
    setInstallDone(false);
    await inspect(chosen);
  }, [inspect, inspecting, installing]);

  const handleInstall = useCallback(async () => {
    const installTarget = path.trim();
    if (installTarget === "" || exclusiveRef.current || installing || inspecting) return;
    exclusiveRef.current = true;
    seqRef.current += 1;
    setInspecting(false);
    setInstalling(true);
    setOpError(null);
    setInstallDone(false);
    setInspectError(null);
    setLog([]);

    let failure = "";
    let received = false;
    let result: unknown = null;

    try {
      try {
        result = await runWithLogs<string>("install_deb", { path: installTarget }, (line) => {
          if (cleanLogChunk(line).trim() !== "") received = true;
          pushLines(line, "out");
        });
      } catch (error) {
        failure = errorText(error) || "Не удалось установить пакет";
      }
      if (!aliveRef.current) return;

      if (failure) {
        setLog((prev) => [...prev, { text: failure, tone: "err" }]);
        setOpError(failure);
        return;
      }

      // Если бэкенд не присылает helper-log, показываем текстовый результат команды.
      if (!received && typeof result === "string" && result.trim() !== "") pushLines(result, "out");

      setInstallDone(true);

      // После успеха заново читаем метаданные: installedVersion и текущее состояние пакета.
      const fresh = await inspect(installTarget);
      if (!aliveRef.current) return;
      if (!fresh) {
        setInspectError((prev) => prev ?? "Пакет установлен, но обновить сведения о нём не удалось.");
      }
    } finally {
      exclusiveRef.current = false;
      if (aliveRef.current) setInstalling(false);
    }
  }, [inspect, inspecting, installing, path, pushLines]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (target.length > 0 && !inspecting && !installing && !browsing) void inspect(target);
  };

  return (
    <div className="deb-core">
      <div className="deb-field">
        <label className="deb-field-label" htmlFor={inputId}>
          Путь к пакету .deb
        </label>
        <div className="deb-path-row">
          <div className="deb-path-input-wrap">
            <Glyph name="download" size={16} className="deb-path-icon" />
            <input
              id={inputId}
              className="deb-path-input"
              type="text"
              value={path}
              onChange={(event) => handlePathChange(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Выберите файл .deb или введите путь"
              aria-describedby={hintId}
              disabled={installing || browsing}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </div>
          <button
            type="button"
            className="deb-btn deb-btn-secondary"
            onClick={() => {
              if (canInspect) void inspect(target);
            }}
            disabled={!canInspect || inspecting}
            aria-busy={inspecting || undefined}
          >
            {inspecting ? <span className="log-spinner" aria-hidden="true" /> : <Glyph name="shield" size={16} />}
            <span>{inspecting ? "Проверка…" : "Проверить"}</span>
          </button>
          <button
            type="button"
            className="deb-btn deb-btn-secondary"
            onClick={() => void handleBrowse()}
            disabled={installing || inspecting || browsing}
            aria-busy={browsing || undefined}
          >
            {browsing ? <span className="log-spinner" aria-hidden="true" /> : <Glyph name="folder" size={16} />}
            <span>Обзор…</span>
          </button>
        </div>
        <p id={hintId} className="deb-hint">
          Выберите файл на диске или введите путь вручную и нажмите Enter, чтобы проверить пакет.
        </p>
      </div>

      {inspectError ? (
        <div className="deb-alert" role="alert">
          <Glyph name="info" size={15} />
          <span>{inspectError}</span>
        </div>
      ) : null}

      {inspecting ? (
        <div className="deb-meta-card deb-meta-loading" role="status" aria-live="polite">
          <span className="deb-meta-tile" aria-hidden="true">
            <Glyph name="download" size={18} />
          </span>
          <p className="deb-meta-message">
            <span className="log-spinner" aria-hidden="true" />
            <span>Чтение метаданных пакета…</span>
          </p>
        </div>
      ) : info ? (
        <div className="deb-meta-card">
          <span className="deb-meta-tile" aria-hidden="true">
            <Glyph name="download" size={18} />
          </span>
          <dl className="deb-details">
            <div className="deb-detail deb-detail-half">
              <dt>Пакет</dt>
              <dd className="deb-mono deb-detail-package">{info.package || "—"}</dd>
            </div>
            <div className="deb-detail">
              <dt>Версия</dt>
              <dd className="deb-mono">{info.version || "—"}</dd>
            </div>
            <div className="deb-detail">
              <dt>Архитектура</dt>
              <dd className="deb-mono">{info.architecture || "—"}</dd>
            </div>
            <div className="deb-detail">
              <dt>Установленная версия</dt>
              <dd className={`deb-mono${info.installedVersion ? "" : " deb-empty-value"}`}>
                {info.installedVersion || "Не установлена"}
              </dd>
            </div>
            <div className="deb-detail">
              <dt>Размер после установки</dt>
              <dd title={`${info.installedSizeKb.toLocaleString("ru-RU")} КБ`}>{formatSizeKb(info.installedSizeKb)}</dd>
            </div>
            <div className="deb-detail deb-detail-half">
              <dt>Сопровождающий</dt>
              <dd>{info.maintainer || "—"}</dd>
            </div>
            <div className="deb-detail deb-detail-half">
              <dt>Зависимости</dt>
              <dd className="deb-mono">{info.depends || "Нет"}</dd>
            </div>
            <div className="deb-detail deb-detail-half">
              <dt>Описание</dt>
              <dd className="deb-detail-description">{info.description || "Описание не указано"}</dd>
            </div>
            <div className="deb-detail deb-detail-full">
              <dt>Путь к файлу</dt>
              <dd className="deb-mono deb-detail-path">{info.path || target}</dd>
            </div>
          </dl>
        </div>
      ) : (
        <div className="deb-meta-card deb-meta-empty">
          <span className="deb-meta-tile" aria-hidden="true">
            <Glyph name="download" size={18} />
          </span>
          <div className="deb-meta-empty-text">
            <p className="deb-meta-empty-title">Сведения о пакете</p>
            <p className="deb-meta-empty-note">
              Выберите файл .deb или введите путь и нажмите Enter — здесь появятся версия, архитектура, зависимости
              и размер.
            </p>
          </div>
        </div>
      )}

      <div className="deb-action-row">
        <button
          type="button"
          className="deb-btn deb-btn-primary deb-install-btn"
          onClick={() => void handleInstall()}
          disabled={!canInstall}
          aria-busy={installing || undefined}
        >
          {installing ? (
            <span className="log-spinner" aria-hidden="true" />
          ) : (
            <Glyph name="download" size={17} />
          )}
          <span>{installing ? "Установка…" : "Установить пакет"}</span>
        </button>

        {installDone ? (
          <p className="deb-success" role="status" aria-live="polite">
            <Glyph name="check" size={16} strokeWidth={2.2} />
            <span>Пакет{info?.package ? ` «${info.package}»` : ""} установлен</span>
          </p>
        ) : null}

        {opError ? (
          <p className="deb-failure" role="alert">
            <Glyph name="info" size={16} />
            <span>{opError}</span>
          </p>
        ) : null}
      </div>

      <section className="deb-log" aria-label="Журнал установки">
        <header className="deb-log-head">
          <p className="deb-log-title">Журнал установки</p>
          {installing ? (
            <span className="deb-log-status" role="status">
              <span className="log-spinner" aria-hidden="true" />
              <span>Выполняется…</span>
            </span>
          ) : null}
        </header>
        <div
          className="deb-log-body"
          ref={logRef}
          tabIndex={0}
          role="log"
          aria-label="Вывод установки пакета"
          aria-live="polite"
        >
          {log.length === 0 ? (
            <p className="deb-log-empty">
              {installing ? "Ожидание вывода команды…" : "Здесь появится вывод установки пакета."}
            </p>
          ) : (
            log.map((line, index) => (
              <div className={`deb-log-line${line.tone === "err" ? " is-err" : ""}`} key={index}>
                {line.text.length > 0 ? line.text : "\u00a0"}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
