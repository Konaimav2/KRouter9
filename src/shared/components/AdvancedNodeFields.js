"use client";

import { useId } from "react";
import PropTypes from "prop-types";
import { Input } from "@/shared/components";

// "curl-like" per-node request options: connect timeout + custom headers.
// Shared by Add-/EditCompatibleNodeModal. Header parse/serialize lives in
// @/shared/utils/nodeHeaders (unit-tested).
export default function AdvancedNodeFields({ timeoutMs, onTimeoutMs, headersText, onHeadersText }) {
  const hintId = useId();
  const headersId = useId();
  return (
    <div className="flex flex-col gap-4">
      <Input
        label="Request Timeout (ms)"
        type="number"
        min="0"
        value={timeoutMs}
        onChange={(e) => onTimeoutMs(e.target.value)}
        placeholder="60000"
        hint="Max time to wait for response headers. Blank = inherit provider default."
      />
      <div className="flex flex-col gap-2">
        <label htmlFor={headersId} className="text-sm font-medium text-[var(--text)]">
          Custom Headers
        </label>
        <textarea
          id={headersId}
          aria-describedby={hintId}
          className="wr-field min-h-24 w-full resize-y rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 font-mono text-[16px] leading-6 text-[var(--text)] placeholder:text-[var(--input-placeholder)] transition-colors duration-[var(--duration-fast)] focus-visible:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] sm:text-[13px] sm:leading-[18px]"
          value={headersText}
          onChange={(e) => onHeadersText(e.target.value)}
          placeholder={"X-Example: value\nX-Another: value"}
        />
        <p id={hintId} className="text-xs text-[var(--text-muted)]">
          One{" "}
          <code className="rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] px-1 font-mono text-[var(--text)]">
            Key: Value
          </code>{" "}
          per line. Sent on every upstream request from this node.
        </p>
      </div>
    </div>
  );
}

AdvancedNodeFields.propTypes = {
  timeoutMs: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onTimeoutMs: PropTypes.func.isRequired,
  headersText: PropTypes.string.isRequired,
  onHeadersText: PropTypes.func.isRequired,
};
