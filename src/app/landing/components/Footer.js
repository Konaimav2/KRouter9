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
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="mx-auto max-w-[var(--layout-content-max)] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,0.8fr)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <img src="/krouter9.png" alt="" className="size-6 object-contain" />
              <p className="font-semibold text-[var(--color-text)]">KRouter9</p>
            </div>
            <p className="mt-3 max-w-xs text-sm leading-6 text-[var(--color-text-muted)]">
              Self-hosted AI gateway with a local dashboard, ordered fallback routes, and usage accounting.
            </p>
            <a
              href="https://github.com/Konaimav2/KRouter9"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="KRouter9 on GitHub (opens in a new tab)"
              className="mt-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-text)]"
            >
              <Icon name="code" />
            </a>
          </div>
          {LINK_GROUPS.map((group) => (
            <nav key={group.label} aria-label={`${group.label} links`} className="min-w-0">
              <p className="text-xs uppercase tracking-[var(--tracking-label)] text-[var(--color-text-subtle)]">{group.label}</p>
              <ul className="mt-2 flex flex-col">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      target={link.external ? "_blank" : undefined}
                      rel={link.external ? "noopener noreferrer" : undefined}
                      className="inline-flex min-h-11 items-center text-sm text-[var(--color-text-muted)] transition-colors hover:text-[var(--color-primary)]"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-8 border-t border-[var(--color-border)] pt-6">
          <p className="text-sm text-[var(--color-text-muted)]">© 2026 KRouter9</p>
        </div>
      </div>
    </footer>
  );
}
