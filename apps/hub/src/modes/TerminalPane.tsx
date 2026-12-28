import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Terminal, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { call, errorText, isTauri, listenEvent } from "../bridge";
import { Glyph } from "../Icon";

const TERMINAL_FONT = '"JetBrains Mono","DejaVu Sans Mono","Cascadia Code",monospace';
const TAB_TITLE_MAX = 28;
const FIT_DEBOUNCE_MS = 60;
const STARTING_HINT_DELAY_MS = 320;
const OUTPUT_BUFFER_LIMIT = 512;
const INPUT_BUFFER_LIMIT = 512;
const ACCENT_FALLBACK = "#4cc2ff";

type OutputPayload = { id: string; data_b64: string };

export interface TerminalPaneHandle {
  /** Вставляет команду в текущую строку ввода, не запуская её (Ctrl+U + текст). */
  insertCommand(command: string): void;
  /** Очищает строку ввода и выполняет команду (Ctrl+U + текст + Enter). */
  runCommand(command: string): void;
  /** Очищает экран (Ctrl+L в PTY; в preview без PTY — локально). */
  clearScreen(): void;
  focus(): void;
}

export interface TerminalPaneProps {
  /** Активна ли вкладка. Скрытые панели остаются смонтированными (display: none). */
  active: boolean;
  /** Accent темы Winly: курсор, выделение, рамка. */
  accent: string;
  ref?: Ref<TerminalPaneHandle>;
  onTitleChange?: (title: string) => void;
  onResize?: (cols: number, rows: number) => void;
}

export function normalizeAccent(value: string | null | undefined): string {
  if (typeof value !== "string") return ACCENT_FALLBACK;
  const trimmed = value.trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(trimmed) ? trimmed : ACCENT_FALLBACK;
}

function accentRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Палитра xterm: прозрачный фон под стеклянной карточкой, яркий текст, спокойные ANSI-цвета. */
function buildTerminalTheme(accent: string): ITheme {
  return {
    foreground: "#e9f1ff",
    background: "rgba(8, 14, 28, 0.46)",
    cursor: accent,
    cursorAccent: "#05101f",
    selectionBackground: accentRgba(accent, 0.3),
    selectionInactiveBackground: accentRgba(accent, 0.15),
    scrollbarSliderBackground: "rgba(150, 195, 255, 0.14)",
    scrollbarSliderHoverBackground: "rgba(150, 195, 255, 0.26)",
    scrollbarSliderActiveBackground: "rgba(150, 195, 255, 0.38)",
    black: "#1d2b47",
    red: "#ff6b7a",
    green: "#4fd6a4",
    yellow: "#f2c56b",
    blue: "#5aa7ff",
    magenta: "#ef8fc4",
    cyan: "#3fd8e8",
    white: "#c5d5ee",
    brightBlack: "#42597f",
    brightRed: "#ff92a0",
    brightGreen: "#82f0c8",
    brightYellow: "#ffdd99",
    brightBlue: "#8ec7ff",
    brightMagenta: "#ffb0d9",
    brightCyan: "#86ecf6",
    brightWhite: "#f4f8ff",
  };
}

function decodeBase64(dataB64: string): Uint8Array {
  const bin = atob(dataB64);
  return Uint8Array.from(bin, (char) => char.charCodeAt(0));
}

