import Link from "next/link";
import Navigation from "./components/Navigation";
import HeroSection from "./components/HeroSection";
import Features from "./components/Features";
import HowItWorks from "./components/HowItWorks";
import GetStarted from "./components/GetStarted";
import Footer from "./components/Footer";

export default function LandingPage() {
  return (
    <div data-landing-root className="landing-root min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <a href="#landing-main" className="skip-link">
        Skip to content
      </a>
      <Navigation />
      <main id="landing-main">
        <HeroSection />
        <Features />
        <HowItWorks />
        <GetStarted />
        <section
          aria-labelledby="closing-cta-title"
          className="border-b border-[var(--border)] bg-[var(--surface-muted)]"
        >
          <div className="landing-frame landing-band landing-closing">
            <div className="min-w-0 max-w-[var(--layout-reading-max)]">
              <p className="landing-eyebrow">Start here</p>
              <h2 id="closing-cta-title" className="landing-h2 mt-3">
                Point your coding agents at one gateway.
              </h2>
              <p className="mt-3 text-base leading-6 text-[var(--text-muted)]">
                Run KRouter9 locally, add your providers, and keep each client configured with one base URL.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/dashboard" className="btn-primary inline-flex">
                Open dashboard
              </Link>
              <Link href="/docs" className="btn-secondary inline-flex">
                Read docs
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
