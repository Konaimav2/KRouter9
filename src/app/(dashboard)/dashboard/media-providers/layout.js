import MediaKindSwitcher from "./components/MediaKindSwitcher";

export default function MediaProvidersLayout({ children }) {
  return (
    <>
      <div className="mx-auto w-full max-w-[var(--layout-dashboard-max)] px-[var(--page-padding)] pt-6">
        <MediaKindSwitcher />
      </div>
      {children}
    </>
  );
}
