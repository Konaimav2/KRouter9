import { NextResponse } from "next/server";
import { pingModelByKind, validateModelSpec } from "./ping";
import { getProviderByAlias } from "@/shared/constants/providers";
import REGISTRY from "open-sse/providers/registry/index.js";

const ALLOWED_KINDS = new Set(["llm", "embedding", "image", "stt"]);
const COMPATIBLE_PREFIX_RE = /^(?:openai-compatible-|anthropic-compatible-|custom-embedding-)/;

const KNOWN_PROVIDER_PREFIXES = new Set();
for (const entry of REGISTRY || []) {
  if (entry?.id) KNOWN_PROVIDER_PREFIXES.add(entry.id);
  if (entry?.alias) KNOWN_PROVIDER_PREFIXES.add(entry.alias);
  if (entry?.uiAlias) KNOWN_PROVIDER_PREFIXES.add(entry.uiAlias);
  for (const alias of entry?.aliases || []) KNOWN_PROVIDER_PREFIXES.add(alias);
}

function isBuiltinProviderPrefix(prefix) {
  return KNOWN_PROVIDER_PREFIXES.has(prefix) || !!getProviderByAlias(prefix);
}

// Validate against routable shapes where the catalog/config is available:
// provider-qualified ids need a built-in provider alias/id, a compatible-node
// prefix, or a configured provider-node prefix; bare ids need to be a known
// combo or model alias. DB helpers are loaded dynamically so lightweight test
// mocks that only provide getApiKeys keep working for built-in provider ids.
async function isRoutableModel(model) {
  const slash = model.indexOf("/");
  if (slash !== -1) {
    const prefix = model.slice(0, slash);
    if (isBuiltinProviderPrefix(prefix)) return true;
    if (COMPATIBLE_PREFIX_RE.test(prefix)) return true;
    try {
      const db = await import("@/lib/localDb");
      if (typeof db.getProviderNodes === "function") {
        const nodes = await db.getProviderNodes();
        if (Array.isArray(nodes) && nodes.some((node) => node?.prefix === prefix || node?.id === prefix)) {
          return true;
        }
        return false;
      }
    } catch {}
    return false;
  }

  try {
    const db = await import("@/lib/localDb");
    const hasComboLookup = typeof db.getComboByName === "function";
    const hasAliasLookup = typeof db.getModelAliases === "function";
    const [combo, aliases] = await Promise.all([
      hasComboLookup ? db.getComboByName(model) : Promise.resolve(null),
      hasAliasLookup ? db.getModelAliases() : Promise.resolve(null),
    ]);
    if (combo) return true;
    if (aliases && Object.prototype.hasOwnProperty.call(aliases, model)) return true;
  } catch {}
  // Bare names are only routable as a configured combo or model alias.
  return false;
}

// POST /api/models/test - Ping a single model via internal completions or embeddings
export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "JSON object required" }, { status: 400 });
    }
    const { model, kind } = body;
    if (!model) return NextResponse.json({ error: "Model required" }, { status: 400 });
    const validation = validateModelSpec(model);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const modelKind = kind === undefined || kind === null || kind === "" ? "llm" : kind;
    if (typeof modelKind !== "string" || !ALLOWED_KINDS.has(modelKind)) {
      return NextResponse.json({ error: "Invalid model kind" }, { status: 400 });
    }
    if (!(await isRoutableModel(model))) {
      return NextResponse.json({ error: "Unknown or unroutable model" }, { status: 400 });
    }
    const result = await pingModelByKind(model, modelKind);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
