import { useEffect, useRef, useState } from "react";

export default function ItemMenu({
  label,
  items,
  placement = "down",
  trigger = "⋯",
  triggerClassName = "menu-button",
  className = "item-menu",
  triggerTitle,
  disabled = false,
  header,
}) {
  const [open, setOpen] = useState(false);
  const container = useRef(null);

  useEffect(() => {
    if (!open) return;
    function handlePointer(event) {
      if (!container.current.contains(event.target)) setOpen(false);
    }
    function handleKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handlePointer);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div className={className} ref={container}>
      <button
        className={triggerClassName}
        title={triggerTitle}
        disabled={disabled}
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <ul className={placement === "up" ? "menu menu-up" : "menu"} role="menu">
          {header && (
            <li className="menu-header" role="presentation">
              {header}
            </li>
          )}
          {items.map((item, position) => (
            <li key={item.label} className={item.danger && position > 0 ? "menu-separated" : undefined}>
              <button
                role="menuitem"
                className={item.danger ? "danger" : undefined}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
