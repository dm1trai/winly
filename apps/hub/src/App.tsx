import { useCallback, useEffect, useState } from "react";
import { call, errorText } from "./bridge";
import type { Bootstrap, ThemeConfig } from "./types";
import { themeStyle } from "./theme";
import { SettingsMode } from "./modes/SettingsMode";
import { InstallerMode } from "./modes/InstallerMode";
import { OobeMode } from "./modes/OobeMode";
import { TerminalMode } from "./modes/TerminalMode";
import { DebInstallerMode } from "./modes/DebInstallerMode";
import { Glyph } from "./Icon";

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [theme, setTheme] = useState<ThemeConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setError(null);
    call<Bootstrap>("bootstrap")
      .then((boot) => {
        if (!alive) return;
        setBootstrap(boot);
        setTheme(boot.theme);
      })
      .catch((reason) => {
        if (alive) setError(errorText(reason));
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const onThemeChange = useCallback(async (next: ThemeConfig) => {
    const saved = await call<ThemeConfig>("set_theme", { theme: next });
    setTheme(saved);
    setBootstrap((previous) => (previous ? { ...previous, theme: saved } : previous));
  }, []);

  if (error) {
    return (
      <div className="hub-root hub-boot-screen">
        <div className="hub-boot-card" role="alert">
          <div className="hub-boot-icon"><Glyph name="warning" size={26} /></div>
          <h1>Не удалось запустить Winly Hub</h1>
          <p>{error}</p>
          <button type="button" className="hub-button primary" onClick={() => setAttempt((value) => value + 1)}>
            Повторить
          </button>
        </div>
      </div>
    );
  }
  if (!bootstrap || !theme) {
    return (
      <div className="hub-root hub-boot-screen">
        <div className="hub-boot-brand">
          <img src="./logo/winly-mark.svg" width={56} height={56} alt="" />
          <span>Winly Hub</span>
          <div className="hub-spinner" aria-label="Загрузка" />
        </div>
      </div>
    );
  }

  const props = { bootstrap: { ...bootstrap, theme }, theme, onThemeChange };
  let content = <SettingsMode {...props} />;
  if (bootstrap.mode === "installer") content = <InstallerMode {...props} />;
  else if (bootstrap.mode === "oobe") content = <OobeMode {...props} />;
  else if (bootstrap.mode === "terminal") content = <TerminalMode {...props} />;
  else if (bootstrap.mode === "deb-installer") content = <DebInstallerMode {...props} />;

  return (
    <div
      className={`hub-root ed-${theme.edition} mode-${theme.colorMode} app-${bootstrap.mode}`}
      style={themeStyle(theme)}
      data-edition={theme.edition}
      data-color={theme.colorMode}
      data-mode={bootstrap.mode}
    >
      {content}
    </div>
  );
}
