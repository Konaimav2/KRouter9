import ProviderDetailClient from "../components/ProviderDetailClient";

export default async function ProviderDetailPage({ params }) {
  const { id } = await params;
  return <ProviderDetailClient providerParam={decodeURIComponent(id)} />;
}
