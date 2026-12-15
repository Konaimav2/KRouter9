import { PROVIDER_MODELS, PROVIDER_ID_TO_ALIAS, getModelKind } from "@/shared/constants/models";
import {
  AI_PROVIDERS,
  ALIAS_TO_ID,
  getProviderAlias,
} from "@/shared/constants/providers";
import { getProviderConnections, getCombos, getCustomModels, getModelAliases } from "@/lib/localDb";
import { getDisabledModels } from "@/lib/disabledModelsDb";
import { resolveKiroModels } from "open-sse/services/kiroModels.js";
import { resolveKimchiModels } from "open-sse/services/kimchiModels.js";
import { resolveQoderModels, routableQoderModels } from "open-sse/services/qoderModels.js";
import { resolveCopilotModels } from "open-sse/services/copilotModels.js";
import { resolveClinepassModels, resolveClineModels } from "open-sse/services/clinepassModels.js";
import { resolveGrokCliModels } from "open-sse/services/grokCliModels.js";
import { resolveCursorModels } from "open-sse/services/cursorModels.js";
import { resolveCommandCodeModels } from "open-sse/services/commandcodeModels.js";
import { resolveZedModels } from "open-sse/shared/zedAuth.js";
import { updateProviderCredentials } from "@/sse/services/tokenRefresh";
import { resolveConnectionProxyConfig } from "@/lib/network/connectionProxy";
import { capabilitiesFromServiceKind, getCapabilitiesForModel, withDeclaredCapabilities, aggregateComboCapabilities } from "open-sse/providers/capabilities.js";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { resolveCodexCatalog } from "@/lib/codexModels.js";
import { getCustomModelDeclarations } from "open-sse/providers/declaredCaps.js";
import { authorizeModelCatalog, filterModelCatalog, modelCatalogJson } from "@/lib/modelCatalogAccess.js";

// Qoder shares one live resolver across intl (qoder) and CN (qoder-cn); the
// credentials carry the provider id so qoderModels picks the right region's
// catalog endpoint.
async function resolveQoderLiveModels(conn, provider) {
  const result = await resolveQoderModels({
    provider,
    accessToken: conn.accessToken,
    // PAT (pt-...) connections keep the token in apiKey; without it the live
    // catalog silently fails and /v1/models falls back to the static list.
    apiKey: conn.apiKey,
    refreshToken: conn.refreshToken,
    email: conn.email,
    displayName: conn.displayName,
    providerSpecificData: conn.providerSpecificData || {}
  });
  // Visible + hidden (enable:false) catalog keys — chat routes all of them.
  const models = routableQoderModels(result);
  if (!models.length) return null;
  return { models: models.map((m) => ({ id: m.id, name: m.name })) };
}

