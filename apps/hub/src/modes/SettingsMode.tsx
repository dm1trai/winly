import { useEffect, useMemo, useRef, useState } from "react";
import type { ModeProps } from "../mode-props";
import { Glyph, type GlyphName } from "../Icon";
import { AppearancePage, SoundPage } from "../pages/Personalization";
import { AboutPage, AccountPage, DisplayPage, PowerPage } from "../pages/SystemPages";
import { NetworkPage } from "../pages/NetworkPage";
import { ComponentsPage, StorePage, UpdatesPage } from "../pages/AppsPages";
import { DebInstallerCore } from "../pages/DebInstaller";

interface SectionDef {
  id: string;
  title: string;
  short: string;
  icon: GlyphName;
  group: string;
  keywords: string;
}

const SECTIONS: SectionDef[] = [
  { id: "appearance", title: "Персонализация", short: "Оформление, обои и звуки", icon: "palette", group: "Система", keywords: "тема редакция win11 win10 обои фон акцент светлая тёмная звук" },
  { id: "display", title: "Экран", short: "Разрешение и дисплеи", icon: "monitor", group: "Система", keywords: "монитор разрешение xrandr дисплей" },
  { id: "sound", title: "Звук", short: "Громкость, вывод и звуки Winly", icon: "volume", group: "Система", keywords: "аудио громкость динамик pipewire звуки" },
  { id: "network", title: "Сеть и Интернет", short: "Wi‑Fi и подключения", icon: "network", group: "Система", keywords: "wifi wi-fi интернет networkmanager ethernet" },
  { id: "power", title: "Питание и батарея", short: "Профили и действия питания", icon: "power", group: "Система", keywords: "батарея заряд перезагрузка выключение сеанс" },
  { id: "account", title: "Учётная запись", short: "Локальный пользователь и компьютер", icon: "user", group: "Система", keywords: "пользователь пароль имя компьютер hostname" },
  { id: "store", title: "Winly Store", short: "205 приложений Debian 13", icon: "store", group: "Приложения", keywords: "магазин приложения установить store" },
  { id: "components", title: "Компоненты и приложения", short: "Наборы программ для установки", icon: "apps", group: "Приложения", keywords: "компоненты пакеты наборы wine офис игры" },
  { id: "updates", title: "Центр обновлений", short: "Обновления Debian и Winly", icon: "update", group: "Приложения", keywords: "обновления apt upgrade безопасность" },
  { id: "deb", title: "Установка .deb", short: "Графический установщик пакетов", icon: "download", group: "Приложения", keywords: "deb пакет установить dpkg apt" },
  { id: "about", title: "О системе", short: "Winly 0.1.0 на базе Debian 13.8", icon: "info", group: "Система", keywords: "информация версия ядро процессор память диски лицензия" },
];

const SECTION_IDS = new Set(SECTIONS.map((section) => section.id));

