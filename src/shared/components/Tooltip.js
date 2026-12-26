"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";

export default function Tooltip({ text, children, position = "top", color }) {
  const anchorRef = useRef(null);
  const [style, setStyle] = useState(null);

  // Render via portal + fixed positioning so overflow/scroll ancestors can't clip the bubble
  const show = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const midX = rect.left + rect.width / 2;
    const midY = rect.top + rect.height / 2;
    let pos;
    if (position === "bottom") pos = { top: rect.bottom + 8, left: midX, transform: "translateX(-50%)" };
    else if (position === "left") pos = { right: window.innerWidth - rect.left + 8, top: midY, transform: "translateY(-50%)" };
    else if (position === "right") pos = { left: rect.right + 8, top: midY, transform: "translateY(-50%)" };
    else pos = { bottom: window.innerHeight - rect.top + 8, left: midX, transform: "translateX(-50%)" };
    setStyle({ position: "fixed", ...pos });
  };
  const hide = () => setStyle(null);

  return (
    <div
      ref={anchorRef}
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {style && typeof document !== "undefined" && createPortal(
        <div
          role="tooltip"
          className="wr-tooltip pointer-events-none w-max max-w-56 whitespace-normal"
          style={{ ...style, ...(color ? { backgroundColor: color, color: "var(--on-accent)" } : {}) }}
        >
          {text}
        </div>,
        document.body
      )}
    </div>
  );
}