// Per-provider live model resolvers. Each receives a connection record and
// returns { models: [{ id, name? }, ...] } | null on failure.
// Adding a provider here makes /v1/models prefer the live catalog for it.
const LIVE_MODEL_RESOLVERS = {
  codex: async (conn) => {
    const models = await resolveCodexCatalog(conn);
    return models === null ? null : { models };
  },
  kiro: async (conn) => {
    const result = await resolveKiroModels({
      accessToken: conn.accessToken,
      refreshToken: conn.refreshToken,
      providerSpecificData: conn.providerSpecificData || {}
    }, { log: console });
    return result?.models?.length ? { models: result.models } : null;
  },
  qoder: async (conn) => {
    const result = await resolveQoderModels({
      accessToken: conn.accessToken,
      // PAT (pt-...) connections keep the token in apiKey; without it the live
      // catalog silently fails and /v1/models falls back to the static list.
      apiKey: conn.apiKey,
      refreshToken: conn.refreshToken,
      email: conn.email,
      displayName: conn.displayName,
      providerSpecificData: conn.providerSpecificData || {}
    });
    // Visible + hidden (enable:false) catalog keys — chat routes all of them.
    const models = routableQoderModels(result);
    if (!models.length) return null;
    return { models: models.map((m) => ({ id: m.id, name: m.name })) };
  },
  kimchi: async (conn) => {
    const result = await resolveKimchiModels({
      accessToken: conn.accessToken,
      apiKey: conn.apiKey,
      providerSpecificData: conn.providerSpecificData || {}
    }, { log: console });
    return result?.models?.length ? { models: result.models } : null;
  },
  github: async (conn) => {
    const result = await resolveCopilotModels({
      accessToken: conn.accessToken,
      refreshToken: conn.refreshToken,
      providerSpecificData: conn.providerSpecificData || {}
    }, {
      log: console,
      onCredentialsRefreshed: async (refreshed) => {
        await updateProviderCredentials(conn.id, {
          copilotToken: refreshed.copilotToken,
          copilotTokenExpiresAt: refreshed.copilotTokenExpiresAt,
          existingProviderSpecificData: conn.providerSpecificData || {},
        });
      },
    });
    return result?.models?.length ? { models: result.models } : null;
  },
  clinepass: async (conn) => {
    const result = await resolveClinepassModels({
      accessToken: conn.accessToken,
      apiKey: conn.apiKey,
    });
    return result?.models?.length ? { models: result.models } : null;
  },
  cline: async (conn) => {
    const result = await resolveClineModels({
      accessToken: conn.accessToken,
      apiKey: conn.apiKey,
    });
    return result?.models?.length ? { models: result.models } : null;
  },
  "grok-cli": async (conn) => {
    const proxy = await resolveConnectionProxyConfig(conn.providerSpecificData || {});
    const result = await resolveGrokCliModels({
      ...conn,
      connectionId: conn.id,
    }, {
      log: console,
      proxyOptions: {
        connectionProxyEnabled: proxy.connectionProxyEnabled === true,
        connectionProxyUrl: proxy.connectionProxyUrl || "",
        connectionNoProxy: proxy.connectionNoProxy || "",
        vercelRelayUrl: proxy.vercelRelayUrl || "",
        strictProxy: proxy.strictProxy === true,
      },
      onCredentialsRefreshed: async (refreshed) => {
        await updateProviderCredentials(conn.id, {
          ...refreshed,
          existingProviderSpecificData: conn.providerSpecificData || {},
        });
      },
    });
    return result?.models?.length ? { models: result.models } : null;
  },
  cursor: async (conn) => {
    const result = await resolveCursorModels({
      accessToken: conn.accessToken,
      providerSpecificData: conn.providerSpecificData || {},
    }, { log: console });
    return result?.models?.length ? { models: result.models } : null;
  },
  // CommandCode's catalog is public and account-independent, so no per-connection
  // credentials are needed — the connection only has to exist and be active.
  commandcode: async () => {
    const result = await resolveCommandCodeModels();
    if (!result?.models?.length) return null;
    return { models: result.models.map(({ id, name }) => ({ id, name })) };
  },
  zed: async (conn) => {
    const result = await resolveZedModels({
      accessToken: conn.accessToken,
      providerSpecificData: conn.providerSpecificData || {},
    });
    if (!result?.models?.length) return null;
    return {
      models: result.models
        .filter((m) => !m.isDisabled)
        .map((m) => ({
          id: m.id,
          name: m.name,
          capabilities: m.supportsTools ? { tools: true } : undefined,
        })),
    };
  },
};

// LLM kind sentinel — combos/models with no explicit kind default to LLM
const LLM_KIND = "llm";

// Map per-model `type` field (in PROVIDER_MODELS) to service kind.
// Models without `type` are treated as LLM.
const MODEL_TYPE_TO_KIND = {
  image: "image",
  tts: "tts",
  embedding: "embedding",
  stt: "stt",
  imageToText: "imageToText",
  video: "video",
};

function modelKind(model) {
  const k = model?.kind || model?.type;
  if (!k) return LLM_KIND;
  return MODEL_TYPE_TO_KIND[k] || LLM_KIND;
}

