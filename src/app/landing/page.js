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
          id="open-dashboard"
          aria-labelledby="closing-cta-title"
          className="landing-closing-band border-b border-[var(--border)] bg-[var(--surface-muted)]"
        >
          <div className="landing-frame landing-band landing-closing">
            <div className="landing-closing__copy min-w-0">
              <p className="landing-eyebrow">Start here</p>
              <h2 id="closing-cta-title" className="landing-h2 mt-3">
                Point your coding agents at one gateway.
              </h2>
              <p className="landing-closing__lead">
                Run KRouter9 locally, add your provider connections, and set one base URL in every client.
              </p>
            </div>
            <div className="landing-closing__actions">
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
