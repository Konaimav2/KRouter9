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
  writeConfigFile,
} from "@/lib/cliToolConfig.js";

const execAsync = promisify(exec);

const PROVIDER_ID = "krouter9";
const getOmpDir = () => path.join(os.homedir(), ".omp", "agent");
const getOmpDbPath = () => path.join(getOmpDir(), "agent.db");
const getOmpModelsYmlPath = () => path.join(getOmpDir(), "models.yml");

const checkOmpInstalled = async () => {
  const isWindows = os.platform() === "win32";
  try {
    const command = isWindows ? "where omp" : "which omp";
    await execAsync(command, { windowsHide: true });
    return true;
  } catch {
    try {
      await fs.access(getOmpDbPath());
      return true;
    } catch {
      try {
        await fs.access(getOmpModelsYmlPath());
        return true;
      } catch {
        return false;
      }
    }
  }
};

const readModelsYml = async () => {
  try {
    return await fs.readFile(getOmpModelsYmlPath(), "utf-8");
  } catch {
    return "";
  }
};

const hasKRouter9InYml = (content) => {
  if (!content) return false;
  return content.includes("krouter9:") || content.includes("localhost:20128");
};

const extractOmpApiKey = (ymlContent) => {
  if (!ymlContent) return "";
  const block = ymlContent.match(
    new RegExp(`(?:^|\\n)\\s*${PROVIDER_ID}:[\\s\\S]*?(?=\\n\\s*\\w+:|$)`)
  );
  if (!block) return "";
  const match = block[0].match(/^\s*apiKey:\s*(.*)$/m);
  if (!match) return "";
  return match[1].trim().replace(/^["']|["']$/g, "");
};

// Plain YAML scalars are fine for normal keys/URLs; quote anything that YAML
// would treat as structure or as a comment/escape.
const formatYamlScalar = (value) => {
  const s = value === undefined || value === null ? "" : String(value);
  if (s === "") return "";
  if (/^[\s\-?:,\[\]{}&*!|>'"%@`#]|[:#]\s|[#"'\\]|:\s|^\s|\s$/.test(s)) {
    return JSON.stringify(s);
  }
  return s;
};

// Build standard KRouter9 provider block for models.yml
const buildOmpProviderYaml = (baseUrl, apiKey) => {
  const normalizedBaseUrl = baseUrl.endsWith("/v1") ? baseUrl : `${baseUrl}/v1`;
  const key = apiKey || "";
  return `  ${PROVIDER_ID}:
    baseUrl: ${formatYamlScalar(normalizedBaseUrl)}
    apiKey: ${formatYamlScalar(key)}
    api: openai-completions
    authHeader: true
    disableStrictTools: true
    discovery:
      type: proxy`;
};

export async function GET() {
  try {
    const installed = await checkOmpInstalled();
    if (!installed) {
      return NextResponse.json({
        installed: false,
        config: null,
        message: "Oh My Pi is not installed",
      }, { headers: NO_STORE_HEADERS });
    }

    const ymlContent = await readModelsYml();
    const hasKRouter9 = hasKRouter9InYml(ymlContent);

    return NextResponse.json({
      installed: true,
      hasKRouter9,
      configPath: getOmpModelsYmlPath(),
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to read Oh My Pi settings" } },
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
    const { baseUrl, apiKey } = rawBody || {};
    if (!baseUrl) {
      return NextResponse.json(
        { error: { message: "baseUrl is required" } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const invalid = firstUnsafeConfigValue([
      ["baseUrl", baseUrl],
      ["apiKey", apiKey],
    ]);
    if (invalid) {
      return NextResponse.json(
        { error: { message: invalid } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    await fs.mkdir(getOmpDir(), { recursive: true });

    let ymlContent = await readModelsYml();
    const existingKey = extractOmpApiKey(ymlContent);
    const keyToUse = await resolveCliApiKey(apiKey, existingKey);
    const invalidResolved = firstUnsafeConfigValue([
      ["baseUrl", baseUrl],
      ["apiKey", keyToUse],
    ]);
    if (invalidResolved) {
      return NextResponse.json(
        { error: { message: invalidResolved } },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const providerBlock = buildOmpProviderYaml(baseUrl, keyToUse);

    // Remove existing krouter9 provider if present
    const regex = new RegExp(`\\s*${PROVIDER_ID}:[\\s\\S]*?(?=\\n\\s*\\w+:|$)`, "g");
    ymlContent = ymlContent.replace(regex, "");

    if (!ymlContent.trim()) {
      ymlContent = `providers:\n${providerBlock}\n`;
    } else if (ymlContent.includes("providers:")) {
      ymlContent = ymlContent.replace(/providers:/, `providers:\n${providerBlock}`);
    } else {
      ymlContent = `${ymlContent.trim()}\n\nproviders:\n${providerBlock}\n`;
    }

    await writeConfigFile(getOmpModelsYmlPath(), ymlContent, "utf-8");

    // Best-effort update to agent.db if better-sqlite3 or node:sqlite is present
    try {
      let Database;
      try {
        const mod = await import("better-sqlite3");
        Database = mod.default || mod;
      } catch {
        // fallback ignored
      }
      if (Database) {
        const dbPath = getOmpDbPath();
        const db = new Database(dbPath);
        db.prepare("DELETE FROM auth_credentials WHERE provider = ?").run(PROVIDER_ID);
        db.prepare(
          "INSERT INTO auth_credentials (provider, credential_type, data, disabled_cause, identity_key, created_at, updated_at) VALUES (?, ?, ?, NULL, NULL, ?, ?)"
        ).run(
          PROVIDER_ID,
          "api_key",
          JSON.stringify({ apiKey: keyToUse, baseUrl }),
          Math.floor(Date.now() / 1000),
          Math.floor(Date.now() / 1000)
        );
        db.close();
      }
    } catch {
      // Non-critical: models.yml is primary
    }

    return NextResponse.json({
      success: true,
      message: "Oh My Pi settings applied! Run 'omp' and all KRouter9 models appear under krouter9 in /model.",
      configPath: getOmpModelsYmlPath(),
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to update Oh My Pi settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE() {
  try {
    let ymlContent = await readModelsYml();
    const regex = new RegExp(`\\s*${PROVIDER_ID}:[\\s\\S]*?(?=\\n\\s*\\w+:|$)`, "g");
    ymlContent = ymlContent.replace(regex, "");

    if (ymlContent.trim() === "providers:") {
      await fs.rm(getOmpModelsYmlPath(), { force: true });
    } else {
      await writeConfigFile(getOmpModelsYmlPath(), ymlContent, "utf-8");
    }

    return NextResponse.json({
      success: true,
      message: "KRouter9 removed from Oh My Pi",
    }, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: { message: "Failed to reset Oh My Pi settings" } },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
