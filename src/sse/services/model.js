// Re-export from open-sse with localDb integration
import { getModelAliases, getComboByName, getProviderNodes, getProviderConnections } from "@/lib/localDb";
import { parseModel as parseModelCore, resolveModelAliasFromMap, getModelInfoCore, isCatalogedModel } from "open-sse/services/model.js";
import REGISTRY from "open-sse/providers/registry/index.js";

// Local provider alias overrides (HMR-friendly, applied on top of open-sse map)
const LOCAL_PROVIDER_ALIASES = {
  xmtp: "xiaomi-tokenplan",
  "xiaomi-tokenplan": "xiaomi-tokenplan",
};

const RESERVED_PROVIDER_PREFIXES = new Set(Object.keys(LOCAL_PROVIDER_ALIASES));
for (const entry of REGISTRY) {
  RESERVED_PROVIDER_PREFIXES.add(entry.id);
  if (entry.alias) RESERVED_PROVIDER_PREFIXES.add(entry.alias);
  for (const alias of entry.aliases || []) RESERVED_PROVIDER_PREFIXES.add(alias);
}

export function parseModel(modelStr) {
  const parsed = parseModelCore(modelStr);
  if (parsed?.providerAlias && LOCAL_PROVIDER_ALIASES[parsed.providerAlias]) {
    return { ...parsed, provider: LOCAL_PROVIDER_ALIASES[parsed.providerAlias] };
  }
  return parsed;
}

/**
 * Resolve model alias from localDb
 */
export async function resolveModelAlias(alias) {
  const aliases = await getModelAliases();
  return resolveModelAliasFromMap(alias, aliases);
}

/**
 * Get full model info (parse or resolve)
 */
export async function getModelInfo(modelStr) {
  const parsed = parseModel(modelStr);

  // Some clients (hermes, some OpenAI SDKs) qualify every model id as <slug>/<model>.
  // If the trailing segment matches a combo name, resolve as that combo — but
  // ONLY when the head segment is not a known provider. A known head
  // (registry id/alias in RESERVED_PROVIDER_PREFIXES, or an `openai-compatible` /
  // `anthropic-compatible` node prefix) means the request is an explicit provider
  // route like `cx/gpt-5.6-terra` and must not be swallowed by the combo path.
  // Model aliases are deliberately NOT heads here: an alias is not a provider, and
  // letting it suppress the combo path would misroute `<alias>/<combo-tail>` to a
  // literal `{provider:<alias>}` downstream. Unknown head + tail combo hit keeps the
  // slug-qualify behavior ("zzz/<combo>" resolves as the combo).
  if (modelStr.includes("/") && !parsed.isAlias) {
    const tail = modelStr.split("/").pop();
    const prefixedCombo = await getComboByName(tail);
    if (prefixedCombo && !RESERVED_PROVIDER_PREFIXES.has(parsed.providerAlias)) {
      const providerNodes = await getProviderNodes({ type: "openai-compatible" });
      const anthropicNodes = await getProviderNodes({ type: "anthropic-compatible" });
      const isNodePrefix =
        providerNodes.some((node) => node.prefix === parsed.providerAlias) ||
        anthropicNodes.some((node) => node.prefix === parsed.providerAlias);
      if (!isNodePrefix) {
        return { provider: null, model: tail };
      }
    }
  }

  if (!parsed.isAlias) {
    // Provider-node prefixes are user-defined. They must not override built-in
    // provider ids/aliases such as `cf`, `cloudflare-ai`, `openai`, or `hf`.
    if (!RESERVED_PROVIDER_PREFIXES.has(parsed.providerAlias)) {
      const openaiNodes = await getProviderNodes({ type: "openai-compatible" });
      const matchedOpenAI = openaiNodes.find((node) => node.prefix === parsed.providerAlias);
      if (matchedOpenAI) {
        return { provider: matchedOpenAI.id, model: parsed.model };
      }

      const anthropicNodes = await getProviderNodes({ type: "anthropic-compatible" });
      const matchedAnthropic = anthropicNodes.find((node) => node.prefix === parsed.providerAlias);
      if (matchedAnthropic) {
        return { provider: matchedAnthropic.id, model: parsed.model };
      }

      const embeddingNodes = await getProviderNodes({ type: "custom-embedding" });
      const matchedEmbedding = embeddingNodes.find((node) => node.prefix === parsed.providerAlias);
      if (matchedEmbedding) {
        return { provider: matchedEmbedding.id, model: parsed.model };
      }

      // Neither a built-in provider nor a configured node prefix: the head is
      // not a provider at all. Report it instead of forwarding to a guessed one.
      return { provider: null, model: parsed.model, unknownProvider: true };
    }
    return {
      provider: parsed.provider,
      model: parsed.model
    };
  }

  // Check if this is a combo name before resolving as alias
  // This prevents combo names from being incorrectly routed to providers
  const combo = await getComboByName(parsed.model);
  if (combo) {
    // Return null provider to signal this should be handled as combo
    // The caller (handleChat) will detect this and handle it as combo
    return { provider: null, model: parsed.model };
  }

  const info = await fallbackToClaudeOAuth(await getModelInfoCore(modelStr, getModelAliases, { reportInference: true }));
  // Inference is a guess from the name prefix. Honour it only when that provider
  // actually lists the model; otherwise a typo silently becomes a request to a
  // different vendor (observed: bare `deepseek-v4.1-flash` -> openrouter, which
  // answered with its own insufficient-credit error instead of a 404).
  if (info.inferred && !isCatalogedModel(info.provider, info.model)) {
    return { provider: null, model: info.model, unknownModel: true };
  }
  return info;
}