export function TerminalPane({ active, accent, onTitleChange, onResize, ref }: TerminalPaneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sessionRef = useRef<string | null>(null);
  const inputQueueRef = useRef<string[]>([]);
  const dimsRef = useRef({ cols: 0, rows: 0 });
  const fitTimerRef = useRef<number | null>(null);
  const callbackRef = useRef<{
    accent: string;
    onResize?: (cols: number, rows: number) => void;
    onTitleChange?: (title: string) => void;
  }>({ accent });

  const [attempt, setAttempt] = useState(0);
  const [bootError, setBootError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // Свежие колбэки и accent для обработчиков xterm без пересоздания сессии.
  useEffect(() => {
    callbackRef.current.accent = accent;
    callbackRef.current.onResize = onResize;
    callbackRef.current.onTitleChange = onTitleChange;
  });

  // Живое обновление accent (курсор, выделение) без перезапуска PTY.
  useEffect(() => {
    const term = termRef.current;
    if (term) term.options.theme = buildTerminalTheme(normalizeAccent(accent));
  }, [accent]);

  const sendInput = useCallback((data: string) => {
    const id = sessionRef.current;
    if (!id) {
      // PTY ещё создаётся — придержим ввод и отправим после terminal_create.
      const queue = inputQueueRef.current;
      if (queue.length < INPUT_BUFFER_LIMIT) queue.push(data);
      return;
    }
    void call<boolean>("terminal_write", { id, data }).catch((error) => {
      console.warn("Winly Terminal: не удалось отправить данные в PTY", error);
    });
  }, []);

  const fitNow = useCallback(() => {
    const term = termRef.current;
    const fit = fitRef.current;
    const host = hostRef.current;
    if (!term || !fit || !host) return;
    // Скрытая вкладка (display: none) имеет нулевой размер — подгонять нечего.
    if (host.clientWidth < 2 || host.clientHeight < 2) return;
    try {
      fit.fit();
    } catch {
      return;
    }
    const cols = term.cols;
    const rows = term.rows;
    if (cols < 2 || rows < 1) return;
    const prev = dimsRef.current;
    if (prev.cols === cols && prev.rows === rows) return;
    dimsRef.current = { cols, rows };
    callbackRef.current.onResize?.(cols, rows);
    const id = sessionRef.current;
    if (id) {
      void call<boolean>("terminal_resize", { id, cols, rows }).catch(() => undefined);
    }
  }, []);

  const scheduleFit = useCallback(() => {
    if (fitTimerRef.current !== null) window.clearTimeout(fitTimerRef.current);
    fitTimerRef.current = window.setTimeout(() => {
      fitTimerRef.current = null;
      fitNow();
    }, FIT_DEBOUNCE_MS);
  }, [fitNow]);

  // Создание xterm и PTY-сессии. Пересоздаётся только при монтировании и по кнопке «Повторить».
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let unlisten: (() => void) | null = null;
    let createdId: string | null = null;
    let createdDims = { cols: 0, rows: 0 };
    let pendingOutput: OutputPayload[] = [];
    let hintTimer: number | null = null;

    setBootError(null);
    setStarting(false);

    const term = new Terminal({
      fontFamily: TERMINAL_FONT,
      fontSize: 14,
      lineHeight: 1.32,
      letterSpacing: 0.2,
      cursorBlink: true,
      cursorStyle: "bar",
      scrollback: 8000,
      allowTransparency: true,
      theme: buildTerminalTheme(normalizeAccent(callbackRef.current.accent)),
      drawBoldTextInBrightColors: true,
      rightClickSelectsWord: true,
      smoothScrollDuration: 0,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon());

    termRef.current = term;
    fitRef.current = fit;
    sessionRef.current = null;
    inputQueueRef.current = [];
    dimsRef.current = { cols: 0, rows: 0 };

    try {
      term.open(host);
    } catch (error) {
      termRef.current = null;
      fitRef.current = null;
      try {
        term.dispose();
      } catch {
        /* терминал не успел открыться */
      }
      setBootError(errorText(error));
      return;
    }

    // Первичная подгонка под контейнер (padding 14px 16px уже учтён родителем).
    fitNow();

    const dataSub = term.onData((data) => sendInput(data));
    const titleSub = term.onTitleChange((title) => {
      const next = title.replace(/\s+/g, " ").trim().slice(0, TAB_TITLE_MAX).trim();
      if (next) callbackRef.current.onTitleChange?.(next);
    });

    const observer = new ResizeObserver(() => scheduleFit());
    observer.observe(host);
    window.addEventListener("resize", scheduleFit);

    hintTimer = window.setTimeout(() => {
      hintTimer = null;
      if (!disposed && !sessionRef.current) setStarting(true);
    }, STARTING_HINT_DELAY_MS);

    const writeBase64 = (dataB64: string) => {
      try {
        term.write(decodeBase64(dataB64));
      } catch (error) {
        console.warn("Winly Terminal: не удалось декодировать вывод PTY", error);
      }
    };

    const handleOutput = (payload: OutputPayload) => {
      if (disposed || !payload || typeof payload.id !== "string" || typeof payload.data_b64 !== "string") return;
      if (!createdId) {
        // Событие могло прийти раньше ответа terminal_create — придержим до получения id.
        if (pendingOutput.length < OUTPUT_BUFFER_LIMIT) pendingOutput.push({ id: payload.id, data_b64: payload.data_b64 });
        return;
      }
      if (payload.id !== createdId) return;
      writeBase64(payload.data_b64);
    };

    void (async () => {
      try {
        // Подписка ДО terminal_create, чтобы не потерять первый вывод оболочки.
        unlisten = await listenEvent<OutputPayload>("terminal-output", handleOutput);
        if (disposed) {
          try {
            unlisten();
          } catch {
            /* уже отписаны */
          }
          unlisten = null;
          return;
        }

        createdDims = { cols: term.cols, rows: term.rows };
        const session = await call<{ id: string }>("terminal_create", { cols: createdDims.cols, rows: createdDims.rows });
        const id = session && typeof session.id === "string" ? session.id : "";

        if (disposed) {
          if (id) {
            void call<boolean>("terminal_close", { id }).catch(() => undefined);
          }
          return;
        }
        if (!id) throw new Error("Бэкенд не вернул идентификатор PTY-сессии");

        createdId = id;
        sessionRef.current = id;
        if (hintTimer !== null) {
          window.clearTimeout(hintTimer);
          hintTimer = null;
        }
        setStarting(false);

        // Вывод, пришедший до ответа terminal_create: только наш id, чужие сессии отбрасываем.
        const buffered = pendingOutput;
        pendingOutput = [];
        for (const chunk of buffered) {
          if (chunk.id === id) writeBase64(chunk.data_b64);
        }

        // Ввод, набранный до готовности PTY.
        const queued = inputQueueRef.current;
        inputQueueRef.current = [];
        for (const data of queued) {
          void call<boolean>("terminal_write", { id, data }).catch((error) => {
            console.warn("Winly Terminal: не удалось отправить ввод в PTY", error);
          });
        }

        // Размер терминала мог измениться, пока создавалась сессия.
        if (term.cols !== createdDims.cols || term.rows !== createdDims.rows) {
          void call<boolean>("terminal_resize", { id, cols: term.cols, rows: term.rows }).catch(() => undefined);
        }
      } catch (error) {
        if (disposed) return;
        if (hintTimer !== null) {
          window.clearTimeout(hintTimer);
          hintTimer = null;
        }
        setStarting(false);
        setBootError(errorText(error));
      }
    })();

    // После загрузки веб-шрифтов метрики символов могут измениться — подгоняемся ещё раз.
    if (typeof document !== "undefined" && document.fonts && typeof document.fonts.ready?.then === "function") {
      document.fonts.ready
        .then(() => {
          if (!disposed) scheduleFit();
        })
        .catch(() => undefined);
    }

    return () => {
      disposed = true;
      if (hintTimer !== null) window.clearTimeout(hintTimer);
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
      observer.disconnect();
      window.removeEventListener("resize", scheduleFit);
      dataSub.dispose();
      titleSub.dispose();
      if (unlisten) {
        try {
          unlisten();
        } catch {
          /* уже отписаны */
        }
        unlisten = null;
      }
      const id = createdId;
      createdId = null;
      sessionRef.current = null;
      termRef.current = null;
      fitRef.current = null;
      inputQueueRef.current = [];
      try {
        term.dispose();
      } catch {
        /* уже освобождён */
      }
      if (id) {
        void call<boolean>("terminal_close", { id }).catch(() => undefined);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // Скрытые вкладки остаются в DOM; при активации — fit() и фокус.
  useEffect(() => {
    if (!active) return;
    const raf = window.requestAnimationFrame(() => {
      fitNow();
      termRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [active, fitNow]);

  useImperativeHandle(
    ref,
    () => ({
      insertCommand(command: string) {
        sendInput("\x15" + command);
        termRef.current?.focus();
      },
      runCommand(command: string) {
        sendInput("\x15" + command + "\r");
        termRef.current?.focus();
      },
      clearScreen() {
        sendInput("\x0c");
        // В preview нет настоящего PTY (эмулятор игнорирует ^L), поэтому чистим буфер локально.
        // В Tauri команда уходит в bash как Ctrl+L, и оболочка перерисовывает приглашение.
        if (!isTauri) termRef.current?.clear();
        termRef.current?.focus();
      },
      focus() {
        termRef.current?.focus();
      },
    }),
    [sendInput],
  );

  return (
    <div className={`tm-pane${active ? " is-active" : ""}`} aria-hidden={active ? undefined : true}>
      <div className="tm-pane-inner">
        <div className="tm-term-host" ref={hostRef} />
      </div>
      {starting && !bootError ? (
        <div className="tm-pane-note" role="status">
          Запуск оболочки…
        </div>
      ) : null}
      {bootError ? (
        <div className="tm-pane-error" role="alert">
          <div className="tm-pane-error-box">
            <span className="tm-pane-error-icon">
              <Glyph name="terminal" size={18} />
            </span>
            <div className="tm-pane-error-body">
              <p className="tm-pane-error-title">Не удалось запустить терминал</p>
              <p className="tm-pane-error-text">{bootError}</p>
            </div>
            <button type="button" className="tm-btn tm-btn-ghost tm-btn-sm" onClick={() => setAttempt((value) => value + 1)}>
              Повторить
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
