import { DashboardLayout, SkipLink } from "@/shared/components/layouts";

export default function DashboardRootLayout({ children }) {
  return (
    <>
      <SkipLink />
      <DashboardLayout>{children}</DashboardLayout>
    </>
  );
}
