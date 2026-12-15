// Regression coverage for release 3.4.0 security findings B1 and m4:
// CLI-tools settings GET/batch responses must not expose raw secrets, carry
// Cache-Control: no-store, write files with 0600, and reject control chars.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maskGatewayKey } from "@/lib/db/repos/apiKeysRepo.js";

const SECRETS = {
  pi: "sk-pi-FAKE-secret-000001",
  piOther: "sk-pi-other-FAKE-000002",
  piEnv: "sk-pi-env-FAKE-000003",
  piAuth: "sk-pi-auth-FAKE-000004",
  crush: "sk-crush-FAKE-secret-000005",
  crushOther: "sk-crush-other-FAKE-000006",
  forge: "sk-forge-FAKE-secret-000007",
  forgeOther: "sk-forge-other-FAKE-000008",
  smelt: "sk-smelt-FAKE-secret-000009",
  smeltToken: "sk-smelt-token-FAKE-000010",
  codewhale: "sk-codewhale-FAKE-000011",
  codewhaleOther: "sk-codewhale-other-FAKE-000012",
  copilot: "sk-copilot-FAKE-secret-000013",
  copilotOther: "sk-copilot-other-FAKE-000014",
  omp: "sk-omp-FAKE-secret-000015",
  codex: "sk-codex-FAKE-secret-000016",
  opencode: "sk-opencode-FAKE-secret-000017",
  opencodeOther: "sk-opencode-other-FAKE-000018",
  droid: "sk-droid-FAKE-secret-000019",
  droidOther: "sk-droid-other-FAKE-000020",
  openclaw: "sk-openclaw-FAKE-secret-000021",
  openclawOther: "sk-openclaw-other-FAKE-000022",
  grok: "sk-grok-FAKE-secret-000023",
  grokOther: "sk-grok-other-FAKE-000024",
  deepseek: "sk-deepseek-FAKE-secret-000025",
  deepseekOther: "sk-deepseek-other-FAKE-000026",
  codexOther: "sk-codex-token-FAKE-000027",
};
const ALL_RAW_SECRETS = Object.values(SECRETS);

const dbState = vi.hoisted(() => ({ keys: [{ key: "sk-active-db-key-0000", isActive: true }] }));
vi.mock("@/lib/db", () => ({
  getApiKeys: vi.fn(async () => dbState.keys),
}));

let home;
let prevHome;
let prevXdg;

