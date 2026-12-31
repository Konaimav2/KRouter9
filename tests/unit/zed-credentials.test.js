// m7: Zed credential helper — PowerShell target is passed via env (no command
// interpolation) and better-sqlite3 is loaded via createRequire (no-spawn path).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const calls = [];
const execFileMock = vi.fn((cmd, args, opts, cb) => {
  calls.push({ cmd, args, opts });
  if (cmd === "powershell.exe") {
    cb(null, { stdout: "user-123\nsecret-token\n", stderr: "" });
    return;
  }
  cb(new Error("unexpected spawn"));
});

vi.mock("child_process", () => ({
  execFile: (...args) => execFileMock(...args),
}));

const {
  buildWindowsCredentialScript,
  queryKvStore,
  ZED_WIN_TARGET_ENV,
  __test__,
} = await import("../../src/lib/oauth/utils/zedCredentials.js");

let tmp;
afterAll(() => {
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

beforeEach(() => {
  calls.length = 0;
  execFileMock.mockClear();
});

describe("zedCredentials Windows PowerShell hardening (m7)", () => {
  it("builds a static script that reads the target from an environment variable", () => {
    const script = buildWindowsCredentialScript();
    expect(script).toContain(`$env:${ZED_WIN_TARGET_ENV}`);
    expect(script).toContain("[ZedCred]::Read($env:KR9_ZED_CREDENTIAL_TARGET)");
    expect(script).not.toContain("${");
    expect(buildWindowsCredentialScript()).toBe(script);
  });

  it("passes a malicious credentials_url via env and never interpolates it into the script", async () => {
    const maliciousUrl = `https://evil.test/$(Write-Output PWNED)"; Write-Output PWNED #`;
    const result = await __test__.readWindowsCredentials(maliciousUrl);

    expect(result).toEqual({ userId: "user-123", accessToken: "secret-token" });
    expect(calls).toHaveLength(1);
    const { cmd, args, opts } = calls[0];
    expect(cmd).toBe("powershell.exe");
    const script = args[args.length - 1];
    expect(args).toContain("-Command");
    expect(script).not.toContain("PWNED");
    expect(script).not.toContain("evil.test");
    expect(script).not.toContain("$(");
    expect(opts.env[ZED_WIN_TARGET_ENV]).toBe(`zed:url=${maliciousUrl}`);
  });

  it("parses Windows credential output and missing-entry exit codes", async () => {
    const ok = await __test__.readWindowsCredentials("https://zed.dev");
    expect(ok.userId).toBe("user-123");
    expect(ok.accessToken).toBe("secret-token");

    execFileMock.mockImplementationOnce((cmd, args, opts, cb) => {
      const err = new Error("not found");
      err.code = 2;
      cb(err);
    });
    const missing = await __test__.readWindowsCredentials("https://zed.dev");
    expect(missing.error).toMatch(/not found in Windows Credential Manager/i);
  });
});

describe("zedCredentials sqlite no-spawn path (m7)", () => {
  it("reads kv_store via better-sqlite3 without spawning sqlite3", async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kr9-zed-"));
    const dbPath = path.join(tmp, "db.sqlite");
    const Database = (await import("better-sqlite3")).default;
    const db = new Database(dbPath);
    try {
      db.exec("CREATE TABLE kv_store (key TEXT, value TEXT)");
      db.prepare("INSERT INTO kv_store (key, value) VALUES (?, ?)").run("system_id", "sys-abc");
    } finally {
      db.close();
    }

    const value = await queryKvStore(dbPath, "system_id");
    expect(value).toBe("sys-abc");
    expect(calls).toHaveLength(0);
  });

  it("returns null for a missing sqlite db without throwing", async () => {
    const value = await queryKvStore(path.join(os.tmpdir(), "does-not-exist-kr9-zed.sqlite"), "system_id");
    expect(value).toBeNull();
  });
});
