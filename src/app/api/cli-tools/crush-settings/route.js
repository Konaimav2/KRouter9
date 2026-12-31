"use server";

import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { exec } from "child_process";
import { promisify } from "util";
import { resolveCliApiKey } from "../resolveApiKey.js";
import {
  NO_STORE_HEADERS,
  firstUnsafeConfigValue,
  maskToolConfig,
  writeConfigFile,
} from "@/lib/cliToolConfig.js";

const execAsync = promisify(exec);

const getCrushConfigPath = () => {
  const configDir = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(configDir, "crush", "crush.json");
};

const getCrushDir = () => path.dirname(getCrushConfigPath());

const checkCrushInstalled = async () => {
  const isWindows = os.platform() === "win32";
  try {
    const command = isWindows ? "where crush" : "which crush";
    await execAsync(command, { windowsHide: true });
    return true;
  } catch {
    try {
      await fs.access(getCrushConfigPath());
      return true;
    } catch {
      return false;
    }
  }
};

const hasKRouter9Config = (settings) => {
  if (!settings || !settings.providers) return false;
  const p = settings.providers["krouter9"];
  if (p && p.base_url) return true;
  for (const prov of Object.values(settings.providers)) {
    if (prov.base_url && prov.base_url.includes("20128")) return true;
  }
  return false;
};

const readConfig = async () => {
  try {
    const content = await fs.readFile(getCrushConfigPath(), "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
};

export async function GET() {
  try {
    const installed = await checkCrushInstalled();
    if (!installed) {
      return NextResponse.json({
        installed: false,
        config: null,
        message: "Crush CLI is not installed",
      }, { headers: NO_STORE_HEADERS });
    }

    const config = await readConfig();

    return NextResponse.json({
      installed: true,
      config: maskToolConfig(config),
      hasKRouter9: hasKRouter9Config(config),
      configPath: getCrushConfigPath(),
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to read Crush settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request) {
  let rawBody;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: { message: "Invalid JSON body" } },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const { baseUrl, apiKey, model } = rawBody || {};
    if (!baseUrl) {
      return NextResponse.json(
        { error: { message: "baseUrl is required" } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const invalid = firstUnsafeConfigValue([
      ["baseUrl", baseUrl],
      ["apiKey", apiKey],
      ["model", model],
    ]);
    if (invalid) {
      return NextResponse.json(
        { error: { message: invalid } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const configPath = getCrushConfigPath();
    await fs.mkdir(getCrushDir(), { recursive: true });

    let existing = {};
    try {
      const raw = await fs.readFile(configPath, "utf-8");
      existing = JSON.parse(raw);
    } catch {
      /* No existing config */
    }

    if (!existing.providers) existing.providers = {};

    const normalizedBaseUrl = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
    const modelId = model || "provider/model-id";
    const existingProvider = existing.providers["krouter9"] || {};
    const keyToUse = await resolveCliApiKey(apiKey, existingProvider.api_key || "");
    const invalidResolved = firstUnsafeConfigValue([
      ["baseUrl", normalizedBaseUrl],
      ["apiKey", keyToUse],
      ["model", modelId],
    ]);
    if (invalidResolved) {
      return NextResponse.json(
        { error: { message: invalidResolved } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    existing.providers["krouter9"] = {
      type: "openai-compat",
      base_url: normalizedBaseUrl,
      api_key: keyToUse,
      models: [
        {
          id: modelId,
          name: modelId,
          context_window: 128000,
        },
      ],
    };

    await writeConfigFile(configPath, JSON.stringify(existing, null, 2), "utf-8");

    return NextResponse.json({
      success: true,
      message: "Crush settings applied successfully!",
      configPath,
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to update Crush settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE() {
  try {
    const configPath = getCrushConfigPath();
    let existing = {};
    try {
      const raw = await fs.readFile(configPath, "utf-8");
      existing = JSON.parse(raw);
    } catch {
      return NextResponse.json(
        { success: true, message: "No config file to reset" },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (existing.providers && existing.providers["krouter9"]) {
      delete existing.providers["krouter9"];
      if (Object.keys(existing.providers).length === 0) delete existing.providers;
      await writeConfigFile(configPath, JSON.stringify(existing, null, 2), "utf-8");
    }

    return NextResponse.json(
      { success: true, message: "KRouter9 removed from Crush" },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to reset Crush settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