const writeJson = (relPath, value) => {
  const file = path.join(home, relPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
  return file;
};
const writeText = (relPath, value) => {
  const file = path.join(home, relPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value);
  return file;
};

const paths = () => ({
  pi: path.join(home, ".pi", "agent", "models.json"),
  crush: path.join(home, ".config", "crush", "crush.json"),
  forge: path.join(home, ".forge", "config.toml"),
  smelt: path.join(home, ".smelt", "config.json"),
  codewhale: path.join(home, ".codewhale", "config.toml"),
  copilot: path.join(home, ".config", "Code", "User", "chatLanguageModels.json"),
  omp: path.join(home, ".omp", "agent", "models.yml"),
  codex: path.join(home, ".codex", "config.toml"),
  opencode: path.join(home, ".config", "opencode", "opencode.json"),
  droid: path.join(home, ".factory", "settings.json"),
  openclaw: path.join(home, ".openclaw", "openclaw.json"),
  openclawAgent: path.join(home, ".openclaw", "agents", "main", "models.json"),
  grok: path.join(home, ".grok", "config.toml"),
  deepseek: path.join(home, ".deepseek", "config.toml"),
});

function seedAll() {
  writeJson(".pi/agent/models.json", {
    providers: {
      krouter9: {
        baseUrl: "http://localhost:20128/v1",
        apiKey: SECRETS.pi,
        api: "openai-completions",
        models: [{ id: "cc/a" }],
      },
      other: {
        baseUrl: "https://other.example/v1",
        apiKey: SECRETS.piOther,
        env: {
          ANTHROPIC_API_KEY: SECRETS.piEnv,
          ANTHROPIC_AUTH_TOKEN: SECRETS.piAuth,
        },
        headers: { Authorization: `Bearer ${SECRETS.piAuth}` },
      },
    },
  });
  writeJson(".config/crush/crush.json", {
    providers: {
      krouter9: {
        type: "openai-compat",
        base_url: "http://localhost:20128/v1",
        api_key: SECRETS.crush,
        models: [{ id: "cc/a", name: "cc/a" }],
      },
      other: { type: "openai-compat", base_url: "https://x/v1", api_key: SECRETS.crushOther },
    },
  });
  writeText(".forge/config.toml", [
    "[openai]",
    `api_key = "${SECRETS.forge}"`,
    'base_url = "http://localhost:20128/v1"',
    'model = "cc/a"',
    "",
    "[other]",
    `api_key = "${SECRETS.forgeOther}"`,
    "",
  ].join("\n"));
  writeJson(".smelt/config.json", {
    baseUrl: "http://localhost:20128/v1",
    apiKey: SECRETS.smelt,
    model: "cc/a",
    accessToken: SECRETS.smeltToken,
    _managedBy: "krouter9",
  });
  writeText(".codewhale/config.toml", [
    "[openai]",
    `api_key = "${SECRETS.codewhale}"`,
    'base_url = "http://localhost:20128/v1"',
    'model = "cc/a"',
    "",
    "[other]",
    `api_key = "${SECRETS.codewhaleOther}"`,
    "",
  ].join("\n"));
  writeJson(".config/Code/User/chatLanguageModels.json", [
    {
      name: "KRouter9",
      vendor: "azure",
      apiKey: SECRETS.copilot,
      models: [{ id: "cc/a", name: "cc/a", url: "http://localhost:20128/v1/chat/completions#models.ai.azure.com" }],
    },
    { name: "Other", vendor: "azure", apiKey: SECRETS.copilotOther, models: [] },
  ]);
  writeText(".omp/agent/models.yml", [
    "providers:",
    "  krouter9:",
    "    baseUrl: http://localhost:20128/v1",
    `    apiKey: ${SECRETS.omp}`,
    "    api: openai-completions",
    "    authHeader: true",
    "    disableStrictTools: true",
    "    discovery:",
    "      type: proxy",
    "",
  ].join("\n"));
  writeText(".codex/config.toml", [
    `experimental_bearer_token = "${SECRETS.codexOther}"`,
    'model = "cc/a"',
    'model_provider = "krouter9"',
    "",
    "[model_providers.krouter9]",
    'name = "KRouter9"',
    'base_url = "http://localhost:20128/v1"',
    'wire_api = "responses"',
    `http_headers = { Authorization = "Bearer ${SECRETS.codex}" }`,
    "",
  ].join("\n"));
  writeJson(".config/opencode/opencode.json", {
    provider: {
      krouter9: {
        npm: "@ai-sdk/openai-compatible",
        options: { baseURL: "http://localhost:20128/v1", apiKey: SECRETS.opencode },
        models: { "cc/a": { name: "cc/a" } },
      },
      other: {
        npm: "@ai-sdk/openai-compatible",
        options: { baseURL: "https://other.example/v1", apiKey: SECRETS.opencodeOther },
        models: {},
      },
    },
    model: "krouter9/cc/a",
    agent: { explorer: { model: "krouter9/cc/a" } },
  });
  writeJson(".factory/settings.json", {
    customModels: [
      {
        model: "cc/a",
        id: "custom:KRouter9-0",
        index: 0,
        baseUrl: "http://localhost:20128/v1",
        apiKey: SECRETS.droid,
        displayName: "cc/a",
        provider: "openai",
      },
      { model: "other/m", id: "custom:Other-1", apiKey: SECRETS.droidOther },
    ],
  });
  writeJson(".openclaw/openclaw.json", {
    agents: {
      defaults: {
        model: { primary: "krouter9/cc/a" },
        models: { "krouter9/cc/a": {} },
      },
      list: [{ id: "main", agentDir: path.join(home, ".openclaw", "agents", "main") }],
    },
    models: {
      providers: {
        krouter9: {
          baseUrl: "http://localhost:20128/v1",
          apiKey: SECRETS.openclaw,
          api: "openai-completions",
          models: [{ id: "cc/a", name: "a" }],
        },
        other: {
          baseUrl: "https://other.example/v1",
          apiKey: SECRETS.openclawOther,
          api: "openai-completions",
          models: [],
        },
      },
    },
  });
  writeJson(".openclaw/agents/main/models.json", {
    providers: {
      krouter9: {
        baseUrl: "http://localhost:20128/v1",
        apiKey: SECRETS.openclaw,
        api: "openai-completions",
        models: [{ id: "cc/a", name: "a" }],
      },
    },
  });
  writeText(".grok/config.toml", [
    "[model.krouter9]",
    'model = "cc/a"',
    'base_url = "http://localhost:20128/v1"',
    'name = "KRouter9"',
    'api_backend = "chat_completions"',
    `api_key = "${SECRETS.grok}"`,
    "",
    "[models]",
    'default = "krouter9"',
    "",
    "[subagents.models]",
    'explore = "krouter9-explore"',
    "",
    "[model.krouter9-explore]",
    'model = "cc/b"',
    'base_url = "http://localhost:20128/v1"',
    'name = "KRouter9 explore"',
    'api_backend = "chat_completions"',
    `api_key = "${SECRETS.grokOther}"`,
    "",
  ].join("\n"));
  writeText(".deepseek/config.toml", [
    'provider = "openai"',
    "",
    "[providers.openai]",
    'base_url = "http://localhost:20128/v1"',
    `api_key = "${SECRETS.deepseek}"`,
    'model = "cc/a"',
    "",
    "[providers.other]",
    `api_key = "${SECRETS.deepseekOther}"`,
    "",
  ].join("\n"));
}

beforeEach(() => {
  prevHome = process.env.HOME;
  prevXdg = process.env.XDG_CONFIG_HOME;
  home = fs.mkdtempSync(path.join(os.tmpdir(), "cli-secret-mask-"));
  process.env.HOME = home;
  delete process.env.XDG_CONFIG_HOME;
  seedAll();
});

afterEach(() => {
  if (prevHome === undefined) delete process.env.HOME;
  else process.env.HOME = prevHome;
  if (prevXdg === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = prevXdg;
  fs.rmSync(home, { recursive: true, force: true });
});

const loadRoute = (name) => import(`../../src/app/api/cli-tools/${name}/route.js`);
const post = (route, body) => route.POST({
  json: async () => body,
  headers: new Headers({ "content-type": "application/json" }),
});

const ROUTES = [
  { id: "pi", dir: "pi-settings", raw: [SECRETS.pi, SECRETS.piOther, SECRETS.piEnv, SECRETS.piAuth] },
  { id: "crush", dir: "crush-settings", raw: [SECRETS.crush, SECRETS.crushOther] },
  { id: "forge", dir: "forge-settings", raw: [SECRETS.forge, SECRETS.forgeOther] },
  { id: "smelt", dir: "smelt-settings", raw: [SECRETS.smelt, SECRETS.smeltToken] },
  { id: "codewhale", dir: "codewhale-settings", raw: [SECRETS.codewhale, SECRETS.codewhaleOther] },
  { id: "copilot", dir: "copilot-settings", raw: [SECRETS.copilot, SECRETS.copilotOther] },
  { id: "opencode", dir: "opencode-settings", raw: [SECRETS.opencode, SECRETS.opencodeOther] },
  { id: "droid", dir: "droid-settings", raw: [SECRETS.droid, SECRETS.droidOther] },
  { id: "openclaw", dir: "openclaw-settings", raw: [SECRETS.openclaw, SECRETS.openclawOther] },
  { id: "grok-build", dir: "grok-build-settings", raw: [SECRETS.grok, SECRETS.grokOther] },
  { id: "deepseek-tui", dir: "deepseek-tui-settings", raw: [SECRETS.deepseek, SECRETS.deepseekOther] },
  { id: "codex", dir: "codex-settings", raw: [SECRETS.codex, SECRETS.codexOther] },
];

describe("B1: CLI settings GET responses mask secrets and disable caching", () => {
  for (const { id, dir, raw } of ROUTES) {
    it(`${id}: GET masks every secret and sends no-store`, async () => {
      const route = await loadRoute(dir);
      const res = await route.GET();
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const text = await res.text();
      for (const secret of raw) expect(text).not.toContain(secret);
      const data = JSON.parse(text);
      expect(data.installed).toBe(true);
      expect(data.hasKRouter9).toBe(true);
      expect(data.config ?? data.settings).toBeTruthy();
    });
  }

  it("masks values using the gateway mask contract and keeps non-secret fields", async () => {
    const pi = await (await loadRoute("pi-settings")).GET();
    const piData = await pi.json();
    expect(piData.config.providers.krouter9.apiKey).toBe(maskGatewayKey(SECRETS.pi));
    expect(piData.config.providers.krouter9.baseUrl).toBe("http://localhost:20128/v1");
    expect(piData.config.providers.other.env.ANTHROPIC_API_KEY).toBe(maskGatewayKey(SECRETS.piEnv));
    expect(piData.config.providers.other.headers.Authorization).toBe(maskGatewayKey(`Bearer ${SECRETS.piAuth}`));

    const smelt = await (await loadRoute("smelt-settings")).GET();
    const smeltData = await smelt.json();
    expect(smeltData.config.apiKey).toBe(maskGatewayKey(SECRETS.smelt));
    expect(smeltData.config.accessToken).toBe(maskGatewayKey(SECRETS.smeltToken));
    expect(smeltData.config.model).toBe("cc/a");
  });

  it("all-statuses batch masks secrets from every tool and sends no-store", async () => {
    const route = await import("../../src/app/api/cli-tools/all-statuses/route.js");
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    for (const secret of ALL_RAW_SECRETS) expect(text).not.toContain(secret);
    const data = JSON.parse(text);
    expect(data.pi.config.providers.krouter9.apiKey).toBe(maskGatewayKey(SECRETS.pi));
    expect(data.crush.config.providers.krouter9.api_key).toBe(maskGatewayKey(SECRETS.crush));
    expect(data.forge.config.openai.api_key).toBe(maskGatewayKey(SECRETS.forge));
    expect(data.smelt.config.apiKey).toBe(maskGatewayKey(SECRETS.smelt));
    expect(data.codewhale.config.openai.api_key).toBe(maskGatewayKey(SECRETS.codewhale));
    expect(data.opencode.config.provider.krouter9.options.apiKey).toBe(maskGatewayKey(SECRETS.opencode));
    expect(data.droid.settings.customModels[0].apiKey).toBe(maskGatewayKey(SECRETS.droid));
    expect(data.openclaw.settings.models.providers.krouter9.apiKey).toBe(maskGatewayKey(SECRETS.openclaw));
    expect(data["grok-build"].settings.model.api_key).toBe(maskGatewayKey(SECRETS.grok));
    expect(data["grok-build"].settings.model.raw).not.toContain(SECRETS.grok);
    expect(data["grok-build"].settings.subagentModels.explore.raw).not.toContain(SECRETS.grokOther);
    expect(data["deepseek-tui"].settings["providers.openai"].api_key).toBe(maskGatewayKey(SECRETS.deepseek));
    expect(data.codex.config).not.toContain(SECRETS.codex);
    expect(data.codex.config).not.toContain(SECRETS.codexOther);
  });
});

describe("B1: masked echoes preserve stored secrets on write", () => {
  it("pi keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("pi-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.pi),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().pi, "utf8"));
    expect(saved.providers.krouter9.apiKey).toBe(SECRETS.pi);
  });

  it("crush keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("crush-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.crush),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().crush, "utf8"));
    expect(saved.providers.krouter9.api_key).toBe(SECRETS.crush);
  });

  it("forge keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("forge-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.forge),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = fs.readFileSync(paths().forge, "utf8");
    expect(saved).toContain(SECRETS.forge);
  });

  it("smelt keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("smelt-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.smelt),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().smelt, "utf8"));
    expect(saved.apiKey).toBe(SECRETS.smelt);
  });

  it("codewhale keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("codewhale-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.codewhale),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = fs.readFileSync(paths().codewhale, "utf8");
    expect(saved).toContain(SECRETS.codewhale);
  });

  it("copilot keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("copilot-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.copilot),
      models: ["cc/a"],
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().copilot, "utf8"));
    const entry = saved.find((e) => e.name === "KRouter9");
    expect(entry.apiKey).toBe(SECRETS.copilot);
  });

  it("omp keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("omp-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.omp),
    });
    expect(res.status).toBe(200);
    const saved = fs.readFileSync(paths().omp, "utf8");
    expect(saved).toContain(SECRETS.omp);
  });

  it("opencode keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("opencode-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.opencode),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().opencode, "utf8"));
    expect(saved.provider.krouter9.options.apiKey).toBe(SECRETS.opencode);
  });

  it("droid keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("droid-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.droid),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().droid, "utf8"));
    const entry = saved.customModels.find((m) => m.id?.startsWith("custom:KRouter9"));
    expect(entry.apiKey).toBe(SECRETS.droid);
  });

  it("openclaw keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("openclaw-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.openclaw),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = JSON.parse(fs.readFileSync(paths().openclaw, "utf8"));
    expect(saved.models.providers.krouter9.apiKey).toBe(SECRETS.openclaw);
    const agentSaved = JSON.parse(fs.readFileSync(paths().openclawAgent, "utf8"));
    expect(agentSaved.providers.krouter9.apiKey).toBe(SECRETS.openclaw);
  });

  it("grok-build keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("grok-build-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.grok),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = fs.readFileSync(paths().grok, "utf8");
    expect(saved).toContain(SECRETS.grok);
  });

  it("deepseek-tui keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("deepseek-tui-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.deepseek),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = fs.readFileSync(paths().deepseek, "utf8");
    expect(saved).toContain(`api_key = ${JSON.stringify(SECRETS.deepseek)}`);
  });

  it("codex keeps the stored key when POST sends the masked echo", async () => {
    const route = await loadRoute("codex-settings");
    const res = await post(route, {
      baseUrl: "http://localhost:20128",
      apiKey: maskGatewayKey(SECRETS.codex),
      model: "cc/a",
    });
    expect(res.status).toBe(200);
    const saved = fs.readFileSync(paths().codex, "utf8");
    expect(saved).toContain(`Bearer ${SECRETS.codex}`);
  });
});

