// Regression: DELETE handlers called getDb().prepare(...) where getDb() is async
// and adapters expose db.run(sql, params). All three paths always returned 500.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  NextResponse: {
    json: (body, init) =>
      new Response(JSON.stringify(body), {
        status: init?.status ?? 200,
        headers: { "content-type": "application/json", ...(init?.headers || {}) },
      }),
  },
}));

const origDir = process.env.DATA_DIR;
let tmp;
let db;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-delete-fix-"));
  process.env.DATA_DIR = tmp;
  delete global._dbAdapter;
  vi.resetModules();
  db = await import("@/lib/db/index.js");
  await db.initDb();
});

afterAll(() => {
  try { global._dbAdapter?.instance?.close?.(); } catch {}
  delete global._dbAdapter;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  if (origDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = origDir;
});

async function seedOtp(alias) {
  await db.insertAmmailOtp({
    address: `${alias}@example.test`,
    alias,
    domain: "example.test",
    sender: "sender@example.test",
    subject: "Your code",
    otpCode: "123456",
  });
  const all = await db.listAmmailOtps({ address: `${alias}@example.test` });
  return all[0].id;
}

describe("APP-08: ammail OTP delete handlers", () => {
  it("POST /api/automation/ammail/otps/[id] {action:delete} deletes the row", async () => {
    const id1 = await seedOtp("single-delete");
    const id2 = await seedOtp("keep-row");
    const { POST } = await import("../../src/app/api/automation/ammail/otps/[id]/route.js");
    const res = await POST(
      new Request(`http://localhost/api/automation/ammail/otps/${id1}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "delete" }),
      }),
      { params: Promise.resolve({ id: String(id1) }) }
    );
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.ok).toBe(true);
    expect(await db.getAmmailOtp(id1)).toBeFalsy();
    expect(await db.getAmmailOtp(id2)).toBeTruthy();
  });

  it("POST /api/automation/ammail {action:otps-delete-bulk} deletes multiple rows", async () => {
    const id1 = await seedOtp("bulk-a");
    const id2 = await seedOtp("bulk-b");
    const keep = await seedOtp("bulk-keep");
    const { POST } = await import("../../src/app/api/automation/ammail/route.js");
    const res = await POST(new Request("http://localhost/api/automation/ammail", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "otps-delete-bulk", ids: [id1, id2] }),
    }));
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.deleted).toBe(2);
    expect(await db.getAmmailOtp(id1)).toBeFalsy();
    expect(await db.getAmmailOtp(id2)).toBeFalsy();
    expect(await db.getAmmailOtp(keep)).toBeTruthy();
  });
});

describe("APP-08: prompts DELETE handler", () => {
  it("DELETE /api/prompts?id= deletes the template", async () => {
    const { POST, DELETE, GET } = await import("../../src/app/api/prompts/route.js");
    const created = await POST(new Request("http://localhost/api/prompts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "to-delete", content: "hello" }),
    }));
    const createdBody = await created.json();
    expect(created.status).toBe(201);
    const id = createdBody.template.id;

    const res = await DELETE(new Request(`http://localhost/api/prompts?id=${id}`, { method: "DELETE" }));
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.ok).toBe(true);

    const listRes = await GET();
    const list = await listRes.json();
    expect(list.templates.some((t) => t.id === id)).toBe(false);
  });

  it("DELETE /api/prompts without id returns 400", async () => {
    const { DELETE } = await import("../../src/app/api/prompts/route.js");
    const res = await DELETE(new Request("http://localhost/api/prompts", { method: "DELETE" }));
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error).toContain("id required");
  });
});
