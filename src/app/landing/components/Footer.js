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
        <div className="landing-footer__top">
          <div className="landing-footer__brand min-w-0">
            <a
              href="/landing"
              className="landing-footer__brand-link inline-flex min-h-11 min-w-11 items-center gap-2 rounded-[var(--radius-compact)] text-[var(--text)] transition-colors hover:text-[var(--accent)]"
            >
              <img src="/krouter9.png" alt="" className="landing-footer__mark" />
              <span className="landing-footer__name">KRouter9</span>
            </a>
            <p className="landing-footer__tagline">
              Self-hosted AI gateway with a local dashboard, ordered fallback routes, and usage accounting.
            </p>
            <a
              href="https://github.com/Konaimav2/KRouter9"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="KRouter9 on GitHub (opens in a new tab)"
              className="landing-footer__icon inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
            >
              <Icon name="code" size={18} />
            </a>
          </div>

          {LINK_GROUPS.map((group) => (
            <nav key={group.label} aria-label={`${group.label} links`} className="landing-footer__group min-w-0">
              <p className="landing-eyebrow">{group.label}</p>
              <ul className="landing-footer__links">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      target={link.external ? "_blank" : undefined}
                      rel={link.external ? "noopener noreferrer" : undefined}
                      className="landing-footer__link inline-flex min-h-11 items-center"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="landing-footer__bottom">
          <p className="landing-footer__copyright">© 2026 KRouter9</p>
          <p className="landing-footer__note">MIT licensed. Runs on your own host.</p>
        </div>
      </div>
    </footer>
  );
}
