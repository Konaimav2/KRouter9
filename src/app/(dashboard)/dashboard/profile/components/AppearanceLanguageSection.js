"use client";

import {
  LanguageSwitcher,
  Panel,
  PanelBody,
  PanelHeader,
  ThemeToggle,
} from "@/shared/components";

export default function AppearanceLanguageSection() {
  return (
    <Panel id="appearance-language" tabIndex={-1} className="min-w-0 scroll-mt-4">
      <PanelHeader title="Appearance & language" />
      <PanelBody className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Theme</h3>
            <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
              Light, dark, or system preference. The choice is stored in this browser. The same
              control is in the top bar.
            </p>
          </div>
          <ThemeToggle />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
          <div className="min-w-0">
            <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Language</h3>
            <p className="mt-1 text-sm leading-5 text-[var(--text-muted)]">
              Interface language for the dashboard. The same menu is in the top bar.
            </p>
          </div>
          <LanguageSwitcher />
        </div>
      </PanelBody>
    </Panel>
  );
}
