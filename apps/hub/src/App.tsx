import { useCallback, useEffect, useState } from "react";
import { call, errorText, setWindowTitle } from "./bridge";
import type { Bootstrap, HubMode, ThemeConfig } from "./types";
import { themeStyle } from "./theme";
import { SettingsMode } from "./modes/SettingsMode";
import { InstallerMode } from "./modes/InstallerMode";
import { OobeMode } from "./modes/OobeMode";
import { TerminalMode } from "./modes/TerminalMode";
import { DebInstallerMode } from "./modes/DebInstallerMode";
import { StoreMode } from "./modes/StoreMode";
import { AskpassMode } from "./modes/AskpassMode";
import { Glyph } from "./Icon";

const MODE_TITLES: Partial<Record<HubMode, string>> = {
  settings: "Параметры",
  store: "Магазин приложений",
  "deb-installer": "Установка пакетов Debian",
  installer: "Установка Winly",
  oobe: "Начальная настройка Winly",
  terminal: "Терминал",
  askpass: "Контроль учётных записей",
};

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

  // Естественный заголовок окна для каждого режима (в «Параметрах» его уточняет раздел).
  useEffect(() => {
    if (!bootstrap) return;
    if (bootstrap.mode === "settings") return;
    void setWindowTitle(MODE_TITLES[bootstrap.mode] || "Winly");
  }, [bootstrap]);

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
          <h1>Не удалось запустить Winly</h1>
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
      <div className={`hub-root hub-boot-screen${bootstrap?.mode === "askpass" ? " askpass-boot" : ""}`}>
        <div className="hub-boot-brand">
          <img src="./logo/winly-mark.svg" width={56} height={56} alt="" />
          <span>{bootstrap?.mode === "askpass" ? "Контроль учётных записей" : "Winly"}</span>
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
  else if (bootstrap.mode === "store") content = <StoreMode {...props} />;
  else if (bootstrap.mode === "askpass") content = <AskpassMode prompt={bootstrap.prompt} />;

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
