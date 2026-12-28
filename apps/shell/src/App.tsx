import { useCallback, useState, type ReactNode } from "react";
import { useActivated, useShellData } from "./bridge";
import { themeStyle } from "./theme";
import type { CommandFn, ShellSnapshot } from "./types";
import { Desktop } from "./components/Desktop";
import { Taskbar } from "./components/Taskbar";
import { StartMenu } from "./components/StartMenu";
import {
  ActionCenter,
  CalendarFlyout,
  NotificationToast,
  QuickLink,
  QuickSettings,
  RunDialog,
} from "./components/Flyouts";
import { SnapLayouts, TaskView } from "./components/Overlays";
import { PreviewDesktop } from "./PreviewDesktop";

function SurfaceContent({
  surface,
  snapshot,
  command,
  focusSignal,
}: {
  surface: string;
  snapshot: ShellSnapshot;
  command: CommandFn;
  focusSignal: number;
}): ReactNode {
  switch (surface) {
    case "desktop":
      return <Desktop snapshot={snapshot} command={command} />;
    case "taskbar":
      return <Taskbar snapshot={snapshot} command={command} />;
    case "start":
      return <StartMenu snapshot={snapshot} command={command} focusSignal={focusSignal} />;
    case "quicksettings":
      return <QuickSettings snapshot={snapshot} command={command} />;
    case "actioncenter":
      return <ActionCenter snapshot={snapshot} command={command} />;
    case "calendar":
      return <CalendarFlyout snapshot={snapshot} command={command} />;
    case "taskview":
      return <TaskView snapshot={snapshot} command={command} />;
    case "snap":
      return <SnapLayouts snapshot={snapshot} command={command} />;
    case "run":
      return <RunDialog snapshot={snapshot} command={command} focusSignal={focusSignal} />;
    case "quicklink":
      return <QuickLink snapshot={snapshot} command={command} />;
    case "toast":
      return <NotificationToast snapshot={snapshot} command={command} />;
    default:
      return <Taskbar snapshot={snapshot} command={command} />;
  }
}

function SurfaceHost({ surface }: { surface: string }) {
  const { snapshot, command } = useShellData();
  const [focusSignal, setFocusSignal] = useState(0);
  const onActivated = useCallback(() => {
    if (surface === "start" || surface === "run") setFocusSignal((value) => value + 1);
  }, [surface]);
  useActivated(onActivated);
  if (!snapshot) return null;
  const { edition, colorMode, animations } = snapshot.config;
  return (
    <div
      className={`winly-ui shell-root surface-${surface} ed-${edition} mode-${colorMode}${animations ? "" : " no-anim"}`}
      style={themeStyle(snapshot.config)}
      data-surface={surface}
    >
      <SurfaceContent surface={surface} snapshot={snapshot} command={command} focusSignal={focusSignal} />
    </div>
  );
}

export default function App() {
  const surface = new URLSearchParams(window.location.search).get("surface") || "taskbar";
  if (surface === "preview") return <PreviewDesktop />;
  return <SurfaceHost surface={surface} />;
}
