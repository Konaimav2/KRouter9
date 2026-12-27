import { notFound } from "next/navigation";
import { CLI_TOOL_BY_ID } from "../toolConfig";
import ToolDetailClient from "./ToolDetailClient";

export default async function ToolDetailPage({ params }) {
  const { toolId } = await params;
  const tool = CLI_TOOL_BY_ID[toolId];
  if (!tool) notFound();
  return <ToolDetailClient toolId={toolId} />;
}
