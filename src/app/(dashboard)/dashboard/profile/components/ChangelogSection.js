"use client";

import { useState } from "react";
import {
  Button,
  ChangelogModal,
  Panel,
  PanelBody,
  PanelHeader,
} from "@/shared/components";
import { APP_CONFIG } from "@/shared/constants/config";

export default function ChangelogSection() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Panel id="changelog" tabIndex={-1} className="min-w-0 scroll-mt-4">
        <PanelHeader
          title="Changelog"
          actions={
            <Button variant="secondary" icon="history" onClick={() => setOpen(true)}>
              Open change log
            </Button>
          }
        />
        <PanelBody>
          <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
            Installed version{" "}
            <span className="data-text text-[var(--text)]">v{APP_CONFIG.version}</span>. The change
            log is served from this deployment&apos;s local CHANGELOG.md and lists shipped changes
            and fixes.
          </p>
        </PanelBody>
      </Panel>
      <ChangelogModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
