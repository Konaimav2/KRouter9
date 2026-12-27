"use client";

import { useEffect, useState } from "react";
import Modal from "./Modal";
import { Skeleton } from "./Loading";
import LoadFailedState from "./LoadFailedState";

/** Fetches /api/changelog (served from this deployment's own CHANGELOG.md). */
export default function ChangelogModal({ open, onClose }) {
  const [state, setState] = useState("loading");
  const [markdown, setMarkdown] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState("loading");
    fetch("/api/changelog")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (cancelled) return;
        setMarkdown(text);
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} title="Change log" width="md">
      {state === "loading" ? (
        <div className="space-y-2" role="status" aria-busy="true">
          <span className="sr-only">Loading change log</span>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      ) : state === "error" ? (
        <LoadFailedState title="Couldn't load the change log" onRetry={() => setState("loading")} />
      ) : (
        <pre className="data-text whitespace-pre-wrap text-xs leading-6 text-[var(--text)]">{markdown}</pre>
      )}
    </Modal>
  );
}
