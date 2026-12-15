"use server";

import { NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { exec } from "child_process";
import { promisify } from "util";
import { parseTOML, stringifyTOML } from "confbox";
import { resolveCliApiKey } from "../resolveApiKey.js";
import {
  NO_STORE_HEADERS,
  firstUnsafeConfigValue,
  maskToolConfig,
  writeConfigFile,
} from "@/lib/cliToolConfig.js";

const execAsync = promisify(exec);

const getCodewhaleDir = () => path.join(os.homedir(), ".codewhale");
const getCodewhaleConfigPath = () => path.join(getCodewhaleDir(), "config.toml");

const checkCodewhaleInstalled = async () => {
  const isWindows = os.platform() === "win32";
  try {
    const command = isWindows ? "where codewhale" : "which codewhale";
    await execAsync(command, { windowsHide: true });
    return true;
  } catch {
    try {
      await fs.access(getCodewhaleConfigPath());
      return true;
    } catch {
      return false;
    }
  }
};

const hasKRouter9Config = (content) => {
  if (!content) return false;
  return content.includes("managed by KRouter9") || content.includes("localhost:20128");
};

const readConfig = async () => {
  try {
    return await fs.readFile(getCodewhaleConfigPath(), "utf-8");
  } catch {
    return null;
  }
};

export async function GET() {
  try {
    const installed = await checkCodewhaleInstalled();
    if (!installed) {
      return NextResponse.json({
        installed: false,
        config: null,
        message: "CodeWhale CLI is not installed",
      }, { headers: NO_STORE_HEADERS });
    }

    const content = await readConfig();
    let config = null;
    try {
      if (content) config = parseTOML(content);
    } catch {}

    return NextResponse.json({
      installed: true,
      config: maskToolConfig(config),
      hasKRouter9: hasKRouter9Config(content),
      configPath: getCodewhaleConfigPath(),
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to read CodeWhale settings" } },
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

    const configPath = getCodewhaleConfigPath();
    await fs.mkdir(getCodewhaleDir(), { recursive: true });

    let existing = {};
    try {
      const raw = await fs.readFile(configPath, "utf-8");
      existing = parseTOML(raw);
    } catch {}

    const normalizedBaseUrl = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
    const keyToUse = await resolveCliApiKey(apiKey, existing.openai?.api_key || "");
    const modelId = model || "provider/model-id";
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

    existing.openai = {
      base_url: normalizedBaseUrl,
      api_key: keyToUse,
      model: modelId,
    };

    const header = "# CodeWhale config — managed by KRouter9\n\n";
    const content = header + stringifyTOML(existing);

    await writeConfigFile(configPath, content, "utf-8");

    return NextResponse.json({
      success: true,
      message: "CodeWhale settings applied successfully!",
      configPath,
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to update CodeWhale settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE() {
  try {
    const configPath = getCodewhaleConfigPath();
    let existing = {};
    try {
      const raw = await fs.readFile(configPath, "utf-8");
      existing = parseTOML(raw);
    } catch {
      return NextResponse.json(
        { success: true, message: "No config file to reset" },
        { headers: NO_STORE_HEADERS }
      );
    }

    delete existing.openai;

    if (Object.keys(existing).length === 0) {
      await fs.rm(configPath, { force: true });
    } else {
      await writeConfigFile(configPath, stringifyTOML(existing), "utf-8");
    }

    return NextResponse.json(
      { success: true, message: "KRouter9 removed from CodeWhale" },
      { headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to reset CodeWhale settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
