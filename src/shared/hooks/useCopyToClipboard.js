"use client";

import { useState, useCallback, useRef, useEffect } from "react";

/**
 * Hook for copy to clipboard with feedback.
 * @param {number} resetDelay - Time in ms before resetting copied state (default: 1600)
 * @returns {{ copied: string|null, copy: (text: string, key?: string) => Promise<void> }}
 */
export function useCopyToClipboard(resetDelay = 1600) {
  const [copied, setCopied] = useState(null);
  const timeoutRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, []);

  const copy = useCallback((text, key = "default") => {
    const write = async () => {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return;
      }
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(textarea);
      }
    };

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    return write().then(() => {
      if (!mountedRef.current) return;
      setCopied(key);
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        if (mountedRef.current) {
          setCopied(null);
        }
      }, resetDelay);
    });
  }, [resetDelay]);

  return { copied, copy };
}
