import Link from "next/link";

export const metadata = {
  title: "Page not found | KRouter9",
};

export default function NotFound() {
  return (
    <main className="warm-error-shell">
      <section className="warm-error" aria-labelledby="not-found-title">
        <p className="warm-error__code data-text">404</p>
        <h1 id="not-found-title" className="page-title text-title font-semibold tracking-[-0.02em]">Page not found</h1>
        <p>
          This address does not match a dashboard page. Check the URL or go back to the dashboard.
        </p>
        <div className="warm-error__actions">
          <Link href="/" className="btn-secondary min-h-11">
            Home
          </Link>
          <Link href="/dashboard" className="btn-primary min-h-11">
            Dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
