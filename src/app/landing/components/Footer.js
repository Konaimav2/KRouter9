import Icon from "@/shared/components/Icon";

const LINK_GROUPS = [
  {
    label: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "How routing works", href: "#how-it-works" },
      { label: "Quickstart", href: "#quickstart" },
      { label: "Dashboard", href: "/dashboard" },
      { label: "Docs", href: "/docs" },
    ],
  },
  {
    label: "Project",
    links: [
      { label: "GitHub", href: "https://github.com/Konaimav2/KRouter9", external: true },
      { label: "Changelog", href: "https://github.com/Konaimav2/KRouter9/blob/main/CHANGELOG.md", external: true },
      { label: "NPM", href: "https://www.npmjs.com/package/krouter9", external: true },
      { label: "MIT License", href: "https://github.com/Konaimav2/KRouter9/blob/main/LICENSE", external: true },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
      <div className="landing-frame py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,0.8fr)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <img src="/krouter9.png" alt="" className="size-6 shrink-0 object-contain" />
              <p className="text-base font-semibold text-[var(--text)]">KRouter9</p>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-5 text-[var(--text-muted)]">
              Self-hosted AI gateway with a local dashboard, ordered fallback routes, and usage accounting.
            </p>
            <a
              href="https://github.com/Konaimav2/KRouter9"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="KRouter9 on GitHub (opens in a new tab)"
              className="mt-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <Icon name="code" size={18} />
            </a>
          </div>

          {LINK_GROUPS.map((group) => (
            <nav key={group.label} aria-label={`${group.label} links`} className="min-w-0">
              <p className="landing-eyebrow">{group.label}</p>
              <ul className="mt-2 flex list-none flex-col p-0">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      target={link.external ? "_blank" : undefined}
                      rel={link.external ? "noopener noreferrer" : undefined}
                      className="inline-flex min-h-11 items-center text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-8 border-t border-[var(--border)] pt-6">
          <p className="text-sm text-[var(--text-muted)]">© 2026 KRouter9</p>
        </div>
      </div>
    </footer>
  );
}
