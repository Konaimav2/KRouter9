import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import zlib from "node:zlib";

const state = vi.hoisted(() => ({
  exported: { settings: { theme: "dark" }, apiKeys: [{ id: "k1", key: "sk-secret" }] },
  imported: [],
  settings: { outboundProxyEnabled: false },
  passwordOk: true,
  sessionOk: true,
}));

vi.mock("@/lib/localDb", () => ({
  exportDb: vi.fn(async () => state.exported),
  importDb: vi.fn(async (payload) => { state.imported.push(payload); }),
  getSettings: vi.fn(async () => state.settings),
}));
vi.mock("@/lib/network/outboundProxy", () => ({
  applyOutboundProxyEnv: vi.fn(),
}));
vi.mock("@/lib/auth/dashboardSession", () => ({
  verifyDashboardPassword: vi.fn(async (password) => state.passwordOk && password === "pw"),
  hasValidDashboardSession: vi.fn(async () => state.sessionOk),
}));
vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: vi.fn(async (salt) => (salt === "9r-cli-auth" ? "cli-secret-token" : "other-salt-token")),
}));

const route = await import("../../src/app/api/settings/database/route.js");
const transfer = await import("@/lib/db/transfer.js");

function getRequest(headers = {}) {
  return new Request("http://localhost/api/settings/database", { headers });
}

