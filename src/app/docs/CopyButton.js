"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/shared/components/Icon";

// tone="code": the button sits inside .code-surface (dark in both themes), so its
// colors resolve through the dark token scope plus the paired code-muted token.
const TONES = {
  default: "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]",
  code: "text-[var(--code-muted)] border-[var(--border-strong)] bg-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--text)]",
};

export default function CopyButton({ text, path, label = "Copy", tone = "default" }) {
  const [state, setState] = useState("idle");
  const timerRef = useRef(null);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const onCopy = async () => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const value = (path ? `${origin}${path}` : (text || "")).split("$BASE").join(origin);
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
      timerRef.current = setTimeout(() => setState("idle"), 1600);
    } catch {
      setState("failed");
    }
  };

  const visibleLabel = state === "copied" ? "Copied" : (path ? "Copy URL" : label);

  return (
    <span className="inline-flex max-w-full min-w-0 flex-col items-end gap-1">
      <button
        type="button"
        onClick={onCopy}
        aria-label={label}
        className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[var(--radius-control)] border px-3 text-xs font-medium transition-colors ${TONES[tone] || TONES.default}`}
      >
        <Icon name={state === "copied" ? "check" : "copy"} size={15} />
        <span className="whitespace-nowrap">{visibleLabel}</span>
      </button>
      <span className="sr-only" aria-live="polite">
        {state === "copied" ? "Copied to clipboard" : state === "failed" ? "Copy failed. Select the text and copy manually." : ""}
      </span>
      {state === "failed" ? <span className="text-xs text-[var(--danger)]">Copy failed. Select the text and copy manually.</span> : null}
    </span>
  );
}
