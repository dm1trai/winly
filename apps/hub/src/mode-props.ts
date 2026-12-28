import type { Bootstrap, ThemeConfig } from "./types";

/** Props passed by App.tsx to every top-level Hub mode. */
export interface ModeProps {
  bootstrap: Bootstrap;
  theme: ThemeConfig;
  onThemeChange: (theme: ThemeConfig) => Promise<void> | void;
}
