"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DashboardPage,
  LoadFailedState,
  Loading,
  PageHeader,
  Select,
} from "@/shared/components";
import useSettingsStore from "@/store/settingsStore";
import AccountSecuritySection from "./components/AccountSecuritySection";
import RemoteAccessSection from "./components/RemoteAccessSection";
import AutoPingSection from "./components/AutoPingSection";
import AppearanceLanguageSection from "./components/AppearanceLanguageSection";
import ChangelogSection from "./components/ChangelogSection";

const SECTIONS = [
  { id: "account-security", label: "Account & security" },
  { id: "remote-access", label: "Remote access & tunnel" },
  { id: "auto-ping", label: "Auto-ping" },
  { id: "appearance-language", label: "Appearance & language" },
  { id: "changelog", label: "Changelog" },
];

const NAV_GROUPS = [
  { label: "Access", ids: ["account-security", "remote-access"] },
  { label: "Routing", ids: ["auto-ping"] },
  { label: "General", ids: ["appearance-language", "changelog"] },
];

function labelFor(id) {
  return SECTIONS.find((section) => section.id === id)?.label || id;
}

export default function ProfilePage() {
  const settings = useSettingsStore((s) => s.settings);
  const loading = useSettingsStore((s) => s.loading);
  const error = useSettingsStore((s) => s.error);
  const fetchSettings = useSettingsStore((s) => s.fetchSettings);
  const [retrying, setRetrying] = useState(false);
  const [mobileSection, setMobileSection] = useState(SECTIONS[0].id);

  const load = useCallback(
    async ({ showRetry = false } = {}) => {
      if (showRetry) setRetrying(true);
      try {
        await fetchSettings({ force: true });
      } finally {
        if (showRetry) setRetrying(false);
      }
    },
    [fetchSettings]
  );

  useEffect(() => {
    // Initial settings read. Keep loading/error state in the store.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const jumpToSection = (id, event) => {
    const target = document.getElementById(id);
    if (!target) return;
    event?.preventDefault();
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    target.focus({ preventScroll: true });
    window.history.replaceState(null, "", `#${id}`);
  };

  const showInitialLoading = loading && !settings && !error;
  const showInitialError = !settings && Boolean(error);

  return (
    <DashboardPage>
      <PageHeader
        eyebrow="System"
        title="Settings"
        description="Gateway access, account security, and runtime controls."
      />

      {showInitialLoading ? <Loading label="Loading settings" rows={5} /> : null}

      {showInitialError ? (
        <LoadFailedState
          title="Couldn't load settings"
          message="Saved settings could not be loaded, so no settings controls are shown. Retry to load them again."
          onRetry={() => load({ showRetry: true })}
          retrying={retrying}
        />
      ) : null}

      {settings ? (
        <div className="flex min-w-0 flex-col gap-4">
          {error ? (
            <LoadFailedState
              title="Settings refresh failed"
              message="Showing the last settings loaded in this tab. Retry to confirm the current saved values."
              onRetry={() => load({ showRetry: true })}
              retrying={retrying}
            />
          ) : null}

          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
            <aside className="min-w-0">
              <div className="mb-2 lg:hidden">
                <Select
                  label="Settings section"
                  value={mobileSection}
                  onChange={(event) => {
                    const id = event.target.value;
                    setMobileSection(id);
                    jumpToSection(id);
                  }}
                >
                  {SECTIONS.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.label}
                    </option>
                  ))}
                </Select>
              </div>

              <nav
                aria-label="Settings sections"
                className="hidden min-w-0 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-2 lg:sticky lg:top-2 lg:block"
              >
                {NAV_GROUPS.map((group) => (
                  <div key={group.label} className="mb-2 last:mb-0">
                    <p className="m-0 px-3 py-1 text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">
                      {group.label}
                    </p>
                    <ul className="m-0 flex list-none flex-col p-0">
                      {group.ids.map((id) => (
                        <li key={id}>
                          <a
                            href={`#${id}`}
                            onClick={(event) => jumpToSection(id, event)}
                            className="hit-target flex min-h-11 items-center rounded-[var(--radius-control)] px-3 text-sm font-medium text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                          >
                            <span className="min-w-0 truncate">{labelFor(id)}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
            </aside>

            <div className="flex min-w-0 flex-col gap-5">
              <AccountSecuritySection settings={settings} />
              <RemoteAccessSection settings={settings} />
              <AutoPingSection settings={settings} />
              <AppearanceLanguageSection />
              <ChangelogSection />
            </div>
          </div>
        </div>
      ) : null}
    </DashboardPage>
  );
}
