import { NextResponse } from "next/server";
import { getModelAliases, setModelAlias, getCustomModels } from "@/models";
import { getDisabledModels } from "@/lib/disabledModelsDb";
import { AI_MODELS } from "@/shared/constants/config";
import { getProviderAlias, ALIAS_TO_ID } from "@/shared/constants/providers";
import { getCapabilitiesForModel, withDeclaredCapabilities } from "open-sse/providers/capabilities.js";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { getCustomModelDeclarations } from "open-sse/providers/declaredCaps.js";

// GET /api/models - Get models with aliases
export async function GET() {
  try {
    const modelAliases = await getModelAliases();
    const disabled = await getDisabledModels();
    const customModels = (await getCustomModels()).filter((m) => m?.id && (m.kind || m.type || "llm") === "llm");
    const declarationsByRoute = new Map();
    for (const model of customModels) {
      const declared = getCustomModelDeclarations(model);
      if (!model.providerAlias || !declared) continue;
      const alias = getProviderAlias(model.providerAlias) || model.providerAlias;
      declarationsByRoute.set(`${alias}/${model.id}`, declared);
    }

    const models = AI_MODELS
      .filter((m) => {
        const alias = getProviderAlias(m.provider) || m.provider;
        const list = disabled[alias] || disabled[m.provider] || [];
        return !list.includes(m.model);
      })
      .map((m) => {
        const fullModel = `${m.provider}/${m.model}`;
        const providerAlias = getProviderAlias(m.provider) || m.provider;
        const routedModel = `${providerAlias}/${m.model}`;
        const c = withDeclaredCapabilities(getCapabilitiesForModel(m.provider, m.model), declarationsByRoute.get(routedModel));
        const thinkingLevels = getThinkingLevels(m.provider, m.model);
        return {
          ...m,
          fullModel,
          routedModel,
          alias: modelAliases[fullModel] || m.model,
          // Same per-model set /v1/models already publishes, so CLI-tool cards can
          // seed thinking levels instead of guessing them (Pi, opencode).
          ...(Array.isArray(thinkingLevels) && thinkingLevels.length > 0 ? { thinking_levels: thinkingLevels } : {}),
          caps: {
            vision: c.vision,
            search: c.search,
            reasoning: c.reasoning,
            contextWindow: c.contextWindow,
            maxOutput: c.maxOutput,
          },
        };
      });

    // Custom models ride along; their stored caps override the name heuristic.
    // seenFull carries routedModel too, so a custom row whose alias/id already routes
    // to a listed model is a pure shadow and is dropped: the client's byFull map is
    // last-write-wins, and a pre-registry row stores thin caps (no contextWindow) that
    // would then beat the real registry entry.
    const seenFull = new Set(models.flatMap((m) => [m.fullModel, m.routedModel]));
    for (const m of customModels) {
      const fullModel = `${m.providerAlias}/${m.id}`;
      if (seenFull.has(fullModel)) continue;
      // Capability tables are keyed by provider id; an alias like `ocg` misses the
      // provider-scoped entries and falls back to the generic patterns.
      const providerId = ALIAS_TO_ID[m.providerAlias] || m.providerAlias;
      const c = withDeclaredCapabilities(getCapabilitiesForModel(providerId, m.id), getCustomModelDeclarations(m));
      const thinkingLevels = getThinkingLevels(providerId, m.id);
      models.push({
        provider: m.providerAlias,
        model: m.id,
        name: m.name || m.id,
        fullModel,
        routedModel: fullModel,
        alias: modelAliases[fullModel] || m.id,
        ...(Array.isArray(thinkingLevels) && thinkingLevels.length > 0 ? { thinking_levels: thinkingLevels } : {}),
        caps: {
          vision: c.vision,
          search: c.search,
          reasoning: c.reasoning,
          contextWindow: c.contextWindow,
          maxOutput: c.maxOutput,
        },
      });
    }

    return NextResponse.json({ models });
  } catch (error) {
    console.log("Error fetching models:", error);
    return NextResponse.json({ error: "Failed to fetch models" }, { status: 500 });
  }
}

// PUT /api/models - Update model alias
export async function PUT(request) {
  try {
    const body = await request.json();
    const { model, alias } = body;

    if (!model || !alias) {
      return NextResponse.json({ error: "Model and alias required" }, { status: 400 });
    }

    const modelAliases = await getModelAliases();

    // Check if alias already exists for different model
    const existingModel = Object.entries(modelAliases).find(
      ([key, val]) => val === alias && key !== model
    );

    if (existingModel) {
      return NextResponse.json({ error: "Alias already in use" }, { status: 400 });
    }

    // Update alias
    await setModelAlias(model, alias);

    return NextResponse.json({ success: true, model, alias });
  } catch (error) {
    console.log("Error updating alias:", error);
    return NextResponse.json({ error: "Failed to update alias" }, { status: 500 });
  }
}
