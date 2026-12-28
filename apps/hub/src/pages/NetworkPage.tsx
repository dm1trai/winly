import { useEffect, useState, type FormEvent } from "react";
import { call, errorText } from "../bridge";
import { Glyph } from "../Icon";
import type { NetworkState, WifiNetwork } from "../types";

function signalLabel(signal: number): string {
  if (signal >= 75) return "Отличный";
  if (signal >= 50) return "Хороший";
  if (signal >= 25) return "Слабый";
  return "Очень слабый";
}

function SignalIcon({ signal }: { signal: number }) {
  const bars = signal >= 75 ? 4 : signal >= 50 ? 3 : signal >= 25 ? 2 : 1;
  return (
    <span className="wifi-signal" aria-label={`Сигнал: ${signal}%`} title={`Сигнал: ${signal}%`}>
      {[1, 2, 3, 4].map((bar) => <i key={bar} className={bar <= bars ? "on" : ""} style={{ height: `${4 + bar * 3}px` }} />)}
    </span>
  );
}

function WifiRow({ network, onConnect, busy }: { network: WifiNetwork; onConnect: (ssid: string, password: string) => Promise<void>; busy: boolean }) {
  const secured = Boolean(network.security && network.security !== "--");
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    await onConnect(network.ssid, password);
  };

  return (
    <div className={`wifi-row${network.active ? " active" : ""}${open ? " expanded" : ""}`}>
      <div className="wifi-row-main">
        <span className="wifi-icon"><Glyph name="wifi" size={20} /></span>
        <div className="wifi-copy">
          <strong>{network.ssid || "Скрытая сеть"}</strong>
          <small>{network.active ? "Подключено" : secured ? network.security : "Открытая сеть"} · {signalLabel(network.signal)} ({network.signal}%)</small>
        </div>
        <SignalIcon signal={network.signal} />
        {network.active ? (
          <span className="wifi-connected"><Glyph name="check_circle" size={16} /> Подключено</span>
        ) : (
          <button
            type="button"
            className="hub-button secondary compact"
            disabled={busy}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Скрыть" : "Подключиться"}
          </button>
        )}
      </div>
      {open && !network.active && (
        <form className="wifi-connect-form" onSubmit={submit}>
          {secured && (
            <label className="form-field">
              <span>Пароль сети «{network.ssid}»</span>
              <div className="input-with-action">
                <input
                  type={show ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Пароль Wi‑Fi"
                  autoComplete="off"
                  autoFocus
                />
                <button type="button" className="input-action" aria-label={show ? "Скрыть пароль" : "Показать пароль"} title={show ? "Скрыть пароль" : "Показать пароль"} onClick={() => setShow((value) => !value)}>
                  <Glyph name={show ? "visibility" : "lock"} size={16} />
                </button>
              </div>
            </label>
          )}
          <button type="submit" className="hub-button primary" disabled={busy || (secured && password.length === 0)}>
            {busy ? "Подключение…" : "Подключить"}
          </button>
        </form>
      )}
    </div>
  );
}

