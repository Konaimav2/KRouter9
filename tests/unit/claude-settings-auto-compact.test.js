// Claude Code grew CLAUDE_CODE_AUTO_COMPACT_WINDOW — the token threshold that triggers
// auto-compact. The old CLAUDE_CODE_MAX_CONTEXT_TOKENS key is gone from the card, and a
// stale value left in settings.json must not survive an Apply with "Default" selected.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

let home, prevHome, route, settingsPath;
const post = (body) =>
  route.POST(new Request("http://x/api/cli-tools/claude-settings", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }));
const onDisk = () => JSON.parse(fs.readFileSync(settingsPath, "utf8"));

beforeEach(async () => {
  prevHome = process.env.HOME;
  home = fs.mkdtempSync(path.join(os.tmpdir(), "acw-"));
  process.env.HOME = home;
  fs.mkdirSync(path.join(home, ".claude"));
  settingsPath = path.join(home, ".claude", "settings.json");
  fs.writeFileSync(settingsPath, JSON.stringify({
    theme: "dark",
    env: {
      ANTHROPIC_BASE_URL: "http://localhost:20128/v1",
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: "198000",
      CLAUDE_CODE_MAX_CONTEXT_TOKENS: "998000",
    },
  }));
  route = await import("@/app/api/cli-tools/claude-settings/route.js");
});
afterEach(() => {
  process.env.HOME = prevHome;
  fs.rmSync(home, { recursive: true, force: true });
});

const env = () => onDisk().env;

describe("claude-settings POST — auto-compact window", () => {
  it("writes a chosen window", async () => {
    await post({ env: { ANTHROPIC_BASE_URL: "http://localhost:20128/v1" }, autoCompactWindow: "698000" });
    expect(env().CLAUDE_CODE_AUTO_COMPACT_WINDOW).toBe("698000");
  });

  it("removes the key on Default (empty string)", async () => {
    await post({ env: { ANTHROPIC_BASE_URL: "http://localhost:20128/v1" }, autoCompactWindow: "" });
    expect(env()).not.toHaveProperty("CLAUDE_CODE_AUTO_COMPACT_WINDOW");
  });

  it("removes the key when the field is absent entirely", async () => {
    await post({ env: { ANTHROPIC_BASE_URL: "http://localhost:20128/v1" } });
    expect(env()).not.toHaveProperty("CLAUDE_CODE_AUTO_COMPACT_WINDOW");
  });

  it("drops the retired context-window key on Apply", async () => {
    await post({ env: { ANTHROPIC_BASE_URL: "http://localhost:20128/v1" }, autoCompactWindow: "" });
    expect(env()).not.toHaveProperty("CLAUDE_CODE_MAX_CONTEXT_TOKENS");
  });

  it("keeps the rest of the env and the rest of the file", async () => {
    await post({ env: { ANTHROPIC_BASE_URL: "http://localhost:20128/v1" }, autoCompactWindow: "298000" });
    expect(env().ANTHROPIC_BASE_URL).toBe("http://localhost:20128/v1");
    expect(onDisk().theme).toBe("dark");
  });

  it("accepts a numeric value and stores it as a string", async () => {
    await post({ env: {}, autoCompactWindow: 298000 });
    expect(env().CLAUDE_CODE_AUTO_COMPACT_WINDOW).toBe("298000");
  });
});
