import type { CSSProperties } from "react";
import type { ThemeConfig } from "./types";

function parseHex(hex: string): [number, number, number] {
  const value = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "0067c0";
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

export function defaultAccent(edition: ThemeConfig["edition"], colorMode: ThemeConfig["colorMode"]): string {
  if (edition === "11") return colorMode === "dark" ? "#4cc2ff" : "#0067c0";
  return colorMode === "dark" ? "#4cc2ff" : "#0078d7";
}

export function themeStyle(theme: ThemeConfig): CSSProperties {
  const rgb = parseHex(theme.accent);
  const lum = luminance(rgb);
  const accentText =
    theme.colorMode === "light" && lum > 0.3
      ? toHex(rgb[0] * 0.62, rgb[1] * 0.62, rgb[2] * 0.62)
      : lum < 0.24 && theme.colorMode === "dark"
        ? toHex(rgb[0] + (255 - rgb[0]) * 0.42, rgb[1] + (255 - rgb[1]) * 0.42, rgb[2] + (255 - rgb[2]) * 0.42)
        : theme.accent;
  const accentInk = lum > 0.44 ? "#071726" : "#ffffff";
  return {
    "--accent": theme.accent,
    "--accent-text": accentText,
    "--accent-ink": accentInk,
    "--accent-rgb": `${rgb[0]} ${rgb[1]} ${rgb[2]}`,
  } as CSSProperties;
}
