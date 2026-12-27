// Client setup tool catalog for the CLI Tools screens. Each entry drives the
// generic ToolCard, the detail page, and the generic settings form. Keep this
// list data-only so adding a tool never requires a new card component.

const MODELS_HELPER = "One model per line or comma separated, for example cc/claude-sonnet-5.";

export const CLI_TOOL_LIST = [
  {
    id: "claude",
    name: "Claude Code",
    icon: "smart_toy",
    description: "Anthropic Claude Code CLI",
    settingsEndpoint: "/api/cli-tools/claude-settings",
    guideUrl: "https://docs.anthropic.com/en/docs/claude-code/overview",
    guideLabel: "Claude Code documentation",
    snippetKind: "claude",
    submitMode: "claude-env",
    fields: [
      { key: "ANTHROPIC_BASE_URL", label: "Base URL", type: "text", env: true, placeholder: "http://localhost:<port>" },
      {
        key: "ANTHROPIC_AUTH_TOKEN",
        label: "Auth token",
        type: "password",
        env: true,
        secret: true,
        helper: "Leave blank to keep the stored token.",
      },
      { key: "ANTHROPIC_MODEL", label: "Default model", type: "text", env: true, placeholder: "Model alias, for example cc/claude-sonnet-5" },
      { key: "ANTHROPIC_DEFAULT_OPUS_MODEL", label: "Opus model", type: "text", env: true, placeholder: "Optional model alias" },
      { key: "ANTHROPIC_DEFAULT_SONNET_MODEL", label: "Sonnet model", type: "text", env: true, placeholder: "Optional model alias" },
      { key: "ANTHROPIC_DEFAULT_HAIKU_MODEL", label: "Haiku model", type: "text", env: true, placeholder: "Optional model alias" },
    ],
  },
  {
    id: "cline",
    name: "Cline",
    icon: "extension",
    description: "Cline AI coding assistant",
    settingsEndpoint: "/api/cli-tools/cline-settings",
    guideUrl: "https://docs.cline.bot",
    guideLabel: "Cline documentation",
    snippetKind: "openai",
    submitMode: "single-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: true },
      { key: "model", label: "Model", type: "text", required: true, placeholder: "Model alias, for example cc/claude-sonnet-5" },
    ],
  },
  {
    id: "codex",
    name: "OpenAI Codex CLI",
    icon: "terminal",
    description: "OpenAI Codex CLI and desktop app",
    settingsEndpoint: "/api/cli-tools/codex-settings",
    guideUrl: "https://github.com/openai/codex",
    guideLabel: "Codex CLI repository",
    snippetKind: "openai",
    submitMode: "single-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: true },
      { key: "model", label: "Model", type: "text", required: true, placeholder: "Model alias, for example cc/claude-sonnet-5" },
      { key: "subagentModel", label: "Subagent model", type: "text", placeholder: "Optional model alias" },
    ],
  },
  {
    id: "copilot",
    name: "GitHub Copilot",
    icon: "code",
    description: "GitHub Copilot in VS Code through the KRouter9 extension",
    settingsEndpoint: "/api/cli-tools/copilot-settings",
    guideUrl: "https://marketplace.visualstudio.com/items?itemName=hotrungnhan.9router-for-github-copilot",
    guideLabel: "Copilot extension guide",
    snippetKind: "openai",
    submitMode: "multi-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: false },
      { key: "models", label: "Models", type: "textarea", required: true, placeholder: "cc/claude-sonnet-5", helper: MODELS_HELPER },
    ],
  },
  {
    id: "droid",
    name: "Factory Droid",
    icon: "smart_toy",
    description: "Factory Droid AI assistant",
    settingsEndpoint: "/api/cli-tools/droid-settings",
    guideUrl: "https://docs.factory.ai",
    guideLabel: "Factory Droid documentation",
    snippetKind: "openai",
    submitMode: "multi-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: false },
      { key: "models", label: "Models", type: "textarea", required: true, placeholder: "cc/claude-sonnet-5", helper: MODELS_HELPER },
      { key: "activeModel", label: "Active model", type: "text", placeholder: "Optional, defaults to the first model" },
    ],
  },
  {
    id: "jcode",
    name: "jcode",
    icon: "terminal",
    description: "Rust based coding agent harness",
    settingsEndpoint: "/api/cli-tools/jcode-settings",
    guideUrl: "https://github.com/1jehuang/jcode",
    guideLabel: "jcode repository",
    snippetKind: "openai",
    submitMode: "multi-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: true },
      { key: "models", label: "Models", type: "textarea", placeholder: "cc/claude-sonnet-5", helper: MODELS_HELPER },
    ],
  },
  {
    id: "kilo",
    name: "Kilo Code",
    icon: "extension",
    description: "Kilo Code AI assistant",
    settingsEndpoint: "/api/cli-tools/kilo-settings",
    guideUrl: "https://kilocode.ai/docs",
    guideLabel: "Kilo Code documentation",
    snippetKind: "openai",
    submitMode: "single-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: true },
      { key: "model", label: "Model", type: "text", required: true, placeholder: "Model alias, for example cc/claude-sonnet-5" },
    ],
  },
  {
    id: "openclaw",
    name: "Open Claw",
    icon: "smart_toy",
    description: "Open Claw AI assistant",
    settingsEndpoint: "/api/cli-tools/openclaw-settings",
    guideUrl: "https://docs.openclaw.ai",
    guideLabel: "Open Claw documentation",
    snippetKind: "openai",
    submitMode: "single-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: false },
      { key: "model", label: "Model", type: "text", required: true, placeholder: "Model alias, for example cc/claude-sonnet-5" },
    ],
  },
  {
    id: "opencode",
    name: "OpenCode",
    icon: "terminal",
    description: "OpenCode terminal coding assistant",
    settingsEndpoint: "/api/cli-tools/opencode-settings",
    guideUrl: "https://opencode.ai/docs",
    guideLabel: "OpenCode documentation",
    snippetKind: "openai",
    submitMode: "multi-model",
    fields: [
      { key: "baseUrl", label: "Base URL", type: "text", required: true, placeholder: "http://localhost:<port>/v1" },
      { key: "apiKey", label: "API key", type: "apiKey", required: false },
      { key: "models", label: "Models", type: "textarea", required: true, placeholder: "cc/claude-sonnet-5", helper: MODELS_HELPER },
      { key: "activeModel", label: "Active model", type: "text", placeholder: "Optional, defaults to the first model" },
      { key: "subagentModel", label: "Subagent model", type: "text", placeholder: "Optional, defaults to the active model" },
    ],
  },
];

