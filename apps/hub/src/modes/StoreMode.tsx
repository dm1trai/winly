import { useEffect, useState } from "react";
import { setWindowTitle } from "../bridge";
import { Glyph } from "../Icon";
import type { ModeProps } from "../mode-props";
import { ComponentsPage, StorePage } from "../pages/AppsPages";

/** Отдельное приложение «Магазин приложений»: каталог и наборы компонентов. */
export function StoreMode(_props: ModeProps) {
  const [tab, setTab] = useState<"apps" | "components">("apps");

  useEffect(() => {
    void setWindowTitle("Магазин приложений");
  }, []);

  return (
    <div className="store-shell">
      <header className="store-topbar">
        <div className="store-brand">
          <img src="./logo/winly-mark.svg" width={36} height={36} alt="" />
          <div>
            <strong>Магазин приложений</strong>
            <small>Приложения Debian 13 и наборы компонентов</small>
          </div>
        </div>
        <div className="store-tabs" role="tablist" aria-label="Разделы магазина">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "apps"}
            className={`store-tab${tab === "apps" ? " active" : ""}`}
            onClick={() => setTab("apps")}
          >
            <Glyph name="store" size={17} /> Приложения
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "components"}
            className={`store-tab${tab === "components" ? " active" : ""}`}
            onClick={() => setTab("components")}
          >
            <Glyph name="apps" size={17} /> Компоненты
          </button>
        </div>
      </header>
      <main className="store-content" key={tab}>
        {tab === "apps" ? <StorePage /> : <ComponentsPage />}
      </main>
    </div>
  );
}
