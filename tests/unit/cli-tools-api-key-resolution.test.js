/**
 * Tests for #4399 — CLI Tools Apply writes placeholder "sk_9router" key.
 *
 * When requireApiKey=true, the written "sk_9router" caused 401 on every
 * CLI tool request. The fix: replace the literal fallback with
 * resolveCliApiKey(), which reads the first active key from the DB
 * (or returns "" if none exist — never the placeholder).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

const dbState = vi.hoisted(() => ({ keys: [], fail: false }));
vi.mock("@/lib/db", () => ({
  getApiKeys: vi.fn(async () => {
    if (dbState.fail) throw new Error("db unavailable");
    return dbState.keys;
  }),
}));

// Test the resolveCliApiKey logic in isolation.
// The actual module reads from SQLite; we replicate the decision logic here.

function resolveCliApiKeyLogic(callerKey, activeKeys = []) {
  if (callerKey && callerKey.trim() && callerKey.trim() !== "sk_9router") {
    return callerKey.trim();
  }
  const active = activeKeys.find((k) => k.isActive);
  return active?.key || "";
}

describe("resolveCliApiKey logic (#4399)", () => {
  it("returns the caller key when non-empty and not the placeholder", () => {
    expect(resolveCliApiKeyLogic("sk-real-key-123", [])).toBe("sk-real-key-123");
  });

  it("falls back to first active DB key when caller key is empty", () => {
    const keys = [{ key: "sk-db-key", isActive: true }];
    expect(resolveCliApiKeyLogic("", keys)).toBe("sk-db-key");
  });

  it("falls back to first active DB key when caller key is null", () => {
    const keys = [{ key: "sk-db-key", isActive: true }];
    expect(resolveCliApiKeyLogic(null, keys)).toBe("sk-db-key");
  });

  it("falls back to first active DB key when caller key is undefined", () => {
    const keys = [{ key: "sk-db-key", isActive: true }];
    expect(resolveCliApiKeyLogic(undefined, keys)).toBe("sk-db-key");
  });

  it("falls back to first active DB key when caller is the placeholder itself", () => {
    const keys = [{ key: "sk-db-key", isActive: true }];
    expect(resolveCliApiKeyLogic("sk_9router", keys)).toBe("sk-db-key");
  });

  it("skips inactive keys and picks the first active one", () => {
    const keys = [
      { key: "sk-inactive", isActive: false },
      { key: "sk-active", isActive: true },
    ];
    expect(resolveCliApiKeyLogic("", keys)).toBe("sk-active");
  });

  it("returns empty string when no active DB key exists and caller is empty", () => {
    const keys = [{ key: "sk-inactive", isActive: false }];
    expect(resolveCliApiKeyLogic("", keys)).toBe("");
  });

  it("returns empty string when DB is empty and caller is empty", () => {
    expect(resolveCliApiKeyLogic("", [])).toBe("");
  });

  it("trims whitespace from caller key", () => {
    expect(resolveCliApiKeyLogic("  sk-real  ", [])).toBe("sk-real");
  });

  it("never returns sk_9router", () => {
    expect(resolveCliApiKeyLogic("sk_9router", [])).not.toBe("sk_9router");
    expect(resolveCliApiKeyLogic("", [])).not.toBe("sk_9router");
  });
});

describe("resolveApiKey.js source checks (#4399)", () => {
  const src = fs.readFileSync(
    new URL("../../src/app/api/cli-tools/resolveApiKey.js", import.meta.url),
    "utf-8"
  );

  it("resolveApiKey.js exports resolveCliApiKey", () => {
    expect(src).toContain("resolveCliApiKey");
  });

  it("resolveApiKey.js imports getApiKeys from DB", () => {
    expect(src).toContain("getApiKeys");
  });

  it("resolveApiKey.js does not return sk_9router as a fallback value", () => {
    // The helper may reference "sk_9router" to guard against it, but must
    // never use it as a return / fallback value (e.g. `return "sk_9router"`).
    expect(src).not.toMatch(/return\s+"sk_9router"/);
    expect(src).not.toMatch(/\|\|\s*"sk_9router"/);
  });
});

describe("W17 cli-tools settings routes resolve the active key via resolveCliApiKey", () => {
  const ROUTES = {
    pi: "pi-settings",
    omp: "omp-settings",
    crush: "crush-settings",
    forge: "forge-settings",
    smelt: "smelt-settings",
    codewhale: "codewhale-settings",
  };
  const DB_KEY = "sk-active-db-key-w17";
  let home, prevHome, prevXdg;

  beforeEach(() => {
    prevHome = process.env.HOME;
    prevXdg = process.env.XDG_CONFIG_HOME;
    home = fs.mkdtempSync(path.join(os.tmpdir(), "cli-key-res-"));
    process.env.HOME = home;
    delete process.env.XDG_CONFIG_HOME;
    dbState.keys = [{ key: DB_KEY, isActive: true }];
    dbState.fail = false;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.HOME; else process.env.HOME = prevHome;
    if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME; else process.env.XDG_CONFIG_HOME = prevXdg;
    fs.rmSync(home, { recursive: true, force: true });
  });

  const load = (name) => import(`../../src/app/api/cli-tools/${name}/route.js`);
  const post = (route, body) => route.POST({ json: async () => body });

  it("every W17 settings route imports resolveCliApiKey and has no placeholder fallback", () => {
    for (const name of Object.values(ROUTES)) {
      const source = fs.readFileSync(
        new URL(`../../src/app/api/cli-tools/${name}/route.js`, import.meta.url),
        "utf-8"
      );
      expect(source).toContain("resolveCliApiKey");
      expect(source).not.toContain('"sk_krouter9"');
      expect(source).not.toContain('"sk_9router"');
    }
  });

  it("pi-settings writes the first active dashboard key when body has none", async () => {
    const route = await load(ROUTES.pi);
    await post(route, { baseUrl: "http://localhost:20128", model: "cc/m" });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, ".pi", "agent", "models.json"), "utf8"));
    expect(cfg.providers.krouter9.apiKey).toBe(DB_KEY);
  });

  it("omp-settings writes the active key to models.yml", async () => {
    const route = await load(ROUTES.omp);
    await post(route, { baseUrl: "http://localhost:20128" });
    const yml = fs.readFileSync(path.join(home, ".omp", "agent", "models.yml"), "utf8");
    expect(yml).toContain(`apiKey: ${DB_KEY}`);
    expect(yml).not.toContain("sk_krouter9");
  });

  it("crush-settings writes the active key", async () => {
    const route = await load(ROUTES.crush);
    await post(route, { baseUrl: "http://localhost:20128", model: "cc/m" });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, ".config", "crush", "crush.json"), "utf8"));
    expect(cfg.providers.krouter9.api_key).toBe(DB_KEY);
  });

  it("forge-settings writes the active key", async () => {
    const route = await load(ROUTES.forge);
    await post(route, { baseUrl: "http://localhost:20128", model: "cc/m" });
    const toml = fs.readFileSync(path.join(home, ".forge", "config.toml"), "utf8");
    expect(toml).toContain(DB_KEY);
    expect(toml).not.toContain("sk_krouter9");
  });

  it("smelt-settings writes the active key", async () => {
    const route = await load(ROUTES.smelt);
    await post(route, { baseUrl: "http://localhost:20128", model: "cc/m" });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, ".smelt", "config.json"), "utf8"));
    expect(cfg.apiKey).toBe(DB_KEY);
  });

  it("codewhale-settings writes the active key", async () => {
    const route = await load(ROUTES.codewhale);
    await post(route, { baseUrl: "http://localhost:20128", model: "cc/m" });
    const toml = fs.readFileSync(path.join(home, ".codewhale", "config.toml"), "utf8");
    expect(toml).toContain(DB_KEY);
    expect(toml).not.toContain("sk_krouter9");
  });

  it("an explicit caller key wins over the dashboard key", async () => {
    const route = await load(ROUTES.pi);
    await post(route, { baseUrl: "http://localhost:20128", apiKey: "sk-explicit-1" });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, ".pi", "agent", "models.json"), "utf8"));
    expect(cfg.providers.krouter9.apiKey).toBe("sk-explicit-1");
  });

  it("a placeholder caller key resolves to the active dashboard key", async () => {
    const route = await load(ROUTES.smelt);
    await post(route, { baseUrl: "http://localhost:20128", apiKey: "sk_krouter9" });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, ".smelt", "config.json"), "utf8"));
    expect(cfg.apiKey).toBe(DB_KEY);
  });

  it("no active key and no caller key writes an empty key, never the placeholder", async () => {
    dbState.keys = [{ key: "sk-inactive", isActive: false }];
    const route = await load(ROUTES.crush);
    await post(route, { baseUrl: "http://localhost:20128", model: "cc/m" });
    const cfg = JSON.parse(fs.readFileSync(path.join(home, ".config", "crush", "crush.json"), "utf8"));
    expect(cfg.providers.krouter9.api_key).toBe("");
  });

  it("DB failure and no caller key writes an empty key, never the placeholder", async () => {
    dbState.fail = true;
    const route = await load(ROUTES.omp);
    await post(route, { baseUrl: "http://localhost:20128" });
    const yml = fs.readFileSync(path.join(home, ".omp", "agent", "models.yml"), "utf8");
    expect(yml).not.toContain("sk_krouter9");
    expect(yml).toMatch(/apiKey:(\s*)\n/);
  });
});