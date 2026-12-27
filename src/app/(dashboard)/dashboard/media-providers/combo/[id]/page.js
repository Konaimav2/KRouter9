import MediaComboClient from "../../components/MediaComboClient";

export default async function MediaComboPage({ params }) {
  const { id } = await params;
  return <MediaComboClient id={decodeURIComponent(id)} />;
}