export const CLI_TOOL_BY_ID = Object.fromEntries(CLI_TOOL_LIST.map((tool) => [tool.id, tool]));

function splitModels(value) {
  return String(value || "")
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Pull known field values out of whatever a tool's settings GET returned.
 * Always fail-open to blank strings; never invent a value the server did not
 * send back.
 */
export function prefillToolFields(toolId, data) {
  if (!data || typeof data !== "object") return {};
  const values = {};
  const set = (key, value) => {
    if (typeof value === "string" && value.trim()) values[key] = value;
  };

  if (toolId === "claude") {
    const env = data.settings && typeof data.settings === "object" ? data.settings.env : null;
    if (env && typeof env === "object") {
      for (const field of CLI_TOOL_BY_ID.claude.fields) {
        if (field.secret) continue;
        if (typeof env[field.key] === "string") values[field.key] = env[field.key];
      }
    }
    return values;
  }

  if (toolId === "cline") {
    const settings = data.settings || {};
    set("baseUrl", settings.openAiBaseUrl);
    set("model", settings.openAiModelId);
    return values;
  }

  if (toolId === "copilot") {
    set("models", data.currentModel);
    return values;
  }

  if (toolId === "droid") {
    const entries = Array.isArray(data.settings?.customModels) ? data.settings.customModels : [];
    const mine = entries.filter((entry) => typeof entry?.id === "string" && entry.id.startsWith("custom:KRouter9"));
    if (mine.length > 0) {
      const first = mine[0];
      set("baseUrl", first.baseUrl);
      values.models = mine.map((entry) => entry.model).filter(Boolean).join("\n");
    }
    return values;
  }

  if (toolId === "jcode") {
    const provider = data.config?.providers?.krouter9;
    if (provider) {
      set("baseUrl", provider.base_url);
      set("models", provider.default_model);
    }
    return values;
  }

  if (toolId === "openclaw") {
    const provider = data.settings?.models?.providers?.krouter9;
    if (provider) {
      set("baseUrl", provider.baseUrl);
    }
    const primary = data.settings?.agents?.defaults?.model?.primary;
    if (typeof primary === "string" && primary.startsWith("krouter9/")) {
      set("model", primary.slice("krouter9/".length));
    }
    return values;
  }

  if (toolId === "opencode") {
    const opencode = data.opencode || {};
    set("baseUrl", opencode.baseURL);
    if (Array.isArray(opencode.models)) values.models = opencode.models.join("\n");
    set("activeModel", opencode.activeModel);
    return values;
  }

  set("baseUrl", data.baseUrl);
  set("model", data.model);
  return values;
}

/** Build the POST body for a tool from the generic form values. */
export function buildToolPayload(tool, values, resolvedApiKey = "") {
  const apiKey = resolvedApiKey || String(values.apiKey || "").trim();
  const baseUrl = String(values.baseUrl || "").trim();

  if (tool.submitMode === "claude-env") {
    const env = {};
    for (const field of tool.fields) {
      const raw = String(values[field.key] || "").trim();
      if (!raw) continue;
      if (field.secret && !raw) continue;
      env[field.key] = raw;
    }
    return { env };
  }

  const models = splitModels(values.models);
  if (tool.submitMode === "multi-model") {
    const payload = { baseUrl, apiKey, models };
    if (tool.id === "droid" || tool.id === "opencode") {
      const activeModel = String(values.activeModel || "").trim();
      if (activeModel) payload.activeModel = activeModel;
    }
    if (tool.id === "opencode") {
      const subagentModel = String(values.subagentModel || "").trim();
      if (subagentModel) payload.subagentModel = subagentModel;
    }
    return payload;
  }

  const payload = { baseUrl, apiKey, model: String(values.model || "").trim() };
  const subagentModel = String(values.subagentModel || "").trim();
  if (subagentModel) payload.subagentModel = subagentModel;
  return payload;
}