describe("m4: CLI settings writes are 0600 and reject control characters", () => {
  const WRITABLE = [
    { id: "pi", dir: "pi-settings", file: () => paths().pi, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "crush", dir: "crush-settings", file: () => paths().crush, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "forge", dir: "forge-settings", file: () => paths().forge, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "smelt", dir: "smelt-settings", file: () => paths().smelt, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "codewhale", dir: "codewhale-settings", file: () => paths().codewhale, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "copilot", dir: "copilot-settings", file: () => paths().copilot, body: { baseUrl: "http://localhost:20128", models: ["cc/a"] } },
    { id: "omp", dir: "omp-settings", file: () => paths().omp, body: { baseUrl: "http://localhost:20128" } },
    { id: "opencode", dir: "opencode-settings", file: () => paths().opencode, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "droid", dir: "droid-settings", file: () => paths().droid, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "openclaw", dir: "openclaw-settings", file: () => paths().openclaw, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "grok-build", dir: "grok-build-settings", file: () => paths().grok, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "deepseek-tui", dir: "deepseek-tui-settings", file: () => paths().deepseek, body: { baseUrl: "http://localhost:20128", model: "cc/a" } },
    { id: "codex", dir: "codex-settings", file: () => paths().codex, body: { baseUrl: "http://localhost:20128", model: "cc/a", apiKey: "sk-explicit-codex-f3" } },
  ];

  for (const { id, dir, file, body } of WRITABLE) {
    it(`${id}: POST tightens the config file to 0600`, async () => {
      // Pre-create with permissive mode to prove existing files are tightened too.
      fs.chmodSync(file(), 0o644);
      const route = await loadRoute(dir);
      const res = await post(route, body);
      expect(res.status).toBe(200);
      if (process.platform !== "win32") {
        expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
      }
    });
  }

  for (const { id, dir, file, body } of WRITABLE) {
    it(`${id}: POST rejects CR/LF/control characters in interpolated values`, async () => {
      const before = fs.statSync(file()).size;
      const route = await loadRoute(dir);
      const badBase = await post(route, {
        ...body,
        baseUrl: "http://localhost:20128\ninjected: true",
      });
      expect(badBase.status).toBe(400);
      const badKey = await post(route, {
        ...body,
        apiKey: "sk-bad\r\ninjected = true",
      });
      expect(badKey.status).toBe(400);
      const badModel = id === "copilot" || id === "omp"
        ? null
        : await post(route, {
          ...body,
          model: "cc/a\ninjected: true",
        });
      if (badModel) expect(badModel.status).toBe(400);
      expect(fs.statSync(file()).size).toBe(before);
    });
  }
});

describe("F3: deepseek TOML string escaping", () => {
  it("quotes/escapes special characters and rejects CR/LF control injection", async () => {
    const route = await loadRoute("deepseek-tui-settings");
    const trickyModel = 'cc/a"b\\c';
    const ok = await post(route, {
      baseUrl: "http://localhost:20128",
      model: trickyModel,
    });
    expect(ok.status).toBe(200);
    const saved = fs.readFileSync(paths().deepseek, "utf8");
    expect(saved).toContain(`model = ${JSON.stringify(trickyModel)}`);
    expect(saved).not.toContain(`model = "${trickyModel}"`);

    const injected = await post(route, {
      baseUrl: "http://localhost:20128",
      model: 'cc/a"\ninjected = true',
    });
    expect(injected.status).toBe(400);
    const afterInjected = fs.readFileSync(paths().deepseek, "utf8");
    expect(afterInjected).not.toContain("injected = true");
  });
});