export function NetworkPage() {
  const [state, setState] = useState<NetworkState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [connectingSsid, setConnectingSsid] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    call<NetworkState>("get_network_state")
      .then((next) => {
        if (alive) setState(next);
      })
      .catch((reason) => {
        if (alive) setError(errorText(reason));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const applyState = (next: NetworkState) => {
    setState(next);
    if (next.error) setError(next.error);
  };

  const toggleWifi = async (enabled: boolean) => {
    if (busy) return;
    setBusy("wifi");
    setError(null);
    setMessage(null);
    try {
      const next = await call<NetworkState>("set_wifi_radio", { enabled });
      applyState(next);
      setMessage(enabled ? "Wi‑Fi включён" : "Wi‑Fi выключен");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
    }
  };

  const scan = async () => {
    if (busy) return;
    setBusy("scan");
    setError(null);
    setMessage(null);
    try {
      const next = await call<NetworkState>("scan_wifi");
      applyState(next);
      setMessage(`Найдено сетей: ${next.wifiNetworks.length}`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
    }
  };

  const connect = async (ssid: string, password: string) => {
    if (busy) return;
    setBusy("connect");
    setConnectingSsid(ssid);
    setError(null);
    setMessage(null);
    try {
      const next = await call<NetworkState>("connect_wifi", { ssid, password });
      applyState(next);
      setMessage(next.connected ? `Подключено к сети «${next.connection || ssid}»` : `Запрос на подключение к «${ssid}» отправлен`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(null);
      setConnectingSsid(null);
    }
  };

  const devices = state?.devices ?? [];
  const networks = [...(state?.wifiNetworks ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || b.signal - a.signal);
  const activeDevice = devices.find((device) => device.state === "connected");

  return (
    <div className="settings-page network-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Состояние сети</h2>
            <p>Управление подключениями через NetworkManager.</p>
          </div>
          <button type="button" className="hub-button secondary" onClick={() => setAttempt((value) => value + 1)} disabled={loading || busy !== null}>
            <Glyph name="update" size={15} /> Обновить
          </button>
        </div>
        {loading ? (
          <div className="settings-loading"><span className="hub-spinner dark" /> Опрос сетевых интерфейсов…</div>
        ) : !state ? (
          <div className="settings-alert error" role="alert">{error || "Не удалось получить состояние сети"}</div>
        ) : (
          <>
            <div className="network-status-hero">
              <span className={`network-status-icon${state.connected ? " on" : ""}`}><Glyph name={state.connected ? "globe" : "wifiOff"} size={26} /></span>
              <div>
                <strong>{state.connected ? state.connection || "Подключено" : "Нет подключения"}</strong>
                <p>
                  {!state.available
                    ? "NetworkManager недоступен"
                    : activeDevice
                      ? `Активный интерфейс: ${activeDevice.device} (${activeDevice.type || "сеть"})`
                      : "Нет активных подключений"}
                </p>
              </div>
            </div>
            <div className="network-device-list">
              {devices.length === 0 ? (
                <div className="settings-empty">Сетевые интерфейсы не найдены.</div>
              ) : (
                devices.map((device) => (
                  <div className="network-device" key={device.device}>
                    <span className="settings-icon-box"><Glyph name={device.type === "wifi" ? "wifi" : "network"} size={18} /></span>
                    <div><strong>{device.device}</strong><small>{device.type || "сеть"} · {device.connection || "не подключено"}</small></div>
                    <span className={`status-badge ${device.state === "connected" ? "ok" : device.state === "unavailable" ? "muted" : ""}`}>{device.state === "connected" ? "Подключено" : device.state === "unavailable" ? "Недоступно" : device.state}</span>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Wi‑Fi</h2>
            <p>Беспроводные сети и переключатель радио.</p>
          </div>
          <div className="wifi-switch-wrap">
            <span>{state?.wifiEnabled ? "Включён" : "Выключен"}</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(state?.wifiEnabled)}
              aria-label="Wi‑Fi"
              className={`settings-switch${state?.wifiEnabled ? " on" : ""}`}
              disabled={!state?.available || busy !== null}
              onClick={() => toggleWifi(!state?.wifiEnabled)}
            >
              <span />
            </button>
          </div>
        </div>
        {state?.available && state.wifiEnabled ? (
          <>
            <div className="wifi-toolbar">
              <span>Найдено сетей: {networks.length}</span>
              <button type="button" className="hub-button secondary compact" disabled={busy !== null} onClick={scan}>
                {busy === "scan" ? "Сканирование…" : "Сканировать"}
              </button>
            </div>
            <div className="wifi-list">
              {networks.length === 0 ? (
                <div className="settings-empty">Сети Wi‑Fi не найдены. Нажмите «Сканировать».</div>
              ) : (
                networks.map((network) => (
                  <WifiRow
                    key={network.ssid || `${network.signal}-${network.security}`}
                    network={network}
                    busy={busy !== null}
                    onConnect={connect}
                  />
                ))
              )}
            </div>
            {connectingSsid && <div className="settings-loading"><span className="hub-spinner dark" /> Подключение к «{connectingSsid}»…</div>}
          </>
        ) : !loading && state ? (
          <div className="settings-empty with-icon">
            <Glyph name="wifiOff" size={22} />
            {!state.available ? "NetworkManager недоступен — Wi‑Fi нельзя настроить." : "Wi‑Fi выключен. Включите переключатель, чтобы увидеть сети."}
          </div>
        ) : null}
        {error && <div className="settings-alert error" role="alert"><Glyph name="warning" size={16} /><span>{error}</span></div>}
        {message && !error && <div className="settings-alert success" role="status"><Glyph name="check_circle" size={16} /><span>{message}</span></div>}
      </section>
    </div>
  );
}
