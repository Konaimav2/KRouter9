import Link from "next/link";
import Icon from "@/shared/components/Icon";

export const metadata = {
  title: "Page not found | KRouter9",
};

export default function NotFound() {
  return (
    <main className="warm-error-shell">
      <section className="warm-error warm-error--not-found" aria-labelledby="not-found-title">
        <div className="warm-error__top">
          <span className="warm-error__mark" aria-hidden="true">
            <Icon name="search_off" size={20} />
          </span>
          <p className="warm-error__code data-text">404</p>
        </div>
        <div className="warm-error__body">
          <h1 id="not-found-title" className="page-title text-title font-semibold tracking-[-0.02em]">Page not found</h1>
          <p>
            This address does not match a dashboard page. Check the URL or return to the dashboard.
          </p>
        </div>
        <div className="warm-error__actions">
          <Link href="/dashboard" className="btn-primary min-h-11">
            Dashboard
          </Link>
          <Link href="/landing" className="btn-secondary min-h-11">
            Public overview
          </Link>
        </div>
      </section>
    </main>
  );
}
