import { useEffect, useState, type FormEvent } from "react";
import { call, errorText } from "../bridge";
import { Glyph } from "../Icon";
import type {
  AccountState,
  DisplayOutput,
  DisplayState,
  PowerState,
  SystemInfo,
} from "../types";

function formatKb(kb: number): string {
  if (!Number.isFinite(kb) || kb <= 0) return "0 Б";
  if (kb < 1024) return `${Math.round(kb)} КБ`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
  return `${(mb / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} ГБ`;
}

function Alert({ kind, children }: { kind: "error" | "success"; children: React.ReactNode }) {
  return (
    <div className={`settings-alert ${kind}`} role={kind === "error" ? "alert" : "status"}>
      <Glyph name={kind === "error" ? "warning" : "check_circle"} size={16} />
      <span>{children}</span>
    </div>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <div className="settings-loading">
      <span className="hub-spinner dark" /> {text}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Экран                                                                     */
/* -------------------------------------------------------------------------- */

function DisplayOutputCard({ output, onChanged }: { output: DisplayOutput; onChanged: (next: DisplayState) => void }) {
  const [selected, setSelected] = useState(output.currentMode || output.modes[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelected(output.currentMode || output.modes[0]?.id || "");
  }, [output.currentMode, output.modes]);

  const apply = async () => {
    if (busy || !selected || selected === output.currentMode) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const next = await call<DisplayState>("set_display_mode", { output: output.name, mode: selected });
      onChanged(next);
      setMessage(`Режим ${selected} применён к ${output.name}`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="display-card">
      <div className="display-card-head">
        <span className="settings-icon-box"><Glyph name="monitor" size={20} /></span>
        <div>
          <strong>{output.name}</strong>
          <small>Подключён · текущее разрешение {output.currentMode || "не определено"}</small>
        </div>
      </div>
      <div className="display-controls">
        <label htmlFor={`display-${output.name}`}>Разрешение</label>
        <select id={`display-${output.name}`} value={selected} disabled={busy || output.modes.length === 0} onChange={(event) => setSelected(event.target.value)}>
          {output.modes.map((mode) => (
            <option key={mode.id} value={mode.id}>
              {mode.width} × {mode.height}{mode.current ? " — текущее" : ""}
            </option>
          ))}
        </select>
        <button type="button" className="hub-button primary" disabled={busy || !selected || selected === output.currentMode} onClick={apply}>
          {busy ? "Применение…" : "Применить"}
        </button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      {message && !error && <Alert kind="success">{message}</Alert>}
    </div>
  );
}

export function DisplayPage() {
  const [state, setState] = useState<DisplayState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    call<DisplayState>("get_display_state")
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

  const connected = state?.outputs.filter((output) => output.connected) ?? [];
  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Дисплеи</h2>
            <p>Разрешение и активные видеовыходы X11. Изменения применяются сразу.</p>
          </div>
          <button type="button" className="hub-button secondary" onClick={() => setAttempt((value) => value + 1)} disabled={loading}>
            <Glyph name="update" size={15} /> Обновить
          </button>
        </div>
        {loading ? (
          <Loading text="Опрос видеовыходов…" />
        ) : error ? (
          <>
            <Alert kind="error">{error}</Alert>
            <button type="button" className="hub-button secondary" onClick={() => setAttempt((value) => value + 1)}>Повторить</button>
          </>
        ) : !state?.available ? (
          <Alert kind="error">{state?.error || "xrandr недоступен в текущей сессии"}</Alert>
        ) : connected.length === 0 ? (
          <div className="settings-empty">Подключённые дисплеи не найдены.</div>
        ) : (
          <div className="display-list">
            {connected.map((output) => (
              <DisplayOutputCard
                key={output.name}
                output={output}
                onChanged={(next) => setState(next)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Питание                                                                   */
/* -------------------------------------------------------------------------- */

const PROFILE_LABELS: Record<string, { title: string; hint: string; icon: "speed" | "bolt" | "memory" }> = {
  performance: { title: "Максимальная производительность", hint: "Выше частоты, больше энергопотребления", icon: "bolt" },
  balanced: { title: "Сбалансированный", hint: "Оптимум для повседневной работы", icon: "speed" },
  "power-saver": { title: "Экономия энергии", hint: "Ниже частоты и энергопотребление", icon: "memory" },
};

const ACTIONS: { action: string; label: string; icon: "lock" | "signout" | "restart" | "shutdown"; danger?: boolean; confirm?: boolean }[] = [
  { action: "lock", label: "Заблокировать", icon: "lock" },
  { action: "logout", label: "Выйти", icon: "signout" },
  { action: "reboot", label: "Перезагрузить", icon: "restart", confirm: true },
  { action: "shutdown", label: "Выключить", icon: "shutdown", danger: true, confirm: true },
];

export function PowerPage() {
  const [state, setState] = useState<PowerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyProfile, setBusyProfile] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    call<PowerState>("get_power_state")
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
  }, []);

  const setProfile = async (profile: string) => {
    if (busyProfile || !state?.profiles.includes(profile)) return;
    setBusyProfile(profile);
    setError(null);
    setMessage(null);
    try {
      const next = await call<PowerState>("set_power_profile", { profile });
      setState(next);
      setMessage(`Профиль питания: ${PROFILE_LABELS[profile]?.title || profile}`);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusyProfile(null);
    }
  };

  const runAction = async (action: string) => {
    if (busyAction) return;
    setBusyAction(action);
    setError(null);
    setMessage(null);
    try {
      const result = await call<string>("power_action", { action });
      setMessage(result || "Команда выполнена");
      setConfirmAction(null);
    } catch (reason) {
      setError(errorText(reason));
      setConfirmAction(null);
    } finally {
      setBusyAction(null);
    }
  };

  const battery = state?.battery;
  const batteryStatus = battery?.status === "Charging" ? "Заряжается" : battery?.status === "Full" ? "Заряжена" : battery?.status === "Discharging" ? "От батареи" : battery?.status || "";

  return (
    <div className="settings-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Батарея</h2>
            <p>Состояние аккумулятора и доступные профили питания.</p>
          </div>
        </div>
        {loading ? (
          <Loading text="Проверка питания…" />
        ) : battery?.available ? (
          <div className="battery-hero">
            <div className="battery-ring" style={{ ["--battery" as string]: `${battery.percent}%` }}>
              <span>{battery.percent}%</span>
            </div>
            <div>
              <strong>{batteryStatus}</strong>
              <p>Оставшийся заряд: {battery.percent}%. Подключите питание при низком заряде.</p>
            </div>
          </div>
        ) : (
          <div className="settings-empty with-icon"><Glyph name="bolt" size={22} /> Батарея не обнаружена — система работает от сети.</div>
        )}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Режим работы</h2>
            <p>{state?.available ? "Управляется службой power-profiles-daemon." : "Служба профилей питания недоступна."}</p>
          </div>
        </div>
        {!loading && state ? (
          <div className="profile-grid" role="radiogroup" aria-label="Профиль питания">
            {(state.profiles.length ? state.profiles : ["performance", "balanced", "power-saver"]).map((profile) => {
              const info = PROFILE_LABELS[profile] || { title: profile, hint: "Дополнительный профиль", icon: "speed" as const };
              const selected = state.profile === profile;
              return (
                <button
                  key={profile}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`profile-card${selected ? " selected" : ""}`}
                  disabled={!state.available || busyProfile !== null}
                  onClick={() => setProfile(profile)}
                >
                  <span className="profile-icon"><Glyph name={info.icon} size={20} /></span>
                  <span className="profile-copy"><strong>{info.title}</strong><small>{info.hint}</small></span>
                  <span className="profile-radio" aria-hidden="true">{selected && <Glyph name="check" size={13} />}</span>
                </button>
              );
            })}
          </div>
        ) : loading ? <Loading text="Чтение профилей…" /> : null}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Сеанс и питание</h2>
            <p>Действия выполняются от вашего имени; для перезагрузки и выключения система запросит подтверждение polkit.</p>
          </div>
        </div>
        <div className="power-actions">
          {ACTIONS.map((item) => (
            <div className="power-action-wrap" key={item.action}>
              {confirmAction === item.action ? (
                <div className="power-confirm" role="alert">
                  <span>{item.danger ? "Выключить компьютер?" : "Перезагрузить компьютер?"}</span>
                  <button type="button" className={`hub-button ${item.danger ? "danger" : "primary"}`} disabled={busyAction !== null} onClick={() => runAction(item.action)}>
                    {busyAction === item.action ? "Выполняется…" : "Подтвердить"}
                  </button>
                  <button type="button" className="hub-button secondary" disabled={busyAction !== null} onClick={() => setConfirmAction(null)}>Отмена</button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`power-action${item.danger ? " danger" : ""}`}
                  disabled={busyAction !== null}
                  onClick={() => (item.confirm ? setConfirmAction(item.action) : runAction(item.action))}
                >
                  <Glyph name={item.icon} size={18} />
                  <span>{busyAction === item.action ? "Выполняется…" : item.label}</span>
                </button>
              )}
            </div>
          ))}
        </div>
        {error && <Alert kind="error">{error}</Alert>}
        {message && !error && <Alert kind="success">{message}</Alert>}
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Учётная запись                                                            */
/* -------------------------------------------------------------------------- */

export function AccountPage() {
  const [account, setAccount] = useState<AccountState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [hostname, setHostname] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let alive = true;
    call<AccountState>("get_account_state")
      .then((next) => {
        if (!alive) return;
        setAccount(next);
        setFullName(next.fullName);
        setHostname(next.hostname);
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
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setMessage(null);
    if (fullName.trim().length < 2) {
      setError("Имя должно содержать минимум 2 символа");
      return;
    }
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(hostname.trim()) || hostname.trim().endsWith("-")) {
      setError("Имя компьютера: строчные латинские буквы, цифры и дефис, 2–63 символа, без дефиса в конце");
      return;
    }
    if (password && password.length < 8) {
      setError("Новый пароль должен быть не короче 8 символов");
      return;
    }
    if (password !== confirm) {
      setError("Пароли не совпадают");
      return;
    }
    setSaving(true);
    try {
      const next = await call<AccountState>("update_account", {
        fullName: fullName.trim(),
        hostname: hostname.trim(),
        password,
      });
      setAccount(next);
      setFullName(next.fullName);
      setHostname(next.hostname);
      setPassword("");
      setConfirm("");
      setMessage(password ? "Учётная запись и пароль обновлены" : "Учётная запись обновлена");
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="settings-page"><section className="settings-card"><Loading text="Загрузка учётной записи…" /></section></div>;

  return (
    <div className="settings-page">
      <section className="settings-card account-summary">
        <span className="account-avatar-lg">{(account?.fullName || account?.username || "W").slice(0, 1).toUpperCase()}</span>
        <div>
          <h2>{account?.fullName || "Локальная учётная запись"}</h2>
          <p>Локальный пользователь <strong>{account?.username}</strong> · {account?.isAdmin ? "администратор" : "обычный пользователь"}</p>
          <div className="chip-row">
            {account?.groups.map((group) => <span className="info-chip" key={group}>{group}</span>)}
          </div>
        </div>
      </section>
      <form className="settings-card settings-form" onSubmit={submit}>
        <div className="settings-card-head">
          <div>
            <h2>Данные пользователя</h2>
            <p>Имя пользователя для входа не меняется. Пароль можно оставить пустым, чтобы не изменять его.</p>
          </div>
        </div>
        <div className="form-grid two-col">
          <label className="form-field">
            <span>Полное имя</span>
            <input type="text" value={fullName} maxLength={80} disabled={saving} onChange={(event) => setFullName(event.target.value)} autoComplete="name" />
          </label>
          <label className="form-field">
            <span>Имя пользователя</span>
            <input type="text" value={account?.username || ""} readOnly disabled />
          </label>
          <label className="form-field span-2">
            <span>Имя компьютера</span>
            <input type="text" value={hostname} maxLength={63} disabled={saving} onChange={(event) => setHostname(event.target.value.toLowerCase())} spellCheck={false} autoComplete="off" />
            <small>Используется в сети и приглашении входа; строчные латинские буквы, цифры и дефис.</small>
          </label>
          <label className="form-field">
            <span>Новый пароль</span>
            <div className="input-with-action">
              <input type={showPassword ? "text" : "password"} value={password} disabled={saving} onChange={(event) => setPassword(event.target.value)} placeholder="Не менять" autoComplete="new-password" />
              <button type="button" className="input-action" aria-label={showPassword ? "Скрыть пароли" : "Показать пароли"} title={showPassword ? "Скрыть пароли" : "Показать пароли"} onClick={() => setShowPassword((value) => !value)}>
                <Glyph name={showPassword ? "visibility" : "lock"} size={16} />
              </button>
            </div>
          </label>
          <label className="form-field">
            <span>Повторите пароль</span>
            <input type={showPassword ? "text" : "password"} value={confirm} disabled={saving} onChange={(event) => setConfirm(event.target.value)} placeholder="Не менять" autoComplete="new-password" />
          </label>
        </div>
        {error && <Alert kind="error">{error}</Alert>}
        {message && !error && <Alert kind="success">{message}</Alert>}
        <div className="form-actions">
          <button type="submit" className="hub-button primary" disabled={saving}>{saving ? "Сохранение…" : "Сохранить изменения"}</button>
        </div>
      </form>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  О системе                                                                 */
/* -------------------------------------------------------------------------- */

function MetricBar({ label, used, total }: { label: string; used: number; total: number }) {
  const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div className="metric-row">
      <div className="metric-head"><span>{label}</span><small>{formatKb(used)} из {formatKb(total)} · {percent}%</small></div>
      <div className="metric-track"><span style={{ width: `${percent}%` }} /></div>
    </div>
  );
}

export function AboutPage() {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    call<SystemInfo>("get_system_info")
      .then((next) => {
        if (alive) setInfo(next);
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
  }, []);

  if (loading) return <div className="settings-page"><section className="settings-card"><Loading text="Сбор сведений о системе…" /></section></div>;
  if (error || !info) return <div className="settings-page"><section className="settings-card"><Alert kind="error">{error || "Не удалось получить сведения"}</Alert></section></div>;

  return (
    <div className="settings-page about-page">
      <section className="settings-card about-hero">
        <img src="./logo/winly-mark.svg" width={76} height={76} alt="Winly" />
        <div>
          <span className="about-eyebrow">Дистрибутив на базе Debian</span>
          <h2>Winly {info.edition.replace("Winly ", "")}</h2>
          <p>Версия 0.1.0 · {info.base} · {info.edition}</p>
        </div>
      </section>
      <section className="settings-card">
        <div className="settings-card-head"><div><h2>Устройство</h2><p>Имя компьютера: <strong>{info.hostname}</strong> · пользователь <strong>{info.username}</strong></p></div></div>
        <dl className="about-grid">
          <div><dt>Операционная система</dt><dd>{info.os}</dd></div>
          <div><dt>База</dt><dd>{info.base}</dd></div>
          <div><dt>Ядро Linux</dt><dd>{info.kernel}</dd></div>
          <div><dt>Архитектура</dt><dd>{info.architecture}</dd></div>
          <div className="span-2"><dt>Процессор</dt><dd>{info.cpu}</dd></div>
          <div className="span-2"><dt>Видеокарта</dt><dd>{info.gpu}</dd></div>
        </dl>
      </section>
      <section className="settings-card">
        <div className="settings-card-head"><div><h2>Память и накопители</h2><p>Оперативная память и смонтированные файловые системы.</p></div></div>
        <div className="metrics">
          <MetricBar label="Оперативная память" used={info.memory.usedKb} total={info.memory.totalKb} />
          {info.disks.map((disk) => (
            <MetricBar key={disk.mount} label={`Раздел ${disk.mount}`} used={disk.usedKb} total={disk.totalKb} />
          ))}
        </div>
      </section>
      <section className="settings-card about-legal">
        <div className="settings-card-head"><div><h2>Лицензии и происхождение</h2><p>Winly — независимый проект, не связанный с Microsoft. Названия Windows упоминаются только для описания стиля оформления.</p></div></div>
        <div className="chip-row">
          <span className="info-chip">Код Winly: GPL-3.0-or-later</span>
          <span className="info-chip">Авторские ассеты: CC-BY-SA-4.0</span>
          <span className="info-chip">База: Debian 13.8 trixie</span>
          <span className="info-chip">Обновления: APT</span>
        </div>
      </section>
    </div>
  );
}
