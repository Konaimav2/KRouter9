import { NextResponse } from "next/server";
import {
  getProviderConnectionById,
  getProxyPoolById,
  updateProviderConnection,
  deleteProviderConnection,
} from "@/models";
import { applyCustomHeaders } from "open-sse/utils/customHeaders.js";
import { keepMaskedHeaderMap, isMaskedSecret } from "@/lib/secretMask.js";
import { toProviderConnectionResponse, usesAwsCredentialForm } from "@/lib/providerConnectionResponse";
import { isOpenAICompatibleProvider, isAnthropicCompatibleProvider, isCustomEmbeddingProvider } from "@/shared/constants/providers";

export function normalizeProxyConfig(body = {}, existingProxyUrl = "") {
  const hasAnyProxyField =
    Object.prototype.hasOwnProperty.call(body, "connectionProxyEnabled") ||
    Object.prototype.hasOwnProperty.call(body, "connectionProxyUrl") ||
    Object.prototype.hasOwnProperty.call(body, "connectionNoProxy");

  if (!hasAnyProxyField) return { hasAnyProxyField: false };

  const enabled = body?.connectionProxyEnabled === true;
  const rawUrl = typeof body?.connectionProxyUrl === "string" ? body.connectionProxyUrl.trim() : "";
  // Empty/masked URL = keep existing secret (browser only ever sees the masked
  // form; never persist it over the real URL).
  const url = (!rawUrl || rawUrl.includes("***")) ? null : rawUrl;
  const noProxy = typeof body?.connectionNoProxy === "string" ? body.connectionNoProxy.trim() : "";

  // Blank on edit keeps the stored secret when one exists; a missing secret
  // with proxy enabled is still a 400 (create path / first-time setup).
  if (enabled && !url && !String(existingProxyUrl || "").trim()) {
    return {
      hasAnyProxyField: true,
      error: "Connection proxy URL is required when connection proxy is enabled",
    };
  }

  return {
    hasAnyProxyField: true,
    connectionProxyEnabled: enabled,
    connectionProxyUrl: url,
    connectionNoProxy: noProxy,
  };
}

async function normalizeProxyPoolUpdate(proxyPoolIdInput) {
  if (proxyPoolIdInput === undefined) {
    return { hasProxyPoolField: false, proxyPoolId: null };
  }

  if (proxyPoolIdInput === null || proxyPoolIdInput === "" || proxyPoolIdInput === "__none__") {
    return { hasProxyPoolField: true, proxyPoolId: null };
  }

  const proxyPoolId = String(proxyPoolIdInput).trim();
  if (!proxyPoolId) {
    return { hasProxyPoolField: true, proxyPoolId: null };
  }

  const proxyPool = await getProxyPoolById(proxyPoolId);
  if (!proxyPool) {
    return { hasProxyPoolField: true, error: "Proxy pool not found" };
  }

  return { hasProxyPoolField: true, proxyPoolId };
}

function shouldMergeProviderSpecificData(existing, incoming, hasLegacyProxy, hasProxyPoolField) {
  return existing !== undefined || incoming !== undefined || hasLegacyProxy || hasProxyPoolField;
}

// GET /api/providers/[id] - Get single connection
export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const connection = await getProviderConnectionById(id);

    if (!connection) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    // Hide sensitive fields
    const result = toProviderConnectionResponse(connection);

    return NextResponse.json({ connection: result });
  } catch (error) {
    console.log("Error fetching connection:", error);
    return NextResponse.json({ error: "Failed to fetch connection" }, { status: 500 });
  }
}

