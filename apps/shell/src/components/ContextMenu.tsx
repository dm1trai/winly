import { useEffect, type ReactNode } from "react";
import { Glyph, type GlyphName } from "../Icon";

export interface MenuItem {
  label: string;
  icon?: GlyphName;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
  minWidth = 250,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
  minWidth?: number;
}) {
  useEffect(() => {
    const close = () => onClose();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
  const estimatedHeight = items.length * 36 + 12;
  const left = Math.max(8, Math.min(x, window.innerWidth - minWidth - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - estimatedHeight - 8));
  return (
    <div
      className="context-menu"
      style={{ left, top, minWidth }}
      role="menu"
      onPointerDown={(event) => event.stopPropagation()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          className={`context-menu-item${item.danger ? " danger" : ""}`}
          disabled={item.disabled}
          onClick={() => {
            item.onClick();
            onClose();
          }}
        >
          {item.icon ? <Glyph name={item.icon} size={16} /> : <span className="context-icon-spacer" />}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

export function NotificationButton({
  children,
  onClick,
  label,
  className = "",
}: {
  children: ReactNode;
  onClick: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