function postRequest(body, headers = {}) {
  return new Request("http://localhost/api/settings/database", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

describe("database export/restore gzip transfer", () => {
  beforeEach(() => {
    state.imported.length = 0;
    state.passwordOk = true;
    state.sessionOk = true;
    delete process.env.KROUTER9_MAX_COMPRESSED_BYTES;
    delete process.env.KROUTER9_MAX_RESTORED_BYTES;
  });

  afterEach(() => {
    delete process.env.KROUTER9_MAX_COMPRESSED_BYTES;
    delete process.env.KROUTER9_MAX_RESTORED_BYTES;
  });

  it("exports gzip by default with application/gzip and a dated .json.gz filename", async () => {
    const res = await route.GET(getRequest({ "x-9r-password": "pw" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/gzip");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="krouter9-backup-\d{14}\.json\.gz"$/);

    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes[0]).toBe(0x1f);
    expect(bytes[1]).toBe(0x8b);
    expect(res.headers.get("content-length")).toBe(String(bytes.length));
    expect(JSON.parse(zlib.gunzipSync(bytes).toString("utf8"))).toEqual(state.exported);
  });

  it("keeps plain JSON working when explicitly requested", async () => {
    const res = await route.GET(getRequest({ "x-9r-password": "pw", "accept": "application/json" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual(state.exported);

    const queryRes = await route.GET(
      new Request("http://localhost/api/settings/database?format=json", { headers: { "x-9r-password": "pw" } })
    );
    expect(queryRes.headers.get("content-type")).toContain("application/json");
    expect(await queryRes.json()).toEqual(state.exported);
  });

  it("rejects a gzipped backup when auth exists only inside the archive (401 before decompress)", async () => {
    const archive = zlib.gzipSync(Buffer.from(JSON.stringify({
      settings: { imported: true },
      password: "pw",
    })));
    const res = await route.POST(postRequest(archive, { "content-type": "application/gzip" }));
    expect(res.status).toBe(401);
    expect(state.imported).toHaveLength(0);
  });

  it("restores a gzipped backup with the password supplied by header", async () => {
    const archive = zlib.gzipSync(Buffer.from(JSON.stringify({ settings: { fromHeader: true } })));
    const res = await route.POST(postRequest(archive, { "x-9r-password": "pw" }));
    expect(res.status).toBe(200);
    expect(state.imported).toEqual([{ settings: { fromHeader: true } }]);
  });

  it("keeps plain JSON restore working", async () => {
    const res = await route.POST(postRequest(JSON.stringify({ settings: { plain: true }, password: "pw" })));
    expect(res.status).toBe(200);
    expect(state.imported).toEqual([{ settings: { plain: true } }]);
  });

  it("rejects a corrupt gzip upload with a 400 and imports nothing", async () => {
    state.passwordOk = true;
    const res = await route.POST(postRequest(Buffer.from([0x1f, 0x8b, 0x00, 0x01, 0x02]), {
      "content-type": "application/gzip",
      "x-9r-password": "pw",
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/decompress/i);
    expect(state.imported).toHaveLength(0);
  });

  it("checks password before decompressing a corrupt gzip upload", async () => {
    state.passwordOk = true;
    const wrongHeader = await route.POST(postRequest(Buffer.from([0x1f, 0x8b, 0x00, 0x01, 0x02]), {
      "content-type": "application/gzip",
      "x-9r-password": "wrong",
    }));
    expect(wrongHeader.status).toBe(401);
    const noAuth = await route.POST(postRequest(Buffer.from([0x1f, 0x8b, 0x00, 0x01, 0x02]), {
      "content-type": "application/gzip",
    }));
    expect(noAuth.status).toBe(401);
    expect(state.imported).toHaveLength(0);
  });

  it("caps the compressed upload body with 413 before buffering", async () => {
    process.env.KROUTER9_MAX_COMPRESSED_BYTES = "64";
    const res = await route.POST(postRequest(Buffer.alloc(100, 0x41), {
      "x-9r-password": "pw",
    }));
    expect(res.status).toBe(413);
    expect(state.imported).toHaveLength(0);
  });

  it("rejects a gzip upload that expands past the bound", async () => {
    const archive = zlib.gzipSync(Buffer.from("x".repeat(4096)));
    await expect(transfer.decompressIfGzip(archive, { maxBytes: 1024 }))
      .rejects.toThrow(/expands beyond/i);
  });

  it("rejects a small gzip bomb over the restored limit with 413", async () => {
    process.env.KROUTER9_MAX_RESTORED_BYTES = "1024";
    const archive = zlib.gzipSync(Buffer.from("x".repeat(4096)));
    const res = await route.POST(postRequest(archive, {
      "content-type": "application/gzip",
      "x-9r-password": "pw",
    }));
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.error).toMatch(/expands beyond/i);
    expect(state.imported).toHaveLength(0);
  });

  it("leaves non-gzip bytes untouched and formats the 14-digit UTC stamp", () => {
    const plain = Buffer.from('{"settings":{}}', "utf8");
    expect(transfer.decompressIfGzip(plain)).toBe(plain);
    expect(transfer.exportFilename(Date.UTC(2026, 9, 5, 14, 52, 3))).toBe("krouter9-backup-20261005145203.json.gz");
  });

  it("requires a dashboard session for non-CLI export/import even with a valid password", async () => {
    state.sessionOk = false;
    const exportRes = await route.GET(getRequest({ "x-9r-password": "pw" }));
    expect(exportRes.status).toBe(401);
    expect(await exportRes.json()).toEqual({ error: "Unauthorized" });

    const importRes = await route.POST(postRequest(JSON.stringify({ settings: { plain: true }, password: "pw" })));
    expect(importRes.status).toBe(401);
    expect(state.imported).toHaveLength(0);

    // The CLI token remains sufficient without a browser session.
    const cli = await route.GET(getRequest({ "x-9r-cli-token": "cli-secret-token" }));
    expect(cli.status).toBe(200);
  });

  it("still enforces dashboard password auth (401) and validates CLI tokens", async () => {
    state.passwordOk = false;
    const denied = await route.GET(getRequest({ "x-9r-password": "wrong" }));
    expect(denied.status).toBe(401);
    const forged = await route.GET(getRequest({ "x-9r-cli-token": "trusted" }));
    expect(forged.status).toBe(401);

    state.passwordOk = true;
    const wrongTokenWithPassword = await route.GET(
      getRequest({ "x-9r-cli-token": "trusted", "x-9r-password": "pw" })
    );
    expect(wrongTokenWithPassword.status).toBe(200);
    const cli = await route.GET(getRequest({ "x-9r-cli-token": "cli-secret-token" }));
    expect(cli.status).toBe(200);
  });

  it("valid CLI token restores gzip without password; forged token requires password", async () => {
    const archive = zlib.gzipSync(Buffer.from(JSON.stringify({ settings: { viaCli: true } })));
    const forged = await route.POST(postRequest(archive, {
      "content-type": "application/gzip",
      "x-9r-cli-token": "forged",
    }));
    expect(forged.status).toBe(401);

    const cli = await route.POST(postRequest(archive, {
      "content-type": "application/gzip",
      "x-9r-cli-token": "cli-secret-token",
    }));
    expect(cli.status).toBe(200);
    expect(state.imported).toEqual([{ settings: { viaCli: true } }]);
  });
});
