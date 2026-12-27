import { notFound, redirect } from "next/navigation";
import { MEDIA_PROVIDER_KINDS } from "@/shared/constants/providers";
import KindPageClient from "../components/KindPageClient";

export default async function MediaKindPage({ params }) {
  const { kind } = await params;
  const decoded = decodeURIComponent(kind);
  if (decoded === "webSearch" || decoded === "webFetch") {
    redirect("/dashboard/media-providers/web");
  }
  if (!MEDIA_PROVIDER_KINDS.some((item) => item.id === decoded)) {
    notFound();
  }
  return <KindPageClient kind={decoded} />;
}
