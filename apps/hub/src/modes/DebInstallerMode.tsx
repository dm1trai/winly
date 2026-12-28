import { useCallback, useId, useState } from "react";
import { errorText } from "../bridge";
import { Glyph } from "../Icon";
import type { ModeProps } from "../mode-props";
import { DebInstallerCore } from "../pages/DebInstaller";
import "../apps.css";

/**
 * Полноэкранный режим окна 980×700: фон, стеклянная карточка и установщик .deb.
 * Тема берётся из theme, переключатель вызывает onThemeChange.
 */
export function DebInstallerMode({ bootstrap, theme, onThemeChange }: ModeProps) {
  const titleId = useId();
  const [switching, setSwitching] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);
  const dark = theme.colorMode === "dark";

  const handleToggleTheme = useCallback(async () => {
    if (switching) return;
    setSwitching(true);
    setThemeError(null);
    try {
      await onThemeChange({ ...theme, colorMode: dark ? "light" : "dark" });
    } catch (error) {
      setThemeError(errorText(error) || "Не удалось сменить тему");
    } finally {
      setSwitching(false);
    }
  }, [dark, onThemeChange, switching, theme]);

  return (
    <div className="deb-mode" data-mode={theme.colorMode} data-edition={theme.edition}>
      <div className="deb-mode-bg" aria-hidden="true">
        <span className="deb-mode-ring deb-mode-ring-a" />
        <span className="deb-mode-ring deb-mode-ring-b" />
        <span className="deb-mode-ring deb-mode-ring-c" />
      </div>

      <section className="deb-mode-card" aria-labelledby={titleId}>
        <header className="deb-mode-head">
          <div className="deb-mode-brand">
            <img
              className="deb-mode-logo"
              src="./logo/winly-mark.svg"
              width={42}
              height={42}
              alt=""
              draggable={false}
            />
            <div className="deb-mode-titles">
              <h1 id={titleId} className="deb-mode-title">
                Установка пакетов Debian
              </h1>
              <p className="deb-mode-meta">
                Winly {bootstrap.version} · локальные пакеты .deb
              </p>
            </div>
          </div>

          <button
            type="button"
            className="deb-mode-theme"
            onClick={() => void handleToggleTheme()}
            disabled={switching}
            aria-label={dark ? "Включить светлую тему" : "Включить тёмную тему"}
            title={dark ? "Светлая тема" : "Тёмная тема"}
          >
            {switching ? (
              <span className="log-spinner" aria-hidden="true" />
            ) : (
              <Glyph name={dark ? "brightness" : "moon"} size={17} />
            )}
          </button>
        </header>

        {themeError ? (
          <p className="deb-mode-error" role="alert">
            {themeError}
          </p>
        ) : null}

        <DebInstallerCore />
      </section>
    </div>
  );
}