// For dynamic/unknown model IDs (compatible providers, alias map, custom models)
// fall back to provider-level kind matching when per-model type is unavailable.
function inferKindFromUnknownModelId(modelId) {
  const lower = String(modelId).toLowerCase();
  if (/embed/.test(lower)) return "embedding";
  if (/tts|speech|audio|voice/.test(lower)) return "tts";
  if (/image|imagen|dall-?e|flux|sdxl|sd-|stable-diffusion/.test(lower)) return "image";
  return LLM_KIND;
}

// Provider matches kindFilter when its serviceKinds intersect the requested kinds.
// LLM is the default kind for providers missing serviceKinds.
function providerMatchesKinds(providerId, kindFilter) {
  const provider = AI_PROVIDERS[providerId];
  const kinds = Array.isArray(provider?.serviceKinds) && provider.serviceKinds.length > 0
    ? provider.serviceKinds
    : [LLM_KIND];
  return kindFilter.some((k) => kinds.includes(k));
}

// Combo matches kindFilter when its `kind` field is in the list.
// Combos with no kind are treated as LLM.
function comboMatchesKinds(combo, kindFilter) {
  const kind = combo?.kind || LLM_KIND;
  return kindFilter.includes(kind);
}

// Combo seats use UI aliases; capability tables are keyed by provider id.
const ALIAS_TO_PROVIDER_ID = {
  ...Object.fromEntries(
    Object.entries(PROVIDER_ID_TO_ALIAS).map(([id, alias]) => [alias, id])
  ),
  ...ALIAS_TO_ID,
};

function comboSeatCapabilities(seat, modelCapsBySeat) {
  const slash = seat.indexOf("/");
  if (slash <= 0) return null;
  if (modelCapsBySeat?.has(seat)) return modelCapsBySeat.get(seat);
  const alias = seat.slice(0, slash);
  return getCapabilitiesForModel(ALIAS_TO_PROVIDER_ID[alias] || alias, seat.slice(slash + 1));
}

// Nested combo names are valid seats — expand them cycle-guarded so the published
// window is the true MINIMUM across the whole chain (upstream #89ffac5a).
function comboSeatLimits(combo, combosByName, modelCapsBySeat, visiting = new Set()) {
  const name = typeof combo?.name === "string" ? combo.name : null;
  if (name) {
    if (visiting.has(name)) return { contextWindow: undefined, maxOutput: undefined };
    visiting.add(name);
  }

  let contextWindow = Infinity;
  let maxOutput = Infinity;
  try {
    for (const seat of Array.isArray(combo?.models) ? combo.models : []) {
      if (typeof seat !== "string") continue;
      const slash = seat.indexOf("/");
      if (slash <= 0) {
        const nested = combosByName.get(seat);
        if (nested) {
          const nestedLimits = comboSeatLimits(nested, combosByName, modelCapsBySeat, visiting);
          if (Number.isFinite(nestedLimits.contextWindow)) contextWindow = Math.min(contextWindow, nestedLimits.contextWindow);
          if (Number.isFinite(nestedLimits.maxOutput)) maxOutput = Math.min(maxOutput, nestedLimits.maxOutput);
          continue;
        }
      }
      const caps = comboSeatCapabilities(seat, modelCapsBySeat) || getCapabilitiesForModel(null, seat);
      if (Number.isFinite(caps?.contextWindow)) contextWindow = Math.min(contextWindow, caps.contextWindow);
      if (Number.isFinite(caps?.maxOutput)) maxOutput = Math.min(maxOutput, caps.maxOutput);
    }
  } finally {
    if (name) visiting.delete(name);
  }

  return {
    contextWindow: Number.isFinite(contextWindow) ? contextWindow : undefined,
    maxOutput: Number.isFinite(maxOutput) ? maxOutput : undefined,
  };
}

/**
 * Build OpenAI-format models list filtered by service kinds.
 * @param {string[]} kindFilter - List of service kinds to include (e.g. ["llm"], ["webSearch","webFetch"]).
 */
