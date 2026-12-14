import { NextResponse } from "next/server";
import { deleteProviderConnectionsByProvider, deleteProviderNode, getProviderConnections, getProviderNodeById, updateProviderConnection, updateProviderNode } from "@/models";
import { MODEL_PREFIX_PATTERN } from "@/shared/constants/providers";
import { keepMaskedHeaderMap, maskHeaderMap } from "@/lib/secretMask.js";

// PUT /api/provider-nodes/[id] - Update provider node
export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { name, prefix, apiType, baseUrl, userAgent, timeoutMs, customHeaders } = body;
    const node = await getProviderNodeById(id);

    if (!node) {
      return NextResponse.json({ error: "Provider node not found" }, { status: 404 });
    }

    if (!name?.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    if (!prefix?.trim()) {
      return NextResponse.json({ error: "Prefix is required" }, { status: 400 });
    }

    if (!MODEL_PREFIX_PATTERN.test(prefix.trim())) {
      return NextResponse.json(
        { error: "Prefix must be a model prefix: letters, numbers, dot, dash or underscore (for example `logits`). Enter the base URL in the Base URL field, not here." },
        { status: 400 },
      );
    }

    // Only validate apiType for OpenAI Compatible nodes
    if (node.type === "openai-compatible" && (!apiType || !["chat", "responses"].includes(apiType))) {
      return NextResponse.json({ error: "Invalid OpenAI compatible API type" }, { status: 400 });
    }

    if (!baseUrl?.trim()) {
      return NextResponse.json({ error: "Base URL is required" }, { status: 400 });
    }

    let sanitizedBaseUrl = baseUrl.trim();
    
    // Sanitize Base URL for Anthropic Compatible
    if (node.type === "anthropic-compatible") {
      sanitizedBaseUrl = sanitizedBaseUrl.replace(/\/$/, "");
      if (sanitizedBaseUrl.endsWith("/messages")) {
        sanitizedBaseUrl = sanitizedBaseUrl.slice(0, -9); // remove /messages
      }
    }

    // Sanitize Base URL for Custom Embedding (strip trailing slash and /embeddings)
    if (node.type === "custom-embedding") {
      sanitizedBaseUrl = sanitizedBaseUrl.replace(/\/$/, "");
      if (sanitizedBaseUrl.endsWith("/embeddings")) {
        sanitizedBaseUrl = sanitizedBaseUrl.slice(0, -"/embeddings".length);
      }
    }

    const updates = {
      name: name.trim(),
      prefix: prefix.trim(),
      baseUrl: sanitizedBaseUrl,
    };

    if (node.type === "openai-compatible") {
      updates.apiType = apiType;
    }

    // Node-level UA override ("": clear). Propagated to connections below.
    // undefined value = clear (JSON drops undefined on persist).
    if (userAgent !== undefined) {
      updates.userAgent = typeof userAgent === "string" ? userAgent.trim() : "";
      if (!updates.userAgent) updates.userAgent = undefined;
    }

    // Node-level request timeout (ms) and custom headers ("curl-like").
    // undefined = leave untouched; empty/null = clear.
    if (timeoutMs !== undefined) {
      const n = Number(timeoutMs);
      updates.timeoutMs = Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
    }
    if (customHeaders !== undefined) {
      updates.customHeaders = (customHeaders && typeof customHeaders === "object" && !Array.isArray(customHeaders))
        ? keepMaskedHeaderMap(customHeaders, node.customHeaders)
        : undefined;
    }

    const updated = await updateProviderNode(id, updates);

    const connections = await getProviderConnections({ provider: id });
    await Promise.all(connections.map((connection) => (
      updateProviderConnection(connection.id, {
        providerSpecificData: {
          ...(connection.providerSpecificData || {}),
          prefix: prefix.trim(),
          apiType: node.type === "openai-compatible" ? apiType : undefined,
          baseUrl: sanitizedBaseUrl,
          nodeName: updated.name,
          ...(userAgent !== undefined
            ? (typeof userAgent === "string" && userAgent.trim()
              ? { userAgent: userAgent.trim() }
              : { userAgent: undefined })
            : {}),
          ...(timeoutMs !== undefined
            ? (updated.timeoutMs ? { timeoutMs: updated.timeoutMs } : { timeoutMs: undefined })
            : {}),
          ...(customHeaders !== undefined
            ? (updated.customHeaders ? { customHeaders: updated.customHeaders } : { customHeaders: undefined })
            : {}),
        }
      })
    )));

    return NextResponse.json({ node: updated?.customHeaders
      ? { ...updated, customHeaders: maskHeaderMap(updated.customHeaders) }
      : updated });
  } catch (error) {
    console.log("Error updating provider node:", error);
    return NextResponse.json({ error: "Failed to update provider node" }, { status: 500 });
  }
}

// DELETE /api/provider-nodes/[id] - Delete provider node and its connections
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const node = await getProviderNodeById(id);

    if (!node) {
      return NextResponse.json({ error: "Provider node not found" }, { status: 404 });
    }

    await deleteProviderConnectionsByProvider(id);
    await deleteProviderNode(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.log("Error deleting provider node:", error);
    return NextResponse.json({ error: "Failed to delete provider node" }, { status: 500 });
  }
}
