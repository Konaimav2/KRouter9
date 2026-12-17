"use server";

import { NextResponse } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { ALIAS_TO_ID } from "@/shared/constants/providers";
import { PROVIDER_ID_TO_ALIAS } from "@/shared/constants/models";
import { getCapabilitiesForModel, resolvePrimaryComboCapabilities } from "open-sse/providers/capabilities.js";
import { getThinkingLevels } from "open-sse/providers/thinkingLevels.js";
import { resolveCliApiKey } from "../resolveApiKey.js";
import {
  NO_STORE_HEADERS,
  firstUnsafeConfigValue,
  maskToolConfig,
  writeConfigFile,
} from "@/lib/cliToolConfig.js";

const execAsync = promisify(exec);

const ALIAS_TO_PROVIDER_ID = {
  ...Object.fromEntries(Object.entries(PROVIDER_ID_TO_ALIAS).map(([id, alias]) => [alias, id])),
  ...ALIAS_TO_ID,
};

// opencode "variants" built from the levels 9Router itself offers for a model
// ("alias/model" -> the same set the dashboard picker shows). Returns null when the
// model has no reasoning levels, so nothing is written for it.
const buildEffortVariants = (fullModelId) => {
  const slash = fullModelId.indexOf("/");
  if (slash <= 0) return null;
  const alias = fullModelId.slice(0, slash);
  const levels = getThinkingLevels(ALIAS_TO_PROVIDER_ID[alias] || alias, fullModelId.slice(slash + 1));
  if (!Array.isArray(levels) || levels.length === 0) return null;
  return Object.fromEntries(levels.map((level) => [level, { reasoningEffort: level }]));
};

const seatCapabilities = (seat) => {
  const value = String(seat || "").trim();
  if (!value) return null;
  const slash = value.indexOf("/");
  const rawModel = slash > 0 ? value.slice(slash + 1) : value;
  const model = rawModel.replace(/\([^()]+\)\s*$/, "").trim() || rawModel;
  if (slash <= 0) return getCapabilitiesForModel(null, model);
  const alias = value.slice(0, slash);
  return getCapabilitiesForModel(ALIAS_TO_PROVIDER_ID[alias] || alias, model);
};

const resolveModelCapabilities = async (modelId) => {
  if (typeof modelId !== "string" || !modelId.trim()) return null;
  const id = modelId.trim();
  if (!id.includes("/")) {
    let combosByName = null;
    try {
      const { getCombos } = await import("@/lib/localDb");
      const combos = await getCombos();
      combosByName = new Map(
        (Array.isArray(combos) ? combos : [])
          .filter((combo) => typeof combo?.name === "string" && Array.isArray(combo.models))
          .map((combo) => [combo.name, combo.models])
      );
    } catch {
      combosByName = null;
    }
    const comboModels = combosByName?.get(id);
    if (comboModels) {
      return resolvePrimaryComboCapabilities(comboModels, combosByName, seatCapabilities);
    }
  }
  return seatCapabilities(id);
};

const openCodeModalities = (caps) => ({
  input: caps?.vision ? ["text", "image"] : ["text"],
  output: caps?.imageOutput ? ["text", "image"] : ["text"],
});

const getConfigDir = () => path.join(os.homedir(), ".config", "opencode");
const getConfigPath = () => path.join(getConfigDir(), "opencode.json");

// Check if opencode CLI is installed (via which/where or config file exists)
const checkOpenCodeInstalled = async () => {
  try {
    const isWindows = os.platform() === "win32";
    const command = isWindows ? "where opencode" : "which opencode";
    const env = isWindows
      ? { ...process.env, PATH: `${process.env.APPDATA}\\npm;${process.env.PATH}` }
      : process.env;
    await execAsync(command, { windowsHide: true, env });
    return true;
  } catch {
    try {
      await fs.access(getConfigPath());
      return true;
    } catch {
      return false;
    }
  }
};

const readConfig = async () => {
  try {
    const content = await fs.readFile(getConfigPath(), "utf-8");
    // opencode config files may use JSONC format (trailing commas, comments).
    // Strip trailing commas before parsing to avoid SyntaxError on valid JSONC.
    const stripped = content.replace(/,(\s*[}\]])/g, "$1");
    return JSON.parse(stripped);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    // If the config file exists but is unparseable (corrupted, exotic JSONC),
    // treat it as "no config" rather than throwing a 500 that the UI
    // misinterprets as "opencode not installed".
    return null;
  }
};