// PUT /api/providers/[id] - Update connection
export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const {
      name,
      priority,
      globalPriority,
      defaultModel,
      isActive,
      apiKey,
      testStatus,
      lastError,
      lastErrorAt,
      providerSpecificData
    } = body;

    const existing = await getProviderConnectionById(id);
    if (!existing) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    const proxyConfig = normalizeProxyConfig(body, existing?.providerSpecificData?.connectionProxyUrl);
    if (proxyConfig.error) {
      return NextResponse.json({ error: proxyConfig.error }, { status: 400 });
    }

    const proxyPoolResult = await normalizeProxyPoolUpdate(body.proxyPoolId);
    if (proxyPoolResult.error) {
      return NextResponse.json({ error: proxyPoolResult.error }, { status: 400 });
    }

    // Custom per-connection request headers and User-Agent (any provider type).
    // Sanitized via the shared runtime helper (reserved auth/host headers refused).
    const customHeadersUpdate = {};
    let hasCustomHeadersUpdate = false;
    if (body.customHeaders !== undefined) {
      hasCustomHeadersUpdate = true;
      if (body.customHeaders && typeof body.customHeaders === "object" && !Array.isArray(body.customHeaders)) {
        // Header values are masked on read; a masked value keeps the stored secret.
        const mergedHeaders = keepMaskedHeaderMap(
          body.customHeaders,
          existing?.providerSpecificData?.customHeaders,
        );
        Object.assign(customHeadersUpdate, applyCustomHeaders({}, mergedHeaders));
      }
    }
    const userAgentUpdate = typeof body.userAgent === "string" ? body.userAgent.trim() : undefined;
    // U1: node-based (compatible) connections inherit the node-level UA —
    // per-key userAgent updates are ignored for them (node editor owns it).
    const isNodeOwned =
      isOpenAICompatibleProvider(existing.provider) ||
      isAnthropicCompatibleProvider(existing.provider) ||
      isCustomEmbeddingProvider(existing.provider);
    const hasUserAgentUpdate = body.userAgent !== undefined && !isNodeOwned;
    if (isNodeOwned && providerSpecificData && typeof providerSpecificData === "object") {
      delete providerSpecificData.userAgent;
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (priority !== undefined) updateData.priority = priority;
    if (globalPriority !== undefined) updateData.globalPriority = globalPriority;
    if (defaultModel !== undefined) updateData.defaultModel = defaultModel;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (apiKey && existing.authType === "apikey") updateData.apiKey = apiKey;
    if (testStatus !== undefined) updateData.testStatus = testStatus;
    if (lastError !== undefined) updateData.lastError = lastError;
    if (lastErrorAt !== undefined) updateData.lastErrorAt = lastErrorAt;

    if (
      hasCustomHeadersUpdate ||
      hasUserAgentUpdate ||
      shouldMergeProviderSpecificData(
        existing.providerSpecificData,
        providerSpecificData,
        proxyConfig.hasAnyProxyField,
        proxyPoolResult.hasProxyPoolField
      )
    ) {
      const incomingProviderSpecificData = { ...(providerSpecificData || {}) };
      // Masked reads must never overwrite the stored secrets. A masked cookie
      // is dropped (existing kept); masked header values fall back per name.
      if (isMaskedSecret(incomingProviderSpecificData.cookie)) {
        delete incomingProviderSpecificData.cookie;
      }
      if (incomingProviderSpecificData.customHeaders !== undefined) {
        incomingProviderSpecificData.customHeaders = keepMaskedHeaderMap(
          incomingProviderSpecificData.customHeaders,
          existing?.providerSpecificData?.customHeaders,
        );
      }
      const isAwsCredential = usesAwsCredentialForm(existing.provider);
      // A blank password input keeps the saved secret; null explicitly clears it.
      if (isAwsCredential && incomingProviderSpecificData.sessionToken === "") {
        delete incomingProviderSpecificData.sessionToken;
      }
      updateData.providerSpecificData = {
        ...(existing.providerSpecificData || {}),
        ...incomingProviderSpecificData,
      };
      if (isAwsCredential && incomingProviderSpecificData.sessionToken === null) {
        delete updateData.providerSpecificData.sessionToken;
      }

      if (proxyConfig.hasAnyProxyField) {
        updateData.providerSpecificData.connectionProxyEnabled = proxyConfig.connectionProxyEnabled;
        // Only overwrite when a real new URL was provided (null = keep existing).
        if (proxyConfig.connectionProxyUrl !== null) {
          updateData.providerSpecificData.connectionProxyUrl = proxyConfig.connectionProxyUrl;
        }
        updateData.providerSpecificData.connectionNoProxy = proxyConfig.connectionNoProxy;
      }

      if (proxyPoolResult.hasProxyPoolField) {
        if (proxyPoolResult.proxyPoolId === null) {
          delete updateData.providerSpecificData.proxyPoolId;
        } else {
          updateData.providerSpecificData.proxyPoolId = proxyPoolResult.proxyPoolId;
        }
      }

      if (hasCustomHeadersUpdate) {
        if (Object.keys(customHeadersUpdate).length > 0) {
          updateData.providerSpecificData.customHeaders = customHeadersUpdate;
        } else {
          delete updateData.providerSpecificData.customHeaders;
        }
      }
      if (hasUserAgentUpdate) {
        if (userAgentUpdate) {
          updateData.providerSpecificData.userAgent = userAgentUpdate;
        } else {
          delete updateData.providerSpecificData.userAgent;
        }
      }
    }

    const updated = await updateProviderConnection(id, updateData);

    // Hide sensitive fields
    const result = toProviderConnectionResponse(updated);

    return NextResponse.json({ connection: result });
  } catch (error) {
    console.log("Error updating connection:", error);
    return NextResponse.json({ error: "Failed to update connection" }, { status: 500 });
  }
}

// DELETE /api/providers/[id] - Delete connection
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;

    const deleted = await deleteProviderConnection(id);
    if (!deleted) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Connection deleted successfully" });
  } catch (error) {
    console.log("Error deleting connection:", error);
    return NextResponse.json({ error: "Failed to delete connection" }, { status: 500 });
  }
}
