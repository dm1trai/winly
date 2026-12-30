import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { previewCall, previewListen } from "./preview";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function call<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (isTauri) return await invoke<T>(command, args);
  return await previewCall<T>(command, args);
}

/** Меняет заголовок окна Hub; в preview и при ошибках молча игнорируется. */
export async function setWindowTitle(title: string): Promise<void> {
  try {
    await call<void>("set_window_title", { title });
  } catch {
    // Заголовок — не критичная часть интерфейса.
  }
}

export async function listenEvent<T>(event: string, handler: (payload: T) => void): Promise<UnlistenFn> {
  if (isTauri) {
    return await listen<T>(event, (message) => handler(message.payload));
  }
  return await previewListen<T>(event, handler);
}

export function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return String(error);
}

export async function runWithLogs<T>(
  command: string,
  args: Record<string, unknown>,
  onLog: (line: string) => void,
): Promise<T> {
  let unlisten: UnlistenFn | null = null;
  try {
    unlisten = await listenEvent<string>("helper-log", onLog);
  } catch {
    // Logs are optional if the event bridge is unavailable.
  }
  try {
    return await call<T>(command, args);
  } finally {
    if (unlisten) unlisten();
  }
}
