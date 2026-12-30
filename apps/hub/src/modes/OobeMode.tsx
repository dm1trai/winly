import { useCallback, useEffect, useState, type FormEvent } from "react";
import { call, errorText, setWindowTitle } from "../bridge";
import { Glyph } from "../Icon";
import type { ModeProps } from "../mode-props";
import { defaultAccent } from "../theme";
import type { NetworkState, ThemeConfig } from "../types";
import "../installer.css";

const STEPS = ["Приветствие", "Сеть", "Учётная запись", "Готово"];

/**
 * Winly OOBE — аналог первичной настройки Windows при первом запуске
 * установленной системы: тема, сеть, локальная учётная запись, имя компьютера.
 */
export function OobeMode({ bootstrap, theme, onThemeChange }: ModeProps) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const [network, setNetwork] = useState<NetworkState | null>(null);
  const [networkLoading, setNetworkLoading] = useState(false);
  const [networkMessage, setNetworkMessage] = useState<string | null>(null);
  const [selectedSsid, setSelectedSsid] = useState<string | null>(null);
  const [wifiPassword, setWifiPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const initialFullName = bootstrap.user.fullName && bootstrap.user.fullName !== "Winly" ? bootstrap.user.fullName : "";
  const initialHostname = bootstrap.hostname && bootstrap.hostname !== "winly" ? bootstrap.hostname : "winly-pc";
  const [fullName, setFullName] = useState(initialFullName);
  const [username, setUsername] = useState(bootstrap.user.name && bootstrap.user.name !== "root" ? bootstrap.user.name : "winly");
  const [hostname, setHostname] = useState(initialHostname);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [appliedUsername, setAppliedUsername] = useState<string | null>(null);

  useEffect(() => {
    void setWindowTitle(step === 3 && !done ? "Начальная настройка Winly — Готово" : "Начальная настройка Winly");
  }, [step, done]);

  const loadNetwork = useCallback(async () => {
    setNetworkLoading(true);
    try {
      const next = await call<NetworkState>("get_network_state");
      setNetwork(next);
      if (next.error) setError(next.error);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setNetworkLoading(false);
    }
  }, []);

  useEffect(() => {
    if (step === 1 && !network) void loadNetwork();
  }, [step, network, loadNetwork]);

  const applyTheme = async (patch: Partial<ThemeConfig>) => {
    try {
      setError(null);
      await onThemeChange({ ...theme, ...patch });
    } catch (reason) {
      setError(errorText(reason));
    }
  };

  const pickEdition = (edition: ThemeConfig["edition"]) => {
    if (edition === theme.edition) return;
    void applyTheme({ edition, accent: defaultAccent(edition, theme.colorMode) });
  };

  const pickMode = (colorMode: ThemeConfig["colorMode"]) => {
    if (colorMode === theme.colorMode) return;
    const usesDefault = theme.accent.toLowerCase() === defaultAccent(theme.edition, theme.colorMode);
    void applyTheme({ colorMode, ...(usesDefault ? { accent: defaultAccent(theme.edition, colorMode) } : {}) });
  };

  const toggleWifi = async () => {
    if (!network || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await call<NetworkState>("set_wifi_radio", { enabled: !network.wifiEnabled });
      setNetwork(next);
      setNetworkMessage(next.wifiEnabled ? "Wi‑Fi включён" : "Wi‑Fi выключен");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const scan = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setNetwork(await call<NetworkState>("scan_wifi"));
      setNetworkMessage("Список сетей обновлён");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const connectWifi = async (ssid: string, secured: boolean) => {
    if (busy) return;
    if (selectedSsid !== ssid) {
      setSelectedSsid(ssid);
      if (secured) return;
    }
    setBusy(true);
    setError(null);
    setNetworkMessage(null);
    try {
      const next = await call<NetworkState>("connect_wifi", { ssid, password: secured ? wifiPassword : "" });
      setNetwork(next);
      setSelectedSsid(null);
      setWifiPassword("");
      setNetworkMessage(`Подключено к «${next.connection || ssid}»`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const validateAccount = (): string | null => {
    if (fullName.trim().length < 2) return "Полное имя должно содержать минимум 2 символа";
    if (!/^[a-z_][a-z0-9_-]{0,31}$/.test(username.trim()) || username.trim() === "root") return "Имя пользователя: строчные латинские буквы, цифры, _ и -, до 32 символов, не root";
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(hostname.trim()) || hostname.trim().endsWith("-")) return "Имя компьютера: строчные латинские буквы, цифры и дефис (2–63), без дефиса в конце";
    if (password.length < 8) return "Пароль должен быть не короче 8 символов";
    if (password.length > 128) return "Пароль слишком длинный";
    if (password !== confirm) return "Пароли не совпадают";
    return null;
  };

  const saveAccount = async (event?: FormEvent) => {
    event?.preventDefault();
    const problem = validateAccount();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await call("oobe_apply_account", {
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        hostname: hostname.trim().toLowerCase(),
        password,
      });
      setAppliedUsername(username.trim().toLowerCase());
      setPassword("");
      setConfirm("");
      setStep(3);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await call("finish_oobe");
      setDone(true);
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  };

  const networks = [...(network?.wifiNetworks ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || b.signal - a.signal);
  const oobeEdition = theme.edition;
  const shownUser = appliedUsername || username.trim();

  return (
    <div className={`oobe-mode ed-${oobeEdition} mode-${theme.colorMode}`}>
      <div className="oobe-backdrop" aria-hidden="true">
        <img src={`./wallpapers/win${oobeEdition}-${theme.colorMode}.svg`} alt="" />
      </div>
      <div className="oobe-brand">
        <img src="./logo/winly-mark.svg" width={36} height={36} alt="" />
        <span>Winly {bootstrap.version}</span>
      </div>

      <div className="oobe-progress" aria-label={`Шаг ${Math.min(step + 1, 4)} из 4`}>
        {STEPS.map((label, index) => (
          <div key={label} className={`oobe-step${index === step && !done ? " active" : ""}${index < step || done ? " passed" : ""}`}>
            <span>{index < step || done ? <Glyph name="check" size={12} /> : index + 1}</span>
            <small>{label}</small>
          </div>
        ))}
      </div>

      <section className={`oobe-card${step === 0 ? " oobe-card-welcome" : ""}`}>
        {done ? (
          <div className="oobe-done">
            <div className="oobe-done-icon"><Glyph name="check" size={34} /></div>
            <h1>Winly готов к работе</h1>
            <p>Учётная запись <strong>{shownUser}</strong> настроена, компьютер называется <strong>{hostname.trim()}</strong>. Сейчас рабочий стол откроется автоматически.</p>
            <p className="oobe-hint">Если сеанс не переключился, перезагрузите компьютер.</p>
            <div className="oobe-actions">
              <button type="button" className="hub-button primary" disabled={busy} onClick={() => call<string>("power_action", { action: "reboot" }).catch((reason) => setError(errorText(reason)))}>
                <Glyph name="restart" size={16} /> Перезагрузить компьютер
              </button>
            </div>
          </div>
        ) : step === 0 ? (
          <>
            <span className="oobe-eyebrow">Первый запуск</span>
            <h1>Добро пожаловать в Winly</h1>
            <p className="oobe-lead">Выберите, как будет выглядеть система. Всё можно поменять позже в «Параметрах».</p>
            <div className="oobe-edition-grid" role="radiogroup" aria-label="Редакция Winly">
              {(["11", "10"] as const).map((edition) => (
                <button
                  key={edition}
                  type="button"
                  role="radio"
                  aria-checked={theme.edition === edition}
                  className={`oobe-edition${theme.edition === edition ? " selected" : ""}`}
                  onClick={() => pickEdition(edition)}
                >
                  <img src={`./wallpapers/win${edition}-${theme.colorMode}.svg`} alt="" />
                  <span><strong>Winly {edition}</strong><small>{edition === "11" ? "Современный Fluent-стиль" : "Классический стиль Windows 10"}</small></span>
                  <i aria-hidden="true">{theme.edition === edition && <Glyph name="check" size={12} />}</i>
                </button>
              ))}
            </div>
            <div className="oobe-theme-row">
              <span>Цветовая тема</span>
              <div className="segmented-control" role="group" aria-label="Цветовая тема">
                <button type="button" className={theme.colorMode === "light" ? "active" : ""} aria-pressed={theme.colorMode === "light"} onClick={() => pickMode("light")}><Glyph name="brightness" size={16} /> Светлая</button>
                <button type="button" className={theme.colorMode === "dark" ? "active" : ""} aria-pressed={theme.colorMode === "dark"} onClick={() => pickMode("dark")}><Glyph name="moon" size={16} /> Тёмная</button>
              </div>
            </div>
            {error && <div className="inst-alert error" role="alert"><Glyph name="warning" size={16} />{error}</div>}
            <div className="oobe-actions">
              <button type="button" className="hub-button primary large" onClick={() => { setError(null); setStep(1); }}>Начать настройку <Glyph name="chevronRight" size={16} /></button>
            </div>
          </>
        ) : step === 1 ? (
          <>
            <span className="oobe-eyebrow">Шаг 2 из 4</span>
            <h1>Подключитесь к сети</h1>
            <p className="oobe-lead">Сеть понадобится для установки приложений и обновлений Debian. Можно продолжить и без неё.</p>
            {networkLoading && !network ? (
              <div className="inst-loading"><span className="hub-spinner dark" /> Поиск сетевых интерфейсов…</div>
            ) : network ? (
              <>
                <div className="oobe-net-summary">
                  <span className={`oobe-net-icon${network.connected ? " on" : ""}`}><Glyph name={network.connected ? "globe" : "wifiOff"} size={22} /></span>
                  <div>
                    <strong>{network.connected ? `Подключено: ${network.connection || "сеть"}` : "Нет подключения"}</strong>
                    <small>{network.available ? "NetworkManager управляет подключениями" : "NetworkManager недоступен — продолжим без сети"}</small>
                  </div>
                  {network.available && (
                    <button type="button" role="switch" aria-checked={network.wifiEnabled} aria-label="Wi‑Fi" disabled={busy} className={`settings-switch${network.wifiEnabled ? " on" : ""}`} onClick={() => void toggleWifi()}><span /></button>
                  )}
                </div>
                {network.available && network.wifiEnabled && (
                  <>
                    <div className="oobe-net-toolbar">
                      <span>Доступные сети Wi‑Fi</span>
                      <button type="button" className="hub-button secondary compact" disabled={busy} onClick={() => void scan()}>{busy ? "Сканирование…" : "Обновить список"}</button>
                    </div>
                    <div className="oobe-wifi-list">
                      {networks.length === 0 ? (
                        <div className="inst-empty">Сети не найдены. Попробуйте обновить список.</div>
                      ) : networks.map((net) => {
                        const secured = Boolean(net.security && net.security !== "--");
                        const selected = selectedSsid === net.ssid;
                        return (
                          <div className={`oobe-wifi-row${net.active ? " active" : ""}${selected ? " selected" : ""}`} key={net.ssid || `${net.signal}-${net.security}`}>
                            <div className="oobe-wifi-main">
                              <Glyph name="wifi" size={18} />
                              <div><strong>{net.ssid || "Скрытая сеть"}</strong><small>{secured ? net.security : "Открытая"} · {net.signal}%</small></div>
                              {net.active ? (
                                <span className="oobe-connected"><Glyph name="check_circle" size={15} /> Подключено</span>
                              ) : (
                                <button type="button" className="hub-button secondary compact" disabled={busy} onClick={() => void connectWifi(net.ssid, secured)}>{selected && secured ? "Войти" : "Подключиться"}</button>
                              )}
                            </div>
                            {selected && secured && !net.active && (
                              <div className="oobe-wifi-password">
                                <input type={showPassword ? "text" : "password"} value={wifiPassword} placeholder={`Пароль сети «${net.ssid}»`} autoFocus onChange={(event) => setWifiPassword(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && wifiPassword) void connectWifi(net.ssid, true); }} />
                                <button type="button" className="icon-button" aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} onClick={() => setShowPassword((value) => !value)}><Glyph name={showPassword ? "visibility" : "lock"} size={16} /></button>
                                <button type="button" className="hub-button primary compact" disabled={busy || !wifiPassword} onClick={() => void connectWifi(net.ssid, true)}>Подключить</button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            ) : null}
            {networkMessage && <div className="inst-alert success" role="status"><Glyph name="check_circle" size={16} />{networkMessage}</div>}
            {error && <div className="inst-alert error" role="alert"><Glyph name="warning" size={16} />{error}</div>}
            <div className="oobe-actions between">
              <button type="button" className="hub-button secondary" onClick={() => { setError(null); setStep(0); }}>Назад</button>
              <div className="oobe-actions-right">
                <button type="button" className="hub-button ghost" onClick={() => { setError(null); setStep(2); }}>Продолжить без сети</button>
                <button type="button" className="hub-button primary" onClick={() => { setError(null); setStep(2); }}>Далее <Glyph name="chevronRight" size={15} /></button>
              </div>
            </div>
          </>
        ) : step === 2 ? (
          <form onSubmit={saveAccount}>
            <span className="oobe-eyebrow">Шаг 3 из 4</span>
            <h1>Локальная учётная запись</h1>
            <p className="oobe-lead">Аккаунт Microsoft не нужен. Придумайте имя пользователя, пароль и имя компьютера — они будут действовать при входе в систему.</p>
            <div className="form-grid two-col oobe-account-grid">
              <label className="form-field">
                <span>Полное имя</span>
                <input type="text" value={fullName} maxLength={80} autoComplete="name" placeholder="Например, Дмитрий" disabled={busy} onChange={(event) => setFullName(event.target.value)} />
              </label>
              <label className="form-field">
                <span>Имя пользователя</span>
                <input type="text" value={username} maxLength={32} autoComplete="username" spellCheck={false} placeholder="dmitry" disabled={busy} onChange={(event) => setUsername(event.target.value.toLowerCase())} />
              </label>
              <label className="form-field span-2">
                <span>Имя компьютера</span>
                <input type="text" value={hostname} maxLength={63} spellCheck={false} autoComplete="off" placeholder="winly-pc" disabled={busy} onChange={(event) => setHostname(event.target.value.toLowerCase())} />
              </label>
              <label className="form-field">
                <span>Пароль</span>
                <input type="password" value={password} autoComplete="new-password" placeholder="Не короче 8 символов" disabled={busy} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label className="form-field">
                <span>Повторите пароль</span>
                <input type="password" value={confirm} autoComplete="new-password" placeholder="Ещё раз" disabled={busy} onChange={(event) => setConfirm(event.target.value)} />
              </label>
            </div>
            <p className="oobe-note"><Glyph name="shield" size={15} /> Пароль понадобится для входа и для подтверждения операций администратора в окне «Контроль учётных записей».</p>
            {error && <div className="inst-alert error" role="alert"><Glyph name="warning" size={16} />{error}</div>}
            <div className="oobe-actions between">
              <button type="button" className="hub-button secondary" disabled={busy} onClick={() => { setError(null); setStep(1); }}>Назад</button>
              <button type="submit" className="hub-button primary" disabled={busy}>{busy ? "Сохранение…" : "Далее"} <Glyph name="chevronRight" size={15} /></button>
            </div>
          </form>
        ) : (
          <>
            <span className="oobe-eyebrow">Шаг 4 из 4</span>
            <h1>Почти готово</h1>
            <p className="oobe-lead">Проверьте настройки и завершите первичную настройку — рабочий стол откроется автоматически.</p>
            <div className="oobe-summary">
              <div><span>Редакция</span><strong>Winly {theme.edition} · {theme.colorMode === "dark" ? "тёмная тема" : "светлая тема"}</strong></div>
              <div><span>Учётная запись</span><strong>{fullName.trim()} ({shownUser}) — локальная, администратор</strong></div>
              <div><span>Компьютер</span><strong>{hostname.trim()}</strong></div>
              <div><span>Пароль</span><strong>Установлен</strong></div>
              <div><span>Сеть</span><strong>{network?.connected ? network.connection || "Подключено" : "Без сети"}</strong></div>
              <div><span>Телеметрия</span><strong>Не отправляется</strong></div>
            </div>
            {error && <div className="inst-alert error" role="alert"><Glyph name="warning" size={16} />{error}</div>}
            <div className="oobe-actions between">
              <button type="button" className="hub-button secondary" disabled={busy} onClick={() => { setError(null); setStep(2); }}>Назад</button>
              <button type="button" className="hub-button primary large" disabled={busy} onClick={() => void finish()}>{busy ? "Завершение…" : "Завершить и войти"} <Glyph name="check" size={16} /></button>
            </div>
          </>
        )}
      </section>
      <div className="oobe-foot">Winly 1.0.0 · Debian 13.8 trixie · локальная учётная запись, без обязательного интернета</div>
    </div>
  );
}
