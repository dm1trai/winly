import { useCallback, useEffect, useState } from "react";
import type { CommandFn, CommandResult, ShellCommand, ShellSnapshot } from "./types";
import { makePreviewSnapshot } from "./preview";

interface WinlyBridge {
  invoke: (channel: string, payload?: unknown) => Promise<unknown>;
  onSnapshot: (callback: (snapshot: ShellSnapshot) => void) => () => void;
  onActivated: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    winly?: WinlyBridge;
    __winlyPreviewHandler?: (command: ShellCommand) => Promise<CommandResult> | CommandResult;
  }
}

let previewState: ShellSnapshot | null = null;

export function currentPreviewSnapshot(): ShellSnapshot {
  const params = new URLSearchParams(window.location.search);
  const edition = params.get("edition") === "10" ? "10" : "11";
  const colorMode = params.get("mode") === "light" ? "light" : "dark";
  const wallpaper = params.get("wallpaper");
  if (!previewState || previewState.config.edition !== edition || previewState.config.colorMode !== colorMode) {
    previewState = makePreviewSnapshot(edition, colorMode, wallpaper);
  }
  return previewState;
}

export async function sendCommand(command: ShellCommand): Promise<CommandResult> {
  if (window.winly) {
    return (await window.winly.invoke("shell:command", command)) as CommandResult;
  }
  if (window.__winlyPreviewHandler) {
    return await window.__winlyPreviewHandler(command);
  }
  return { ok: true };
}

export function useShellData(): { snapshot: ShellSnapshot | null; command: CommandFn } {
  const [snapshot, setSnapshot] = useState<ShellSnapshot | null>(null);
  useEffect(() => {
    if (!window.winly) {
      setSnapshot(currentPreviewSnapshot());
      const onLocation = () => setSnapshot(currentPreviewSnapshot());
      window.addEventListener("winly:preview-refresh", onLocation);
      return () => window.removeEventListener("winly:preview-refresh", onLocation);
    }
    let mounted = true;
    window.winly
      .invoke("shell:getSnapshot")
      .then((value) => {
        if (mounted) setSnapshot(value as ShellSnapshot);
      })
      .catch(() => {});
    const off = window.winly.onSnapshot((next) => {
      if (mounted) setSnapshot(next);
    });
    return () => {
      mounted = false;
      off();
    };
  }, []);
  const command = useCallback<CommandFn>(async (msg) => {
    try {
      return await sendCommand(msg);
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  }, []);
  return { snapshot, command };
}

export function useActivated(callback: () => void): void {
  useEffect(() => {
    if (!window.winly) return;
    return window.winly.onActivated(callback);
  }, [callback]);
}

export function useNow(intervalMs = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