export async function buildModelsList(kindFilter) {
  let connections = [];
  try {
    connections = await getProviderConnections();
    connections = connections.filter(c => c.isActive !== false);
  } catch (e) {
    console.log("Could not fetch providers, returning all models");
  }

  let combos = [];
  try {
    combos = await getCombos();
  } catch (e) {
    console.log("Could not fetch combos");
  }

  let customModels = [];
  try {
    customModels = await getCustomModels();
  } catch (e) {
    console.log("Could not fetch custom models");
  }

  let modelAliases = {};
  try {
    modelAliases = await getModelAliases();
  } catch (e) {
    console.log("Could not fetch model aliases");
  }

  let disabledByAlias = {};
  try {
    disabledByAlias = await getDisabledModels();
  } catch (e) {
    console.log("Could not fetch disabled models");
  }
  const isDisabled = (alias, modelId) => Array.isArray(disabledByAlias[alias]) && disabledByAlias[alias].includes(modelId);

  const activeConnectionByProvider = new Map();
  for (const conn of connections) {
    const providerKey = conn.provider === "codex"
      ? `codex:${conn.providerSpecificData?.prefix || getProviderAlias("codex") || "cx"}`
      : conn.provider;
    if (!activeConnectionByProvider.has(providerKey)) activeConnectionByProvider.set(providerKey, []);
    // Other providers retain their previous first-connection behavior.
    if (conn.provider === "codex" || activeConnectionByProvider.get(providerKey).length === 0) {
      activeConnectionByProvider.get(providerKey).push(conn);
    }
  }

  const models = [];
  const modelCapsBySeat = new Map();
  for (const customModel of customModels) {
    // A routed id can have separate typed KV rows. Only declarations for this
    // catalog kind may contribute seat limits (vision chat also belongs to LLM).
    const kind = getModelKind(customModel) || LLM_KIND;
    if (!kindFilter.includes(kind) && !(kind === "imageToText" && kindFilter.includes(LLM_KIND))) continue;
    const declared = getCustomModelDeclarations(customModel);
    if (!customModel?.providerAlias || !customModel?.id || !declared) continue;
    const alias = customModel.providerAlias;
    const id = String(customModel.id).trim();
    const providerId = ALIAS_TO_PROVIDER_ID[alias] || alias;
    const caps = withDeclaredCapabilities(getCapabilitiesForModel(providerId, id), declared);
    for (const prefix of new Set([alias, providerId, getProviderAlias(providerId)])) {
      modelCapsBySeat.set(`${prefix}/${id}`, caps);
    }
  }
  const combosByName = new Map(
    combos.filter((c) => typeof c?.name === "string").map((c) => [c.name, c])
  );
  // F04: bare combo names shadow any curated (custom/alias) id with the same
  // tail. `grip/<combo>` resolves via the combo path (handleChat
  // getComboModels-first + tail strip in src/sse/services/model.js), never the
  // grip connection — the bare combo entry above already advertises it, so the
  // prefixed form must not be emitted as a provider model.
  const comboNames = new Set(combosByName.keys());

  // Combos first (filtered by kind). Web combos expose `kind` so AI knows search vs fetch.
  // Combos use their bare names only. Clients that slug-qualify model ids
  // ("<slug>/<model>") still resolve: chat-side model resolution strips the
  // prefix when the trailing segment matches a combo name.
  for (const combo of combos) {
    if (!comboMatchesKinds(combo, kindFilter)) continue;
    const entry = {
      id: combo.name,
      object: "model",
      owned_by: "combo",
    };
    if (combo.kind === "webSearch" || combo.kind === "webFetch") {
      entry.kind = combo.kind;
    } else {
      // W29: advertise member limits so agentic clients don't clamp the combo to a
      // default 200k. The only window a combo can promise is its smallest member
      // (nested combos expanded cycle-guarded) — max() would strand fallback on a
      // small member. Ported from upstream #89ffac5a.
      const { contextWindow, maxOutput } = comboSeatLimits(combo, combosByName, modelCapsBySeat);
      if (Number.isFinite(contextWindow)) entry.context_length = contextWindow;
      if (Number.isFinite(maxOutput)) entry.max_completion_tokens = maxOutput;
    }
    models.push(entry);
  }

  if (connections.length === 0) {
    // DB unavailable -> return static models, filtered by per-model kind
    const staticEntriesById = new Map();
    const aliasToProviderId = Object.fromEntries(
      Object.entries(PROVIDER_ID_TO_ALIAS).map(([id, alias]) => [alias, id])
    );
    for (const [alias, providerModels] of Object.entries(PROVIDER_MODELS)) {
      const providerId = aliasToProviderId[alias] || alias;
      if (providerId === "codex") continue;
      if (!providerMatchesKinds(providerId, kindFilter)) continue;
      for (const model of providerModels) {
        if (!kindFilter.includes(modelKind(model))) continue;
        if (isDisabled(alias, model.id)) continue;
        const entry = {
          id: `${alias}/${model.id}`,
          object: "model",
          owned_by: alias,
        };
        staticEntriesById.set(entry.id, entry);
        models.push(entry);
      }
    }

    for (const customModel of customModels) {
      if (!customModel?.id || (customModel.type && customModel.type !== "llm")) continue;
      // Custom models without active connection are LLM-only by current schema
      if (!kindFilter.includes(LLM_KIND)) continue;
      const providerAlias = customModel.providerAlias;
      if (!providerAlias || providerAlias === "cx" || providerAlias === "codex") continue;

      const modelId = String(customModel.id).trim();
      if (!modelId) continue;
      if (isDisabled(providerAlias, modelId)) continue;

      const entry = {
        id: `${providerAlias}/${modelId}`,
        object: "model",
        owned_by: providerAlias,
      };
      const declared = getCustomModelDeclarations(customModel);
      if (Number.isFinite(declared?.contextWindow) || Number.isFinite(declared?.maxOutput)) {
        const caps = modelCapsBySeat.get(entry.id);
        entry.capabilities = caps;
        if (Number.isFinite(declared.contextWindow)) entry.context_length = caps.contextWindow;
        if (Number.isFinite(declared.maxOutput)) entry.max_completion_tokens = caps.maxOutput;
      }
      const staticEntry = staticEntriesById.get(entry.id);
      // Numeric opt-in augments a matching static row instead of losing to
      // first-wins dedupe. Undeclared rows retain their historical wire shape.
      if (staticEntry && entry.capabilities) Object.assign(staticEntry, entry);
      else models.push(entry);
    }
  } else {
    for (const group of activeConnectionByProvider.values()) {
      const conn = group[0];
      const providerId = conn.provider;
      if (!providerMatchesKinds(providerId, kindFilter)) continue;

      const staticAlias = PROVIDER_ID_TO_ALIAS[providerId] || providerId;
      const outputAlias = (
        conn?.providerSpecificData?.prefix
        || getProviderAlias(providerId)
        || staticAlias
      ).trim();
      const providerModels = PROVIDER_MODELS[staticAlias] || [];
      const enabledModels = conn?.providerSpecificData?.enabledModels;
      const hasExplicitEnabledModels =
        Array.isArray(enabledModels) && enabledModels.length > 0;

      // Build kind lookup for static models so we can filter even when only IDs are exposed
      const staticModelKindById = new Map(
        providerModels.map((m) => [m.id, modelKind(m)])
      );
      let liveModelKindById = new Map();
      let liveCapabilitiesById = new Map();
      let liveMaxContextById = new Map();
      let codexLive = false;

      let rawModelIds = hasExplicitEnabledModels
        ? Array.from(
            new Set(
              enabledModels.filter(
                (modelId) => typeof modelId === "string" && modelId.trim() !== "",
              ),
            ),
          )
        : providerModels.map((model) => model.id);

      // M slim-down: no blanket upstream catalog fetch. A compatible provider with
      // no static models and no explicit enabledModels contributes nothing here —
      // the dashboard's per-connection model picker is the source of truth, and
      // bulk-importing foreign catalogs is what bloated the list. Config-driven
      // live resolvers below (kiro/qoder/...) still apply.

      // Config-driven live catalog override (e.g. Kiro returns dynamic
      // -thinking/-agentic variants per account). On failure, fall back to
      // whatever rawModelIds already holds.
      const liveResolver = LIVE_MODEL_RESOLVERS[providerId];
      if (liveResolver && (!hasExplicitEnabledModels || providerId === "codex")) {
        try {
          let live;
          if (providerId === "codex") {
            const routingAccounts = connections.filter((account) => account.provider === "codex");
            const catalogs = await Promise.all(routingAccounts.map((account) => liveResolver(account)));
            const byId = new Map();
            for (const [index, catalog] of catalogs.entries()) {
              const allowed = routingAccounts[index].providerSpecificData?.enabledModels;
              for (const model of catalog?.models || []) {
                if (Array.isArray(allowed) && allowed.length && !allowed.includes(model.id)) continue;
                const previous = byId.get(model.id);
                if (previous) {
                  // A shared ID must not advertise a window larger than another active account permits.
                  const currentWindow = model.capabilities?.contextWindow;
                  const priorWindow = previous.capabilities?.contextWindow;
                  if (Number.isFinite(currentWindow) && Number.isFinite(priorWindow)) {
                    previous.capabilities = { ...previous.capabilities, contextWindow: Math.min(currentWindow, priorWindow) };
                  }
                  if (Number.isFinite(model.maxContextWindow) && Number.isFinite(previous.maxContextWindow)) {
                    previous.maxContextWindow = Math.min(model.maxContextWindow, previous.maxContextWindow);
                  } else delete previous.maxContextWindow;
                } else byId.set(model.id, { ...model });
              }
            }
            // Routing can select any account: advertise the intersection, not the union.
            live = { models: [...byId.values()].filter((model) => catalogs.every((catalog, index) => {
              const allowed = routingAccounts[index].providerSpecificData?.enabledModels;
              return catalog?.models?.some((candidate) => candidate.id === model.id)
                && (!Array.isArray(allowed) || !allowed.length || allowed.includes(model.id));
            })) };
          } else {
            live = await liveResolver(conn);
          }
          if (live && (live.models?.length || (providerId === "codex" && Array.isArray(live.models)))) {
            codexLive = providerId === "codex";
            rawModelIds = live.models.map((m) => m.id)
              .filter((id) => providerId === "codex" || !hasExplicitEnabledModels || enabledModels.includes(id));
            liveModelKindById = new Map(
              live.models
                .filter((m) => m?.id)
                .map((m) => [m.id, modelKind(m)])
            );
            liveCapabilitiesById = new Map(
              live.models
                .filter((m) => m?.id && m.capabilities)
                .map((m) => [m.id, m.capabilities])
            );
            liveMaxContextById = new Map(
              live.models.filter((m) => m?.id && m.maxContextWindow)
                .map((m) => [m.id, m.maxContextWindow])
            );
          }
        } catch (err) {
          console.log(`Live model fetch failed for ${providerId}: ${err?.message || err}`);
        }
      }

      const modelIds = rawModelIds
        .map((modelId) => {
          if (modelId.startsWith(`${outputAlias}/`)) {
            return modelId.slice(outputAlias.length + 1);
          }
          if (modelId.startsWith(`${staticAlias}/`)) {
            return modelId.slice(staticAlias.length + 1);
          }
          if (modelId.startsWith(`${providerId}/`)) {
            return modelId.slice(providerId.length + 1);
          }
          return modelId;
        })
        .filter((modelId) => typeof modelId === "string" && modelId.trim() !== "");

      const customModelKindById = new Map();
      const customModelCapsById = new Map();
      const customModelIds = customModels
        .filter((m) => {
          if (!m?.id) return false;
          const kind = getModelKind(m) || LLM_KIND;
          // imageToText custom models are vision-capable chat models: expose them
          // both in the default LLM list and in /v1/models/image-to-text.
          if (!kindFilter.includes(kind) && !(kind === "imageToText" && kindFilter.includes(LLM_KIND))) return false;
          const alias = m.providerAlias;
          return alias === staticAlias || alias === outputAlias || alias === providerId;
        })
        .map((m) => {
          const modelId = String(m.id).trim();
          if (modelId) {
            customModelKindById.set(modelId, getModelKind(m) || LLM_KIND);
            const declared = getCustomModelDeclarations(m);
            if (declared) customModelCapsById.set(modelId, declared);
          }
          return modelId;
        })
        .filter((modelId) => modelId !== "");

      const aliasModelIds = Object.values(modelAliases || {})
        .filter((fullModel) => {
          if (typeof fullModel !== "string" || !fullModel.includes("/")) return false;
          return (
            fullModel.startsWith(`${outputAlias}/`) ||
            fullModel.startsWith(`${staticAlias}/`) ||
            fullModel.startsWith(`${providerId}/`)
          );
        })
        .map((fullModel) => {
          if (fullModel.startsWith(`${outputAlias}/`)) {
            return fullModel.slice(outputAlias.length + 1);
          }
          if (fullModel.startsWith(`${staticAlias}/`)) {
            return fullModel.slice(staticAlias.length + 1);
          }
          if (fullModel.startsWith(`${providerId}/`)) {
            return fullModel.slice(providerId.length + 1);
          }
          return fullModel;
        })
        .filter((modelId) => typeof modelId === "string" && modelId.trim() !== "");

      // A successful Codex catalog is authoritative: stale custom IDs and aliases must not
      // reintroduce models that the account cannot use (or has hidden).
      const mergedModelIds = codexLive ? modelIds : Array.from(new Set([...modelIds, ...customModelIds, ...aliasModelIds]));

      for (const modelId of mergedModelIds) {
        // F04: drop curated ids whose bare tail matches a combo name — they
        // resolve via the combo path (handleChat getComboModels-first), never
        // the provider connection. The bare combo entry advertises the combo.
        if (comboNames.has(String(modelId).trim())) continue;
        // Resolve kind: prefer custom/live metadata, then static, then ID heuristics.
        const customKind = customModelKindById.get(modelId);
        const liveKind = liveModelKindById.get(modelId);
        const kind = customKind || liveKind || staticModelKindById.get(modelId) || inferKindFromUnknownModelId(modelId);
        // imageToText custom models stay in the LLM list (vision-capable chat models)
        const allowAsLlm = kind === "imageToText" && kindFilter.includes(LLM_KIND);
        if (!kindFilter.includes(kind) && !allowAsLlm) continue;
        if (isDisabled(outputAlias, modelId) || isDisabled(staticAlias, modelId)) continue;

        const model = {
          id: `${outputAlias}/${modelId}`,
          object: "model",
          owned_by: outputAlias,
        };
        // Live-catalog resolvers (kiro/qoder/github/clinepass) mostly only return
        // { id, name } — no per-model capability data. Fall back to the same
        // pattern-matched capabilities the dashboard uses (useModelCaps.js) so
        // dynamically-discovered LLM models still surface vision/reasoning/search/tools.
        const liveCaps = liveCapabilitiesById.get(modelId);
        const baseCaps = liveCaps
          || capabilitiesFromServiceKind(customKind || liveKind)
          || (kind === LLM_KIND ? getCapabilitiesForModel(providerId, modelId) : null);
        const declared = customModelCapsById.get(modelId);
        const resolvedBase = declared && liveCaps && (kind === LLM_KIND || allowAsLlm)
          ? { ...getCapabilitiesForModel(providerId, modelId), ...liveCaps }
          : baseCaps;
        const caps = withDeclaredCapabilities(resolvedBase, declared);
        // Partial live metadata can leave numeric gaps; explicit valid live
        // limits stay authoritative over an operator's custom declaration.
        if (declared && liveCaps) {
          for (const key of ["contextWindow", "maxOutput"]) {
            if (Number.isFinite(liveCaps[key]) && liveCaps[key] > 0) caps[key] = liveCaps[key];
          }
        }
        if (caps) model.capabilities = caps;
        // Token limits under the snake_case names the OpenAI/OpenRouter
        // convention uses. `capabilities.contextWindow` is camelCase and nested,
        // so clients matching context_length find nothing, fall back to guessing
        // the window from the model name, and guess high — a 372k model read as
        // 1.05M never reaches its compaction threshold and hard-fails upstream.
        // Emitted at top level because not every client recurses into nested
        // objects; the camelCase `capabilities` block stays for compatibility.
        if (kind === LLM_KIND || allowAsLlm) {
          let contextWindow = caps?.contextWindow;
          let maxOutput = caps?.maxOutput;
          // Live-catalog and service-kind capabilities are usually partial
          // (often just { tools: true }), so fill the gaps from the static
          // table rather than emitting null and leaving clients to guess.
          if (!Number.isFinite(contextWindow) || !Number.isFinite(maxOutput)) {
            const fallback = getCapabilitiesForModel(providerId, modelId);
            if (!Number.isFinite(contextWindow)) contextWindow = fallback.contextWindow;
            if (!Number.isFinite(maxOutput)) maxOutput = fallback.maxOutput;
          }
          if (Number.isFinite(contextWindow)) model.context_length = contextWindow;
          if (Number.isFinite(maxOutput)) model.max_completion_tokens = maxOutput;
          const maxContextWindow = liveMaxContextById.get(modelId);
          if (Number.isFinite(maxContextWindow)) model.max_context_window = maxContextWindow;
          for (const alias of new Set([outputAlias, staticAlias, providerId])) {
            modelCapsBySeat.set(`${alias}/${modelId}`, { ...caps, contextWindow, maxOutput });
          }
          // Selectable reasoning levels (the set the dashboard picker shows) so clients can
          // build their effort selector from the gateway instead of a per-model table.
          // Omitted when the model has no reasoning.
          const thinkingLevels = getThinkingLevels(providerId, modelId);
          if (Array.isArray(thinkingLevels) && thinkingLevels.length > 0) model.thinking_levels = thinkingLevels;
        }
        models.push(model);
      }

      // Web search/fetch — provider IS the model, expose as {alias}/search and/or {alias}/fetch with explicit kind
      const providerInfo = AI_PROVIDERS[providerId];
      if (kindFilter.includes("webSearch") && providerInfo?.searchConfig) {
        models.push({
          id: `${outputAlias}/search`,
          object: "model",
          kind: "webSearch",
          owned_by: outputAlias,
        });
      }
      if (kindFilter.includes("webFetch") && providerInfo?.fetchConfig) {
        models.push({
          id: `${outputAlias}/fetch`,
          object: "model",
          kind: "webFetch",
          owned_by: outputAlias,
        });
      }
    }
  }

  // Resolvers above may refine custom seats with account-specific live limits.
  // Re-evaluate combo minima from those same effective metadata declarations.
  for (const entry of models) {
    if (entry.owned_by !== "combo" || entry.kind) continue;
    const { contextWindow, maxOutput } = comboSeatLimits(combosByName.get(entry.id), combosByName, modelCapsBySeat);
    if (Number.isFinite(contextWindow)) entry.context_length = contextWindow;
    if (Number.isFinite(maxOutput)) entry.max_completion_tokens = maxOutput;
  }

  const dedupedModels = [];
  const seenModelIds = new Set();
  for (const model of models) {
    if (!model?.id || seenModelIds.has(model.id)) continue;
    seenModelIds.add(model.id);
    dedupedModels.push(model);
  }

  return dedupedModels;
}

/**
 * Handle CORS preflight
 */
export async function OPTIONS() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    },
  });
}

/**
 * GET /v1/models - OpenAI compatible models list (LLM/chat models only by default).
 * For other capabilities use /v1/models/{kind} (image, tts, stt, embedding, image-to-text, web).
 */
export async function GET(request) {
  const access = await authorizeModelCatalog(request);
  if (access.response) return access.response;
  try {
    const data = await buildModelsList([LLM_KIND]);
    return modelCatalogJson({ object: "list", data: filterModelCatalog(data, access) }, access);
  } catch {
    return modelCatalogJson({ error: { message: "Failed to fetch models", type: "server_error" } }, access, { status: 500 });
  }
}
