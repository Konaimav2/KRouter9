import { beforeEach, describe, expect, it, vi } from "vitest";
import zlib from "node:zlib";

const state = vi.hoisted(() => ({
  exported: { settings: { theme: "dark" }, apiKeys: [{ id: "k1", key: "sk-secret" }] },
  imported: [],
  settings: { outboundProxyEnabled: false },
  passwordOk: true,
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

  it("restores a gzipped JSON backup (password inside the archive)", async () => {
    const archive = zlib.gzipSync(Buffer.from(JSON.stringify({
      settings: { imported: true },
      password: "pw",
    })));
    const res = await route.POST(postRequest(archive, { "content-type": "application/gzip" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(state.imported).toEqual([{ settings: { imported: true } }]);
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
    const res = await route.POST(postRequest(Buffer.from([0x1f, 0x8b, 0x00, 0x01, 0x02]), {
      "content-type": "application/gzip",
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/decompress/i);
    expect(state.imported).toHaveLength(0);
  });

  it("rejects a gzip upload that expands past the bound", async () => {
    const archive = zlib.gzipSync(Buffer.from("x".repeat(4096)));
    expect(() => transfer.decompressIfGzip(archive, { maxBytes: 1024 }))
      .toThrow(/expands beyond/i);
  });

  it("leaves non-gzip bytes untouched and formats the 14-digit UTC stamp", () => {
    const plain = Buffer.from('{"settings":{}}', "utf8");
    expect(transfer.decompressIfGzip(plain)).toBe(plain);
    expect(transfer.exportFilename(Date.UTC(2026, 9, 5, 14, 52, 3))).toBe("krouter9-backup-20261005145203.json.gz");
  });

  it("still enforces dashboard password auth (401) and CLI token bypass", async () => {
    state.passwordOk = false;
    const denied = await route.GET(getRequest({ "x-9r-password": "wrong" }));
    expect(denied.status).toBe(401);
    const cli = await route.GET(getRequest({ "x-9r-cli-token": "trusted" }));
    expect(cli.status).toBe(200);
  });
});
