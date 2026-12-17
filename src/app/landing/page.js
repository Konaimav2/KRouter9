import Link from "next/link";
import Navigation from "./components/Navigation";
import HeroSection from "./components/HeroSection";
import Features from "./components/Features";
import HowItWorks from "./components/HowItWorks";
import GetStarted from "./components/GetStarted";
import Footer from "./components/Footer";

export default function LandingPage() {
  return (
    <div data-landing-root className="min-h-dvh bg-[var(--color-canvas)] text-[var(--color-text)]">
      <Navigation />
      <main>
        <HeroSection />
        <Features />
        <HowItWorks />
        <GetStarted />
        <section className="border-b border-[var(--color-border)]">
          <div className="mx-auto flex max-w-[var(--layout-content-max)] flex-col gap-6 px-4 py-12 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8 lg:py-16">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold text-[var(--color-text)]">Point your coding agents at one gateway.</h2>
              <p className="mt-2 max-w-[var(--layout-reading-max)] text-sm leading-6 text-[var(--color-text-muted)]">
                Run KRouter9 locally, add your providers, and keep each client configured with one base URL.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/dashboard"
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-on-primary)] transition-colors hover:bg-[var(--color-primary-hover)]"
              >
                Open dashboard
              </Link>
              <Link
                href="/docs"
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 text-sm font-semibold text-[var(--color-text)] transition-colors hover:bg-[var(--color-surface-hover)]"
              >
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
