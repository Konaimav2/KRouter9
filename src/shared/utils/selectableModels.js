// Providers with per-account live catalogs via /api/providers/[id]/models.
// Single source of truth: ModelSelectModal and the CLI-tool cards import this, so a
// provider supported by that route cannot be missing from just one picker.
export const LIVE_CATALOG_PROVIDERS = ["cursor", "cline", "clinepass", "zed", "claude", "commandcode"];

/**
 * Capabilities carried by a live catalog row, when the provider reports any.
 *
 * Live rows use their own field names (isVL / isReasoning / contextLength) and some
 * providers return only {id,name}; undefined lets callers fall back to /api/models.
 */
export const liveModelCaps = (model) => {
  if (!model) return undefined;
  const { isVL, isReasoning, contextLength, maxTokens, thinking_levels } = model;
  const hasLevels = Array.isArray(thinking_levels) && thinking_levels.length > 0;
  if (
    isVL === undefined &&
    isReasoning === undefined &&
    contextLength === undefined &&
    maxTokens === undefined &&
    !hasLevels
  ) {
    return undefined;
  }
  return {
    vision: isVL === true,
    reasoning: isReasoning === true,
    contextWindow: contextLength,
    maxOutput: maxTokens,
    ...(hasLevels ? { thinking_levels } : {}),
  };
};
