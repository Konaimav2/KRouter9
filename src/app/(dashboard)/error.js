"use client";

export default function DashboardError({ reset }) {
  return (
    <div className="warm-error" role="alert">
      <span className="warm-error__mark" aria-hidden="true">!</span>
      <h1>This section could not render.</h1>
      <p>An unexpected interface error interrupted this view. Retry or return to the dashboard.</p>
      <div className="warm-error__actions">
        <button type="button" className="btn-primary" onClick={() => reset()}>Retry</button>
        <a className="btn-secondary" href="/dashboard">Dashboard</a>
      </div>
    </div>
  );
}