export function SettingsMode({ bootstrap, theme, onThemeChange }: ModeProps) {
  const initial = (() => {
    if (bootstrap.mode === "store") return "store";
    if (bootstrap.section && SECTION_IDS.has(bootstrap.section)) return bootstrap.section;
    return "appearance";
  })();
  const [active, setActive] = useState(initial);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("ru-RU").replace(/ё/g, "е");
    if (!q) return SECTIONS;
    return SECTIONS.filter((section) =>
      `${section.title} ${section.short} ${section.keywords}`.toLocaleLowerCase("ru-RU").replace(/ё/g, "е").includes(q),
    );
  }, [query]);
  const groups = useMemo(() => {
    const result: { name: string; items: SectionDef[] }[] = [];
    for (const section of filtered) {
      const last = result[result.length - 1];
      if (last && last.name === section.group) last.items.push(section);
      else result.push({ name: section.group, items: [section] });
    }
    return result;
  }, [filtered]);

  const current = SECTIONS.find((section) => section.id === active) || SECTIONS[0];

  const select = (id: string) => {
    if (!SECTION_IDS.has(id)) return;
    setActive(id);
    setQuery("");
  };

  const toast = (text: string) => {
    setNotice(text);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setNotice(null), 3600);
  };

  const initials = (bootstrap.user.fullName || bootstrap.user.name || "W").trim().slice(0, 1).toUpperCase();

  let page: React.ReactNode = null;
  switch (active) {
    case "appearance":
      page = <AppearancePage theme={theme} onThemeChange={onThemeChange} />;
      break;
    case "sound":
      page = <SoundPage />;
      break;
    case "display":
      page = <DisplayPage />;
      break;
    case "power":
      page = <PowerPage />;
      break;
    case "account":
      page = <AccountPage />;
      break;
    case "about":
      page = <AboutPage />;
      break;
    case "network":
      page = <NetworkPage />;
      break;
    case "store":
      page = <StorePage />;
      break;
    case "components":
      page = <ComponentsPage />;
      break;
    case "updates":
      page = <UpdatesPage />;
      break;
    case "deb":
      page = (
        <div className="settings-page settings-deb-page">
          <div className="settings-deb-wrap"><DebInstallerCore /></div>
        </div>
      );
      break;
    default:
      page = <AppearancePage theme={theme} onThemeChange={onThemeChange} />;
  }

  return (
    <div className="settings-shell">
      <aside className="settings-side" aria-label="Разделы Winly Settings">
        <button type="button" className="settings-account-card" onClick={() => select("account")} title="Открыть учётную запись">
          <span className="settings-avatar">{initials}</span>
          <span className="settings-account-copy">
            <strong>{bootstrap.user.fullName || "Локальная учётка"}</strong>
            <small>{bootstrap.user.isAdmin ? "Локальный администратор" : "Локальный пользователь"} · {bootstrap.user.name}</small>
          </span>
          <Glyph name="chevronRight" size={15} />
        </button>

        <div className="settings-search">
          <Glyph name="search" size={16} />
          <input
            type="search"
            value={query}
            placeholder="Найти параметр"
            aria-label="Поиск по параметрам"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && filtered.length > 0) {
                event.preventDefault();
                select(filtered[0].id);
              }
              if (event.key === "Escape" && query) {
                event.preventDefault();
                setQuery("");
              }
            }}
          />
          {query && (
            <button type="button" className="settings-search-clear" aria-label="Очистить поиск" onClick={() => setQuery("")}>
              <Glyph name="close" size={13} />
            </button>
          )}
        </div>

        <nav className="settings-nav" aria-label="Навигация">
          {groups.length === 0 ? (
            <div className="settings-nav-empty">Ничего не найдено. Попробуйте «обои», «сеть» или «обновления».</div>
          ) : (
            groups.map((group) => (
              <div className="settings-nav-group" key={group.name}>
                <div className="settings-nav-label">{group.name}</div>
                {group.items.map((section) => (
                  <button
                    type="button"
                    key={section.id}
                    className={`settings-nav-item${active === section.id ? " active" : ""}`}
                    aria-current={active === section.id ? "page" : undefined}
                    onClick={() => select(section.id)}
                  >
                    <span className="settings-nav-icon"><Glyph name={section.icon} size={18} /></span>
                    <span className="settings-nav-copy">
                      <strong>{section.title}</strong>
                      <small>{section.short}</small>
                    </span>
                    {active === section.id && <Glyph name="chevronRight" size={14} />}
                  </button>
                ))}
              </div>
            ))
          )}
        </nav>

        <div className="settings-side-footer">
          <img src="./logo/winly-mark.svg" width={26} height={26} alt="" />
          <div>
            <strong>Winly {bootstrap.version}</strong>
            <small>Debian 13.8 trixie · {theme.edition === "11" ? "редакция 11" : "редакция 10"}</small>
          </div>
        </div>
      </aside>

      <main className="settings-main">
        <header className="settings-main-head">
          <div>
            <span className="settings-eyebrow">Winly Settings</span>
            <h1>{current.title}</h1>
            <p>{current.short}</p>
          </div>
          <div className="settings-head-badge">
            <span className={`edition-pill ed-${theme.edition}`}>Winly {theme.edition}</span>
            <span className="theme-pill">{theme.colorMode === "dark" ? "Тёмная тема" : "Светлая тема"}</span>
          </div>
        </header>
        <div className="settings-content" key={active}>{page}</div>
      </main>

      {notice && (
        <div className="settings-toast" role="status">
          <Glyph name="check_circle" size={17} />
          <span>{notice}</span>
          <button type="button" aria-label="Закрыть уведомление" onClick={() => setNotice(null)}><Glyph name="close" size={13} /></button>
        </div>
      )}
    </div>
  );
}
