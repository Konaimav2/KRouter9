"use client";

import { useEffect, useState } from "react";
import { LOCALES, LOCALE_COOKIE, normalizeLocale } from "@/i18n/config";
import { reloadTranslations } from "@/i18n/runtime";
import { LOCALE_FLAGS } from "@/shared/constants/locales";
import Modal from "./Modal";
import Icon from "./Icon";
import { cn } from "@/shared/utils/cn";

function getLocaleFromCookie() {
  if (typeof document === "undefined") return "en";
  const cookie = document.cookie.split(";").find((c) => c.trim().startsWith(`${LOCALE_COOKIE}=`));
  return normalizeLocale(cookie ? decodeURIComponent(cookie.split("=")[1]) : "en");
}

/** Language menu — persists preference via /api/locale, reloads runtime translations in place. DESIGN.md 6.1/12.3. */
export default function LanguageSwitcher({ open, onClose, hideTrigger, className }) {
  const [locale, setLocale] = useState("en");
  const [internalOpen, setInternalOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const isControlled = typeof open === "boolean";
  const isOpen = isControlled ? open : internalOpen;

  useEffect(() => {
    // One-time read of the locale cookie on mount; not a reactive cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLocale(getLocaleFromCookie());
  }, []);

  const close = () => {
    if (isControlled) onClose?.();
    else setInternalOpen(false);
  };

  const handleSetLocale = async (next) => {
    if (next === locale || pending) return;
    setPending(true);
    try {
      await fetch("/api/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      await reloadTranslations();
      setLocale(next);
      close();
    } finally {
      setPending(false);
    }
  };

  return (
    <div className={className}>
      {!hideTrigger ? (
        <button
          type="button"
          onClick={() => setInternalOpen(true)}
          aria-label="Language"
          title="Language"
          className="hit-target grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
        >
          <Icon name="language" size={20} />
        </button>
      ) : null}

      <Modal open={isOpen} onClose={close} title="Select language" width="md">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2">
          {LOCALES.map((item) => {
            const active = locale === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => handleSetLocale(item)}
                disabled={pending}
                aria-pressed={active}
                className={cn(
                  "hit-target flex min-h-11 w-full flex-col items-center gap-1 rounded-[var(--radius-control)] border px-2 py-3 text-xs font-medium",
                  active ? "border-[var(--accent)] bg-[var(--accent-pill-bg)] text-[var(--accent)]" : "border-transparent text-[var(--text)] hover:bg-[var(--surface-hover)]",
                  pending && "cursor-wait opacity-70"
                )}
              >
                <span className="text-2xl" aria-hidden="true">{LOCALE_FLAGS[item] || "\uD83C\uDF10"}</span>
                <span className="line-clamp-2 min-h-8 text-center leading-tight">{item}</span>
                {active ? <Icon name="check" size={14} /> : null}
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
