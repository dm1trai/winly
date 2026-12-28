import { useEffect, useRef, useState } from "react";
import { call, errorText } from "../bridge";
import { SOUNDS, WALLPAPERS } from "../data";
import { Glyph } from "../Icon";
import { defaultAccent } from "../theme";
import type { AudioState, ThemeConfig } from "../types";

const ACCENTS: { value: string; label: string }[] = [
  { value: "#0067c0", label: "Синий Winly 11" },
  { value: "#4cc2ff", label: "Голубой Winly" },
  { value: "#0078d7", label: "Синий Winly 10" },
  { value: "#0f7b6c", label: "Изумрудный" },
  { value: "#107c10", label: "Зелёный" },
  { value: "#c239b3", label: "Орхидея" },
  { value: "#d13438", label: "Красный" },
  { value: "#ca5010", label: "Оранжевый" },
  { value: "#8764b8", label: "Лавандовый" },
];

interface AppearanceProps {
  theme: ThemeConfig;
  onThemeChange: (theme: ThemeConfig) => Promise<void> | void;
}

export function AppearancePage({ theme, onThemeChange }: AppearanceProps) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = async (patch: Partial<ThemeConfig>, success = "Изменения сохранены") => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await onThemeChange({ ...theme, ...patch });
      setMessage(success);
    } catch (reason) {
      setError(errorText(reason) || "Не удалось применить оформление");
    } finally {
      setSaving(false);
    }
  };

  const pickEdition = (edition: ThemeConfig["edition"]) => {
    if (edition === theme.edition) return;
    void apply(
      { edition, accent: defaultAccent(edition, theme.colorMode) },
      edition === "11" ? "Включена редакция Winly 11" : "Включена редакция Winly 10",
    );
  };

  const pickMode = (colorMode: ThemeConfig["colorMode"]) => {
    if (colorMode === theme.colorMode) return;
    const usesDefaultAccent = theme.accent.toLowerCase() === defaultAccent(theme.edition, theme.colorMode);
    const patch: Partial<ThemeConfig> = { colorMode };
    if (usesDefaultAccent) patch.accent = defaultAccent(theme.edition, colorMode);
    void apply(patch, colorMode === "dark" ? "Включена тёмная тема" : "Включена светлая тема");
  };

  return (
    <div className="settings-page appearance-page">
      <section className="settings-card appearance-hero-card">
        <div className="settings-card-head">
          <div>
            <h2>Редакция Winly</h2>
            <p>Переключает оболочку, панель задач, меню Пуск, звуки и рамки окон.</p>
          </div>
          <span className="settings-saved">{saving ? "Сохранение…" : "Применяется сразу"}</span>
        </div>
        <div className="edition-grid" role="radiogroup" aria-label="Редакция Winly">
          {(["11", "10"] as const).map((edition) => {
            const selected = theme.edition === edition;
            return (
              <button
                key={edition}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`edition-card${selected ? " selected" : ""}`}
                onClick={() => pickEdition(edition)}
              >
                <span className="edition-preview">
                  <img src={`./wallpapers/win${edition}-${theme.colorMode}.svg`} alt="" draggable={false} />
                  <span className={`edition-mini-bar mini-${edition}`}>
                    <i /><i /><i /><i />
                  </span>
                </span>
                <span className="edition-card-copy">
                  <strong>Winly {edition}</strong>
                  <small>{edition === "11" ? "Плавный Fluent-стиль, скругления, акриловые панели" : "Плотный классический стиль, квадратные формы"}</small>
                </span>
                <span className="edition-radio" aria-hidden="true">{selected && <Glyph name="check" size={13} />}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Цвет и акцент</h2>
            <p>Режим оболочки и цвет кнопок, выделения и переключателей.</p>
          </div>
        </div>
        <div className="appearance-row">
          <span className="appearance-label">Режим</span>
          <div className="segmented-control" role="group" aria-label="Цветовой режим">
            <button type="button" className={theme.colorMode === "light" ? "active" : ""} aria-pressed={theme.colorMode === "light"} onClick={() => pickMode("light")}>
              <Glyph name="brightness" size={16} /> Светлая
            </button>
            <button type="button" className={theme.colorMode === "dark" ? "active" : ""} aria-pressed={theme.colorMode === "dark"} onClick={() => pickMode("dark")}>
              <Glyph name="moon" size={16} /> Тёмная
            </button>
          </div>
        </div>
        <div className="appearance-row">
          <span className="appearance-label">Акцентный цвет</span>
          <div className="accent-swatches">
            {ACCENTS.map((accent) => {
              const selected = theme.accent.toLowerCase() === accent.value.toLowerCase();
              return (
                <button
                  key={accent.value}
                  type="button"
                  className={`accent-swatch${selected ? " selected" : ""}`}
                  style={{ background: accent.value }}
                  title={accent.label}
                  aria-label={accent.label}
                  aria-pressed={selected}
                  onClick={() => apply({ accent: accent.value }, `${accent.label} — акцент применён`)}
                >
                  {selected && <Glyph name="check" size={15} />}
                </button>
              );
            })}
            <label className="accent-custom" title="Свой цвет">
              <input type="color" value={theme.accent} aria-label="Свой акцентный цвет" onChange={(event) => apply({ accent: event.target.value.toLowerCase() }, "Свой акцент применён")} />
              <Glyph name="palette" size={16} />
              <span>Свой</span>
            </label>
          </div>
        </div>
        <div className="appearance-row">
          <span className="appearance-label">Анимации</span>
          <button
            type="button"
            role="switch"
            aria-checked={theme.animations}
            className={`settings-switch${theme.animations ? " on" : ""}`}
            onClick={() => apply({ animations: !theme.animations }, theme.animations ? "Анимации отключены" : "Анимации включены")}
          >
            <span />
          </button>
          <span className="appearance-hint">Плавные появления меню и переключения состояний.</span>
        </div>
        {error && <div className="settings-alert error" role="alert"><Glyph name="warning" size={16} />{error}</div>}
        {message && !error && <div className="settings-alert success" role="status"><Glyph name="check_circle" size={16} />{message}</div>}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Обои</h2>
            <p>34 варианта: 4 базовых темы и 30 авторских обоев Winly. Нажмите на обои, чтобы применить.</p>
          </div>
          <span className="settings-saved">{WALLPAPERS.length} обоев</span>
        </div>
        <div className="wallpaper-grid">
          {WALLPAPERS.map((wallpaper) => {
            const isAuto = Boolean(wallpaper.default);
            const selected = isAuto
              ? theme.wallpaper === "" && wallpaper.edition === theme.edition
              : theme.wallpaper === wallpaper.id;
            const preview = isAuto
              ? `./wallpapers/win${wallpaper.edition}-${theme.colorMode}.svg`
              : `./wallpapers/${wallpaper.file}`;
            return (
              <button
                key={wallpaper.id}
                type="button"
                className={`wallpaper-card${selected ? " selected" : ""}`}
                aria-pressed={selected}
                title={wallpaper.name}
                onClick={() => apply({ wallpaper: isAuto ? "" : wallpaper.id }, `Обои «${wallpaper.name}» применены`)}
              >
                <span className="wallpaper-thumb">
                  <img src={preview} alt="" loading="lazy" draggable={false} />
                  {selected && <span className="wallpaper-check"><Glyph name="check" size={14} /></span>}
                </span>
                <span className="wallpaper-name">{wallpaper.name}</span>
                <span className="wallpaper-meta">{isAuto ? "По умолчанию" : wallpaper.edition === "any" ? "Winly 11 и 10" : `Winly ${wallpaper.edition}`}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

const SOUND_CATEGORY: Record<string, string> = {
  power: "Питание",
  account: "Учётная запись",
  notification: "Уведомления",
  alert: "Предупреждения",
  device: "Устройства",
};

export function SoundPage() {
  const [audio, setAudio] = useState<AudioState | null>(null);
  const [volumeDraft, setVolumeDraft] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const state = await call<AudioState>("get_audio_state");
      setAudio(state);
      setVolumeDraft(state.volume);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const runAudio = async (command: string, args: Record<string, unknown> = {}) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const state = await call<AudioState>(command, args);
      setAudio(state);
      setVolumeDraft(state.volume);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };

  const commitVolume = () => {
    if (audio && Math.round(volumeDraft) !== audio.volume) void runAudio("set_volume", { value: Math.round(volumeDraft) });
  };

  const stopPreview = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(null);
  };

  const playPreview = (soundId: string, edition: "10" | "11", file: string) => {
    const key = `${soundId}-${edition}`;
    if (playing === key) {
      stopPreview();
      return;
    }
    stopPreview();
    setError(null);
    const clip = new Audio(`./sounds/${file}`);
    audioRef.current = clip;
    clip.onended = () => setPlaying((value) => (value === key ? null : value));
    clip.onerror = () => {
      setError(`Не удалось воспроизвести звук ${file}`);
      setPlaying(null);
    };
    clip.play().then(() => setPlaying(key)).catch(() => {
      setError("Не удалось воспроизвести звук: проверьте аудиоустройство");
      setPlaying(null);
    });
  };

  return (
    <div className="settings-page sound-page">
      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Вывод звука</h2>
            <p>Громкость и устройство воспроизведения PipeWire / WirePlumber.</p>
          </div>
          {audio && <span className="settings-saved">{audio.available ? "Аудиовыход доступен" : "Выход не найден"}</span>}
        </div>
        {loading ? (
          <div className="settings-loading"><span className="hub-spinner dark" /> Загрузка звуковых устройств…</div>
        ) : !audio ? (
          <div className="settings-alert error">{error || "Не удалось получить состояние звука"}</div>
        ) : (
          <>
            <div className="volume-row">
              <button type="button" className="sound-mute" aria-label={audio.muted ? "Включить звук" : "Выключить звук"} title={audio.muted ? "Включить звук" : "Выключить звук"} disabled={!audio.available || busy} onClick={() => runAudio("toggle_mute")}>
                <Glyph name={audio.muted || audio.volume === 0 ? "volumeMute" : "volume"} size={20} />
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={audio.available ? volumeDraft : 0}
                disabled={!audio.available || busy}
                aria-label="Общая громкость"
                onChange={(event) => setVolumeDraft(Number(event.target.value))}
                onPointerUp={commitVolume}
                onKeyUp={commitVolume}
                onBlur={commitVolume}
              />
              <span className="volume-value">{audio.muted ? "Выкл" : `${Math.round(volumeDraft)}%`}</span>
            </div>
            <div className="sink-list" role="radiogroup" aria-label="Устройство вывода">
              {audio.sinks.length === 0 ? (
                <div className="settings-empty">Аудиовыходы не обнаружены.</div>
              ) : (
                audio.sinks.map((sink) => (
                  <button
                    key={sink.id}
                    type="button"
                    role="radio"
                    aria-checked={sink.isDefault}
                    className={`sink-row${sink.isDefault ? " selected" : ""}`}
                    disabled={busy}
                    onClick={() => runAudio("set_default_sink", { id: sink.id })}
                  >
                    <span className="sink-icon"><Glyph name="volume" size={18} /></span>
                    <span className="sink-copy"><strong>{sink.description || sink.name}</strong><small>{sink.name}</small></span>
                    <span className="sink-radio" aria-hidden="true">{sink.isDefault && <Glyph name="check" size={13} />}</span>
                  </button>
                ))
              )}
            </div>
          </>
        )}
        {error && <div className="settings-alert error" role="alert"><Glyph name="warning" size={16} />{error}</div>}
      </section>

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2>Системные звуки Winly</h2>
            <p>20 событий, у каждого два характера: тёплый Win10 и воздушный Win11. Нажмите для прослушивания.</p>
          </div>
          <span className="settings-saved">{SOUNDS.length} событий</span>
        </div>
        <div className="sound-grid">
          {SOUNDS.map((sound) => (
            <div className={"sound-card" + (playing?.startsWith(`${sound.id}-`) ? " playing" : "")} key={sound.id}>
              <div className="sound-copy">
                <span className="sound-cat">{SOUND_CATEGORY[sound.category] || sound.category}</span>
                <strong>{sound.name}</strong>
                <small>{sound.description}</small>
              </div>
              <div className="sound-actions">
                {(["11", "10"] as const).map((edition) => {
                  const variant = sound.variants[edition];
                  const key = `${sound.id}-${edition}`;
                  return (
                    <button
                      key={edition}
                      type="button"
                      className={`sound-play${playing === key ? " active" : ""}`}
                      onClick={() => playPreview(sound.id, edition, variant.file)}
                      title={`${sound.name} · Win${edition} · ${variant.duration.toFixed(1)} с`}
                    >
                      <Glyph name={playing === key ? "volume" : "play"} size={14} />
                      <span>Win{edition}</span>
                      <small>{variant.duration.toFixed(1)}с</small>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
