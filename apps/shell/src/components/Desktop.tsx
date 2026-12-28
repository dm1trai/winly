import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { CommandFn, ShellSnapshot } from "../types";
import { AppIcon, Glyph, type GlyphName } from "../Icon";
import { ContextMenu } from "./ContextMenu";

interface DesktopShortcut {
  id: string;
  name: string;
  icon: string;
  glyph?: GlyphName;
  run: () => void;
}

export function Desktop({ snapshot, command }: { snapshot: ShellSnapshot; command: CommandFn }) {
  const { config, user } = snapshot;
  const edition = config.edition;
  const [selected, setSelected] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const audio = new Audio(`./sounds/startup-${edition}.wav`);
    audio.volume = 0.52;
    audio.play().catch(() => {});
    // Startup plays once when the desktop surface is created for this session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shortcuts: DesktopShortcut[] = [
    {
      id: "sys:computer",
      name: "Этот компьютер",
      icon: "explorer",
      run: () => command({ type: "launchPath", path: user.home }),
    },
    {
      id: "sys:trash",
      name: "Корзина",
      icon: "trash",
      run: () => command({ type: "launchPath", path: "trash:///" }),
    },
    {
      id: "sys:store",
      name: "Winly Store",
      icon: "store",
      run: () => command({ type: "launchApp", id: "winly-store" }),
    },
    {
      id: "sys:settings",
      name: "Параметры",
      icon: "settings",
      run: () => command({ type: "launchApp", id: "winly-settings" }),
    },
    {
      id: "sys:terminal",
      name: "Winly Terminal",
      icon: "terminal",
      run: () => command({ type: "launchApp", id: "winly-terminal" }),
    },
    ...snapshot.desktopItems.map((item) => ({
      id: `file:${item.path}`,
      name: item.name,
      icon: item.isDirectory ? "explorer" : "generic",
      run: () => command({ type: "launchPath", path: item.path }),
    })),
  ];

  const openBackgroundMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    setSelected(null);
    setMenu({ x: event.clientX, y: event.clientY });
  };

  return (
    <div
      className="desktop-surface"
      style={{ backgroundImage: `url("${config.wallpaperUrl}")` }}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) setSelected(null);
      }}
      onContextMenu={openBackgroundMenu}
    >
      <div className="desktop-icons" aria-label="Значки рабочего стола">
        {shortcuts.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`desktop-icon${selected === item.id ? " selected" : ""}`}
            aria-label={item.name}
            title={item.name}
            onClick={() => setSelected(item.id)}
            onDoubleClick={item.run}
            onKeyDown={(event) => {
              if (event.key === "Enter") item.run();
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setSelected(item.id);
            }}
          >
            <span className="desktop-icon-art">
              {item.glyph ? <Glyph name={item.glyph} size={38} /> : <AppIcon icon={item.icon} edition={edition} size={48} />}
            </span>
            <span className="desktop-icon-label">{item.name}</span>
          </button>
        ))}
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          minWidth={236}
          items={[
            {
              label: "Персонализация",
              icon: "palette",
              onClick: () => command({ type: "openSettings", section: "appearance" }),
            },
            {
              label: "Параметры экрана",
              icon: "monitor",
              onClick: () => command({ type: "openSettings", section: "display" }),
            },
            {
              label: "Открыть терминал",
              icon: "terminal",
              onClick: () => command({ type: "launchApp", id: "winly-terminal" }),
            },
            {
              label: "Обновить",
              icon: "update",
              onClick: () => command({ type: "refreshApps" }),
            },
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
