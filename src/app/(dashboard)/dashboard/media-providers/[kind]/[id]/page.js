import MediaProviderDetailClient from "../../components/MediaProviderDetailClient";

export default async function MediaProviderDetailPage({ params }) {
  const { kind, id } = await params;
  return (
    <MediaProviderDetailClient kind={decodeURIComponent(kind)} id={decodeURIComponent(id)} />
  );
}
