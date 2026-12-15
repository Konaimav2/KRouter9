import { isComboShadowed } from "./playgroundModels.js";

function modelType(model) {
  return model?.kind || model?.type || "llm";
}

export function applyQoderModelNames(models, customModels, providerAlias) {
  if (providerAlias !== "qd" && providerAlias !== "qdcn") return models;
  const names = new Map(customModels
    .filter((model) => model.providerAlias === providerAlias && modelType(model) === "llm" && model.name && model.name !== model.id)
    .map((model) => [model.id, model.name]));
  return models.map((model) => names.has(model.id) ? { ...model, name: names.get(model.id) } : model);
}

export function getProviderCustomModelRows({
  customModels = [],
  modelAliases = {},
  providerAlias,
  providerAliases = null,
  builtInModels = [],
  type = "llm",
  includeLegacyAliases = true,
  comboNames = null,
}) {
  const aliases = new Set(
    [...(Array.isArray(providerAliases) ? providerAliases : []), providerAlias]
      .filter(Boolean)
      .map(String),
  );
  const matchesProvider = (alias) => typeof alias === "string" && aliases.has(alias);
  const builtInIds = new Set(builtInModels.map((model) => model.id));
  const seenFullModels = new Set();
  const rows = [];

  for (const model of customModels) {
    if (!model?.id || !matchesProvider(model.providerAlias)) continue;
    const rowType = modelType(model);
    if (type && rowType !== type) continue;
    if (builtInIds.has(model.id)) continue;
    // F04: curated row whose bare tail matches a combo name is a phantom —
    // `grip/<combo>` resolves via the combo path, never this connection.
    if (comboNames && isComboShadowed(model.id, comboNames)) continue;

    const fullModel = `${model.providerAlias}/${model.id}`;
    if (seenFullModels.has(fullModel)) continue;
    seenFullModels.add(fullModel);
    rows.push({
      id: model.id,
      name: model.name || model.id,
      fullModel,
      source: "custom",
      type: rowType,
    });
  }

  if (!includeLegacyAliases) return rows;

  for (const aliasPrefix of aliases) {
    const prefix = `${aliasPrefix}/`;
    for (const [alias, fullModel] of Object.entries(modelAliases || {})) {
      if (typeof fullModel !== "string" || !fullModel.startsWith(prefix)) continue;
      const id = fullModel.slice(prefix.length);
      if (!id || builtInIds.has(id) || seenFullModels.has(fullModel)) continue;
      // F04: alias-backed rows are curated too — same phantom rule.
      if (comboNames && isComboShadowed(id, comboNames)) continue;

      seenFullModels.add(fullModel);
      rows.push({
        id,
        alias,
        fullModel,
        source: "legacyAlias",
        type: type || "llm",
      });
    }
  }

  return rows;
}
