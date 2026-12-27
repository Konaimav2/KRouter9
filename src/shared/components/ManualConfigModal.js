"use client";

import Icon from "@/shared/components/Icon";
import { useState } from "react";
import Modal from "./Modal";
import Button from "./Button";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

// `resolveCopyContent(index)` (optional) supplies the text actually copied,
// e.g. the config with a lazily revealed key while the preview stays masked.
// Resolving to null/undefined cancels the copy.
export default function ManualConfigModal({ isOpen, onClose, title = "Manual Configuration", configs = [], resolveCopyContent }) {
  const { copy } = useCopyToClipboard();
  const [copiedIndex, setCopiedIndex] = useState(null);

  const copyConfig = async (shown, index) => {
    const text = resolveCopyContent ? await resolveCopyContent(index) : shown;
    if (text == null) return;
    copy(text, `manualconfig-${index}`);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="xl">
      <div className="flex flex-col gap-4">
        {configs.map((config, index) => (
          <div key={index} className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 break-words text-sm font-medium text-[var(--text)]">{config.filename}</span>
              <Button
                variant="secondary"
                size="sm"
                aria-label={copiedIndex === index ? `Copied ${config.filename}` : `Copy ${config.filename}`}
                onClick={() => copyConfig(config.content, index)}
              >
                <Icon name={copiedIndex === index ? "check" : "content_copy"} className="text-[16px]" />
                {copiedIndex === index ? "Copied!" : "Copy"}
              </Button>
            </div>
            <pre
              tabIndex={0}
              role="group"
              aria-label={`${config.filename} configuration`}
              className="code-surface auth-code-block max-h-60 overflow-y-auto overflow-x-auto whitespace-pre-wrap break-all rounded-[var(--radius-control)] border border-[var(--border-strong)] px-3 py-2 font-mono text-[13px] leading-[18px] text-[var(--code-fg)]"
            >
              {config.content}
            </pre>
          </div>
        ))}
        <span className="sr-only" aria-live="polite">
          {copiedIndex !== null ? "Copied to clipboard" : ""}
        </span>
      </div>
    </Modal>
  );
}
