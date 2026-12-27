"use client";

import { useState } from "react";
import { Button } from "@/shared/components";
import { useCopyToClipboard } from "@/shared/hooks/useCopyToClipboard";

const SETUP_URL = "https://raw.githubusercontent.com/Konaimav2/KRouter9/main/scripts/krouter9-setup.sh";
const STEPS = [
  { title: "Download", command: `curl --fail --show-error --silent --location '${SETUP_URL}' --output krouter9-setup.sh`, detail: "Download to a new working directory. Do not pipe an unreviewed script to a shell." },
  { title: "Review", command: "less krouter9-setup.sh", detail: "Read the script before running it. It installs krouter9@latest through npm, whose install hooks run code, and creates a private, local-only launch scaffold." },
  { title: "Run", command: "bash krouter9-setup.sh", detail: "Type yes at the prompt to approve installation. No administrator escalation and no automatic gateway start. Existing configuration is preserved." },
];

export default function KRouter9ToolCard() {
  const { copy } = useCopyToClipboard();
  const [copiedStep, setCopiedStep] = useState(null);
  const [copyError, setCopyError] = useState(false);
  const copyCommand = async (command, title) => {
    try {
      await copy(command);
      setCopyError(false);
      setCopiedStep(title);
    } catch {
      setCopyError(true);
      setCopiedStep(null);
    }
  };
  return (
    <section aria-label="KRouter9 CLI setup" className="min-w-0 space-y-4">
      <p className="text-sm text-[var(--text-muted)]">Install the KRouter9 gateway on your own machine. The dashboard never runs these commands.</p>
      <ol className="divide-y divide-[var(--border-subtle)]">
        {STEPS.map((step) => (
          <li key={step.title} className="min-w-0 space-y-2 py-3">
            <h3 className="text-sm font-semibold text-[var(--text)]">{step.title}</h3>
            <p className="text-sm text-[var(--text-muted)]">{step.detail}</p>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <pre className="code-surface min-w-0 flex-1 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)] p-3 font-mono text-[13px] leading-[18px] text-[var(--code-fg)]" tabIndex={0} role="group" aria-label="Command"><code>{step.command}</code></pre>
              <Button variant="secondary" className="btn-secondary min-h-11" aria-label={`Copy ${step.title.toLowerCase()} command`} onClick={() => copyCommand(step.command, step.title)}>{copiedStep === step.title ? "Copied" : "Copy"}</Button>
            </div>
          </li>
        ))}
      </ol>
      {copyError && <p role="alert" className="text-sm text-[var(--danger)]">Unable to copy. Select the command and copy it manually.</p>}
      <p className="text-sm text-[var(--text-muted)]">Start explicitly with <code className="rounded-[var(--radius-compact)] bg-[var(--surface-muted)] px-1 py-0.5 text-[var(--text)]">bash ~/.krouter9/start-local.sh</code>. The scaffold binds to the loopback address (127.0.0.1) only. Configure providers and access in the local dashboard before exposing it remotely.</p>
    </section>
  );
}
