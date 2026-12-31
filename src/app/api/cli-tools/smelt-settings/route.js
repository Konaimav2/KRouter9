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

const getSmeltConfigPath = () => path.join(os.homedir(), ".smelt", "config.json");
const getSmeltDir = () => path.dirname(getSmeltConfigPath());

const checkSmeltInstalled = async () => {
  const isWindows = os.platform() === "win32";
  try {
    const command = isWindows ? "where smelt" : "which smelt";
    await execAsync(command, { windowsHide: true });
    return true;
  } catch {
    try {
      await fs.access(getSmeltConfigPath());
      return true;
    } catch {
      return false;
    }
  }
};

const hasKRouter9Config = (settings) => {
  if (!settings) return false;
  return (
    settings._managedBy === "krouter9" ||
    (typeof settings.baseUrl === "string" && settings.baseUrl.length > 0 && settings.baseUrl.includes("20128"))
  );
};

const readConfig = async () => {
  try {
    const content = await fs.readFile(getSmeltConfigPath(), "utf-8");
    return JSON.parse(content);
  } catch {
    return null;
  }
};

export async function GET() {
  try {
    const installed = await checkSmeltInstalled();
    if (!installed) {
      return NextResponse.json({
        installed: false,
        config: null,
        message: "Smelt CLI is not installed",
      }, { headers: NO_STORE_HEADERS });
    }

    const config = await readConfig();

    return NextResponse.json({
      installed: true,
      config: maskToolConfig(config),
      hasKRouter9: hasKRouter9Config(config),
      configPath: getSmeltConfigPath(),
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to read Smelt settings" } },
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

    const configPath = getSmeltConfigPath();
    await fs.mkdir(getSmeltDir(), { recursive: true });

    let existing = {};
    try {
      const raw = await fs.readFile(configPath, "utf-8");
      existing = JSON.parse(raw);
    } catch {}

    const normalizedBaseUrl = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
    const keyToUse = await resolveCliApiKey(apiKey, existing.apiKey || "");
    const modelId = model || existing.model || "provider/model-id";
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
    const updated = {
      ...existing,
      baseUrl: normalizedBaseUrl,
      apiKey: keyToUse,
      model: modelId,
      _managedBy: "krouter9",
    };

    await writeConfigFile(configPath, JSON.stringify(updated, null, 2), "utf-8");

    return NextResponse.json({
      success: true,
      message: "Smelt settings applied successfully!",
      configPath,
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to update Smelt settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE() {
  try {
    const configPath = getSmeltConfigPath();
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

    delete existing.baseUrl;
    delete existing.apiKey;
    delete existing.model;
    delete existing._managedBy;

    if (Object.keys(existing).length === 0) {
      await fs.rm(configPath, { force: true });
    } else {
      await writeConfigFile(configPath, JSON.stringify(existing, null, 2), "utf-8");
    }

    return NextResponse.json(
      { success: true, message: "Smelt KRouter9 settings removed" },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to reset Smelt settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