const hasKRouter9Config = (config) => {
  if (!config?.provider) return false;
  return !!config.provider["krouter9"];
};

// GET - Check opencode CLI and read current settings
export async function GET() {
  try {
    const isInstalled = await checkOpenCodeInstalled();

    if (!isInstalled) {
      return NextResponse.json({
        installed: false,
        config: null,
        message: "OpenCode CLI is not installed",
      }, { headers: NO_STORE_HEADERS });
    }

    const config = await readConfig();
    const providerConfig = config?.provider?.["krouter9"];
    const modelMap = providerConfig?.models || {};

    return NextResponse.json({
      installed: true,
      config: maskToolConfig(config),
      hasKRouter9: hasKRouter9Config(config),
      configPath: getConfigPath(),
        opencode: {
          models: Object.keys(modelMap),
          activeModel: config?.model?.startsWith("krouter9/") ? config.model.replace(/^krouter9\//, "") : null,
          baseURL: providerConfig?.options?.baseURL || null,
        },
    }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.log("Error checking opencode settings:", error);
    return NextResponse.json(
      { error: "Failed to check opencode settings" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

// POST - Apply KRouter9 as openai-compatible provider (multi-model support)
export async function POST(request) {
  try {
    const { baseUrl, apiKey, model, models, activeModel, subagentModel } = await request.json();

    // Accept either `model` (string, legacy) or `models` (array of strings)
    const modelsArray = Array.isArray(models) ? models.slice() : (typeof model === "string" ? [model] : []);

    if (!baseUrl || modelsArray.length === 0) {
      return NextResponse.json({ error: "baseUrl and at least one model are required" }, { status: 400 });
    }

    const invalid = firstUnsafeConfigValue([
      ["baseUrl", baseUrl],
      ["apiKey", apiKey],
      ["model", model],
      ["activeModel", activeModel],
      ["subagentModel", subagentModel],
      ...modelsArray.filter((m) => typeof m === "string").map((m) => ["models", m]),
    ]);
    if (invalid) {
      return NextResponse.json({ error: invalid }, { status: 400 });
    }

    const configDir = getConfigDir();
    const configPath = getConfigPath();

    await fs.mkdir(configDir, { recursive: true });

    // Read existing config or start fresh
    let config = {};
    try {
      const existing = await fs.readFile(configPath, "utf-8");
      config = JSON.parse(existing);
    } catch { /* No existing config */ }

    const normalizedBaseUrl = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
    const effectiveSubagentModel = subagentModel || modelsArray[0];

    // Ensure provider object
    if (!config.provider) config.provider = {};

    // Preserve any existing krouter9 provider entry and its models
    const existingProvider = config.provider["krouter9"] || { npm: "@ai-sdk/openai-compatible", options: {}, models: {} };
    const keyToUse = await resolveCliApiKey(apiKey, existingProvider.options?.apiKey || "");
    const invalidResolved = firstUnsafeConfigValue([
      ["baseUrl", normalizedBaseUrl],
      ["apiKey", keyToUse],
    ]);
    if (invalidResolved) {
      return NextResponse.json({ error: invalidResolved }, { status: 400 });
    }

    // Merge options (overwrite baseURL/apiKey)
    existingProvider.options = {
      ...existingProvider.options,
      baseURL: normalizedBaseUrl,
      apiKey: keyToUse,
    };

    // Ensure models map exists
    existingProvider.models = existingProvider.models || {};

    // Add or update entries for all requested models
    for (const m of modelsArray) {
      if (!m || typeof m !== "string") continue;
      const caps = await resolveModelCapabilities(m);
      const entry = { name: m, modalities: openCodeModalities(caps) };
      if (Number.isFinite(caps?.contextWindow) || Number.isFinite(caps?.maxOutput)) {
        entry.limit = {
          ...(Number.isFinite(caps?.contextWindow) ? { context: caps.contextWindow } : {}),
          ...(Number.isFinite(caps?.maxOutput) ? { output: caps.maxOutput } : {}),
        };
      }
      // Keep variants the user already tuned; only generate them when absent.
      const variants = existingProvider.models[m]?.variants || buildEffortVariants(m);
      if (variants) entry.variants = variants;
      existingProvider.models[m] = entry;
    }

    // Save merged provider back
    config.provider["krouter9"] = existingProvider;

    // Set the active model: prefer explicit activeModel, else first of modelsArray
    // If activeModel is explicitly empty string, clear the model
    if (activeModel === "") {
      config.model = "";
    } else {
      const finalActive = activeModel || modelsArray[0];
      if (finalActive) {
        config.model = `krouter9/${finalActive}`;
      }
    }

    // Add subagent configuration
    if (!config.agent) config.agent = {};
    config.agent.explorer = {
      description: "Fast explorer subagent for codebase exploration",
      mode: "subagent",
      model: `krouter9/${effectiveSubagentModel}`,
    };

    await writeConfigFile(configPath, JSON.stringify(config, null, 2));

    return NextResponse.json({
      success: true,
      message: "OpenCode settings applied successfully!",
      configPath,
    });
  } catch (error) {
    console.log("Error applying opencode settings:", error);
    return NextResponse.json({ error: "Failed to apply settings" }, { status: 500 });
  }
}

// PATCH - Update specific settings (e.g., clear active model)
export async function PATCH(request) {
  try {
    const { clearActiveModel } = await request.json();
    const configPath = getConfigPath();

    let config = {};
    try {
      const existing = await fs.readFile(configPath, "utf-8");
      config = JSON.parse(existing);
    } catch (error) {
      if (error.code === "ENOENT") {
        return NextResponse.json({ success: true, message: "No config file found" });
      }
      throw error;
    }

    if (clearActiveModel === true) {
      // Clear active model but keep models in the list
      if (config.model?.startsWith("krouter9/")) {
        config.model = "";
      }
    }

    await writeConfigFile(configPath, JSON.stringify(config, null, 2));

    return NextResponse.json({
      success: true,
      message: "Settings updated",
    });
  } catch (error) {
    console.log("Error patching opencode settings:", error);
    return NextResponse.json({ error: "Failed to patch settings" }, { status: 500 });
  }
}

// DELETE - Remove KRouter9 provider or specific models from config
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const modelToRemove = searchParams.get("model");
    const configPath = getConfigPath();

    let config = {};
    try {
      const existing = await fs.readFile(configPath, "utf-8");
      config = JSON.parse(existing);
    } catch (error) {
      if (error.code === "ENOENT") {
        return NextResponse.json({ success: true, message: "No config file to reset" });
      }
      throw error;
    }

    // If specific model provided, remove just that model
    if (modelToRemove && config.provider?.["krouter9"]?.models) {
      delete config.provider["krouter9"].models[modelToRemove];
      
      // If no models left, remove the provider
      if (Object.keys(config.provider["krouter9"].models).length === 0) {
        delete config.provider["krouter9"];
        if (config.model?.startsWith("krouter9/")) delete config.model;
      } else if (config.model === `krouter9/${modelToRemove}`) {
        // If removed model was active, switch to first remaining model
        const remainingModels = Object.keys(config.provider["krouter9"].models);
        config.model = `krouter9/${remainingModels[0]}`;
      }
    } else {
      // No specific model - remove entire krouter9 provider
      if (config.provider) delete config.provider["krouter9"];
      if (config.model?.startsWith("krouter9/")) delete config.model;
    }

    // Remove subagent configuration
    if (config.agent?.explorer?.model?.startsWith("krouter9/")) {
      delete config.agent.explorer;
      // Clean up empty agent object
      if (Object.keys(config.agent).length === 0) delete config.agent;
    }

    await writeConfigFile(configPath, JSON.stringify(config, null, 2));

    return NextResponse.json({
      success: true,
      message: modelToRemove ? `Model "${modelToRemove}" removed` : "KRouter9 settings removed from OpenCode",
    });
  } catch (error) {
    console.log("Error resetting opencode settings:", error);
    return NextResponse.json({ error: "Failed to reset opencode settings" }, { status: 500 });
  }
}