// A bare `claude-*` id infers provider "anthropic" (API key). When no anthropic
// connection is active but a Claude OAuth connection is, use "claude" instead of
// failing with "No active credentials for provider: anthropic". The catalog check
// above still applies afterwards, so the id must be listed by the provider we land on.
async function fallbackToClaudeOAuth(info) {
  if (info?.provider !== "anthropic") return info;
  const hasActive = async (provider) =>
    (await getProviderConnections({ provider, isActive: true })).length > 0;
  if (await hasActive("anthropic")) return info;
  if (!(await hasActive("claude"))) return info;
  return { ...info, provider: "claude" };
}

/**
 * Check if model is a combo and get models list
 * @returns {Promise<string[]|null>} Array of models or null if not a combo
 */
export async function getComboModels(modelStr) {
  // Exact combo name (no slash). For a qualified string the head decides:
  // a real provider/node prefix is an explicit route (`logits/deepseek/…`);
  // any other head is a client slug that may still name a combo by its tail
  // (`zzz/my-combo`), which older clients rely on.
  if (modelStr.includes("/")) {
    const head = modelStr.slice(0, modelStr.indexOf("/"));
    if (await isKnownProviderHead(head)) return null;
    const tail = modelStr.split("/").pop();
    const combo = await getComboByName(tail);
    if (combo && combo.models && combo.models.length > 0) {
      return combo.models;
    }
    return null;
  }

  const combo = await getComboByName(modelStr);
  if (combo && combo.models && combo.models.length > 0) {
    return combo.models;
  }
  return null;
}

/**
 * Is `alias` a configured provider prefix (built-in registry id/alias or a
 * custom provider node prefix)? A qualified string whose head is a provider is
 * an explicit route and must never be re-interpreted as a combo name.
 */
export async function isKnownProviderHead(alias) {
  if (!alias) return false;
  if (RESERVED_PROVIDER_PREFIXES.has(alias)) return true;
  const [openaiNodes, anthropicNodes, embeddingNodes] = await Promise.all([
    getProviderNodes({ type: "openai-compatible" }),
    getProviderNodes({ type: "anthropic-compatible" }),
    getProviderNodes({ type: "custom-embedding" }),
  ]);
  return [...openaiNodes, ...anthropicNodes, ...embeddingNodes].some((node) => node.prefix === alias);
}
