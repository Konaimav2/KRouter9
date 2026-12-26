"use client";

const TONES = {
  success: "border-[color-mix(in_srgb,var(--success)_32%,transparent)] bg-[var(--success-wash)] text-[var(--success)]",
  warning: "border-[color-mix(in_srgb,var(--warning)_32%,transparent)] bg-[var(--warning-wash)] text-[var(--warning)]",
  info: "border-[color-mix(in_srgb,var(--info)_32%,transparent)] bg-[var(--info-wash)] text-[var(--info)]",
  error: "border-[color-mix(in_srgb,var(--danger)_32%,transparent)] bg-[var(--danger-wash)] text-[var(--danger)]",
};

/** Reusable status alert */
export default function StatusAlert({ status, className = "" }) {
  const tone = TONES[status?.type] || TONES.error;
  const renderMessage = (msg) => {
    const parts = String(msg || "").split(/(https?:\/\/[^\s]+)/g);
    return parts.map((part, i) =>
      /^https?:\/\//.test(part)
        ? <a key={i} href={part} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">{part}</a>
        : part
    );
  };

  return (
    <div role="status" className={`rounded-[var(--radius-control)] border px-3 py-2 text-sm ${tone} ${className}`}>
      {renderMessage(status?.message)}
    </div>
  );
}
