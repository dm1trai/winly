import { useEffect, useRef, useState, type FormEvent } from "react";
import { call, errorText, setWindowTitle } from "../bridge";
import { Glyph } from "../Icon";

/**
 * Окно ввода пароля для привилегированных операций (sudo -A).
 * Пароль печатается в stdout процессом-помощником и читается sudo.
 */
export function AskpassMode({ prompt }: { prompt: string }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void setWindowTitle("Контроль учётных записей");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) return;
    if (!password) {
      setError("Введите пароль");
      inputRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await call("askpass_submit", { password });
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };

  const cancel = async () => {
    try {
      await call("askpass_cancel");
    } catch (reason) {
      setError(errorText(reason));
    }
  };

  const readablePrompt = prompt.replace(/^.*?password for\s+/i, "Пароль пользователя ").replace(/[:：]\s*$/, "");

  return (
    <div className="askpass-window" role="dialog" aria-modal="true" aria-labelledby="askpass-title">
      <div className="askpass-head">
        <span className="askpass-shield" aria-hidden="true"><Glyph name="shield" size={26} /></span>
        <div>
          <h1 id="askpass-title">Контроль учётных записей</h1>
          <p>Winly запрашивает права администратора</p>
        </div>
      </div>
      <form className="askpass-body" onSubmit={submit}>
        <p className="askpass-prompt">{readablePrompt || "Введите пароль для выполнения операции"}</p>
        <div className="askpass-field">
          <input
            ref={inputRef}
            type={visible ? "text" : "password"}
            value={password}
            autoComplete="current-password"
            placeholder="Пароль"
            aria-label="Пароль"
            disabled={busy}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button
            type="button"
            className="askpass-reveal"
            aria-label={visible ? "Скрыть пароль" : "Показать пароль"}
            title={visible ? "Скрыть пароль" : "Показать пароль"}
            tabIndex={-1}
            onClick={() => setVisible((value) => !value)}
          >
            <Glyph name={visible ? "lock_open" : "lock"} size={16} />
          </button>
        </div>
        {error && <div className="askpass-error" role="alert"><Glyph name="warning" size={14} />{error}</div>}
        <div className="askpass-actions">
          <button type="button" className="hub-button secondary" disabled={busy} onClick={() => void cancel()}>
            Отмена
          </button>
          <button type="submit" className="hub-button primary" disabled={busy || !password}>
            {busy ? "Проверка…" : "Продолжить"}
          </button>
        </div>
      </form>
    </div>
  );
}
