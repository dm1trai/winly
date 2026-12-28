import { useState } from "react";
import { createRoot } from "react-dom/client";
import { TerminalMode } from "../src/modes/TerminalMode";
import type { Bootstrap, ThemeConfig } from "../src/types";

const params = new URLSearchParams(location.search);
const edition = params.get("edition") === "10" ? "10" : "11";
const colorMode = params.get("color") === "light" ? "light" : "dark";
const accent = params.get("accent") || "#4cc2ff";

const baseBootstrap: Bootstrap = {
  mode: "terminal",
  section: "",
  version: "0.1.0",
  user: { name: "dmitry", fullName: "Дмитрий", home: "/home/dmitry", isAdmin: true },
  hostname: "winly-pc",
  theme: { edition, colorMode, accent, animations: params.get("motion") !== "off", wallpaper: "" },
  live: false,
};

function Harness() {
  const [theme, setTheme] = useState<ThemeConfig>(baseBootstrap.theme);
  return (
    <TerminalMode
      bootstrap={{ ...baseBootstrap, theme }}
      theme={theme}
      onThemeChange={async (next) => setTheme(next)}
    />
  );
}

const rootEl = document.getElementById("root");
if (rootEl) createRoot(rootEl).render(<Harness />);
