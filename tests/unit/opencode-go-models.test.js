import { describe, expect, it } from "vitest";
import { PROVIDER_MODELS, getModelSupportedFormats, getModelTargetFormat } from "../../open-sse/config/providerModels.js";
import { PROVIDERS } from "../../open-sse/config/providers.js";
import { resolveTransport } from "../../open-sse/services/provider.js";

// Chat-only models (no /messages, no /responses support on opencode-go)
const CHAT_ONLY = ["glm-5.3", "glm-5.2", "glm-5.1", "kimi-k2.7-code", "kimi-k2.6", "kimi-k3", "kimi-k3.1-pro",
  "deepseek-flash", "longcat-2.0", "mimo-v2.5", "mimo-v2.5-pro", "hy4-preview", "hy3"];
// Models that also expose the Anthropic /messages endpoint
const CLAUDE_CAPABLE = ["minimax-m3", "minimax-m2.7", "minimax-m2.5",
  "qwen3.8-max", "qwen3.8-flash", "qwen3.7-max", "qwen3.7-plus", "qwen3.6-plus"];
// Models that also expose the OpenAI /responses endpoint
const RESPONSES_CAPABLE = ["deepseek-v4-pro", "deepseek-v4-flash"];
// Served from /messages only — /chat/completions answers ModelProtocolUnsupported,
// so every other client wire has to translate through the declared claude target.
const CLAUDE_ONLY = ["claude-haiku-5-5"];

// Mirror of chatCore's per-model transport guard: use the sourceFormat-matched
// transport only when the model declares support for that sourceFormat.
function pickTransport(provider, sourceFormat, alias, model) {
  const supported = getModelSupportedFormats(alias, model);
  const rt = resolveTransport(provider, sourceFormat);
  return supported?.includes(sourceFormat) ? rt : null;
}

describe("OpenCode Go model catalog", () => {
  it("matches the documented model IDs", () => {
    const ids = (PROVIDER_MODELS["opencode-go"] || []).map((m) => m.id);
    expect(ids).toEqual([
      "deepseek-flash",
      "glm-5.3-flash", "glm-5.3", "glm-5.2", "glm-5.1", "kimi-k2.7-code", "kimi-k2.6", "kimi-k3", "kimi-k3.1-pro",
      "deepseek-v4-pro", "deepseek-v4-flash", "deepseek-v4-flash-vision-exp",
      "longcat-2.0", "mimo-v2.5", "mimo-v2.5-pro",
      "minimax-m3", "minimax-m2.7", "minimax-m2.5",
      "qwen3.8-max", "qwen3.8-flash", "qwen3.7-max", "qwen3.7-plus", "qwen3.6-plus",
      "hy4-preview", "hy3",
      "claude-haiku-5-5",
      "grok-4.6", "gpt-5.6-luna",
      "muse-spark-1.2-contributor", "muse-spark-1.3-contributor",
    ]);
  });
});

// A trailing "(level)" is a 9router thinking override; the catalog lookup must strip it
// before matching, or a thinking variant loses its per-model transport. These ids exist in
// this tree, so the behaviour has executing coverage.
describe("OpenCode Go thinking-suffix model lookup", () => {
  it("resolves a suffixed id to its catalog entry and keeps the declared formats", () => {
    expect(getModelSupportedFormats("opencode-go", "deepseek-v4-flash(high)")).toEqual(["openai", "claude", "openai-responses"]);
    expect(getModelSupportedFormats("opencode-go", "minimax-m3(max)")).toEqual(["openai", "claude"]);
    // Target format comes from a declared targetFormat, as on the /messages-only and
    // responses-only rows; a multi-format row stays null (the source format decides).
    expect(getModelTargetFormat("opencode-go", "claude-haiku-5-5(high)")).toBe("claude");
    expect(getModelTargetFormat("opencode-go", "muse-spark-1.2-contributor(xhigh)")).toBe("openai-responses");
    expect(getModelTargetFormat("opencode-go", "deepseek-v4-flash(high)")).toBeNull();
  });

  it("leaves a bare id and an unknown id alone", () => {
    expect(getModelSupportedFormats("opencode-go", "minimax-m3")).toEqual(["openai", "claude"]);
    expect(getModelSupportedFormats("opencode-go", "no-such-model-xyz(high)")).toBeNull();
  });
});

describe("OpenCode Go thinking-suffix lookup for Responses-only ids", () => {
  it("preserves Responses routing for gpt-5.6-luna thinking variants", () => {
    expect(getModelSupportedFormats("opencode-go", "gpt-5.6-luna(high)")).toEqual(["openai-responses"]);
    expect(getModelTargetFormat("opencode-go", "gpt-5.6-luna(high)")).toBe("openai-responses");
  });

  it("preserves Responses routing for grok-4.6 thinking variants", () => {
    expect(getModelSupportedFormats("opencode-go", "grok-4.6(high)")).toEqual(["openai-responses"]);
    expect(getModelTargetFormat("opencode-go", "grok-4.6(high)")).toBe("openai-responses");
  });
});

describe("OpenCode Go per-model supportedFormats", () => {
  it("declares [openai, claude] for MiniMax + Qwen models", () => {
    for (const m of CLAUDE_CAPABLE) {
      expect(getModelSupportedFormats("opencode-go", m)).toEqual(["openai", "claude"]);
    }
  });

  it("declares [openai, claude, openai-responses] for DeepSeek models", () => {
    for (const m of RESPONSES_CAPABLE) {
      expect(getModelSupportedFormats("opencode-go", m)).toEqual(["openai", "claude", "openai-responses"]);
    }
  });

  it("declares [openai] only for chat-only models (GLM/Kimi/MiMo) → guards /messages routing", () => {
    for (const m of CHAT_ONLY) {
      expect(getModelSupportedFormats("opencode-go", m)).toEqual(["openai"]);
    }
  });

  it("declares [claude] only for /messages-only models (claude-haiku-5-5)", () => {
    for (const m of CLAUDE_ONLY) {
      expect(getModelSupportedFormats("opencode-go", m)).toEqual(["claude"]);
      expect(getModelTargetFormat("opencode-go", m)).toBe("claude");
    }
  });
});

describe("OpenCode Go multi-endpoint transports", () => {
  it("declares openai / claude / openai-responses transports", () => {
    const formats = (PROVIDERS["opencode-go"].transports || []).map((t) => t.format);
    expect(formats).toEqual(["openai", "claude", "openai-responses"]);
  });

  it("resolveTransport picks the endpoint matching the client sourceFormat", () => {
    expect(resolveTransport("opencode-go", "claude").baseUrl).toBe("https://opencode.ai/inference/go/anthropic/v1/messages");
    expect(resolveTransport("opencode-go", "openai-responses").baseUrl).toBe("https://opencode.ai/inference/go/openai/v1/responses");
    expect(resolveTransport("opencode-go", "openai").baseUrl).toBe("https://opencode.ai/inference/go/openai/v1/chat/completions");
  });

  it("uses x-api-key + anthropicVersion on the claude transport", () => {
    const t = resolveTransport("opencode-go", "claude");
    expect(t.auth.header).toBe("x-api-key");
    expect(t.auth.anthropicVersion).toBe(true);
  });
});

describe("OpenCode Go per-model transport guard (chatCore logic)", () => {
  it("pins /messages-only models to /messages for the claude wire", () => {
    for (const m of CLAUDE_ONLY) {
      expect(pickTransport("opencode-go", "claude", "opencode-go", m)?.baseUrl).toBe("https://opencode.ai/inference/go/anthropic/v1/messages");
    }
  });

  it("routes MiniMax/Qwen + claude-format client to /messages", () => {
    for (const m of CLAUDE_CAPABLE) {
      expect(pickTransport("opencode-go", "claude", "opencode-go", m)?.baseUrl).toBe("https://opencode.ai/inference/go/anthropic/v1/messages");
    }
  });

  it("does NOT route chat-only models to /messages on a claude-format request", () => {
    for (const m of CHAT_ONLY) {
      expect(pickTransport("opencode-go", "claude", "opencode-go", m)).toBeNull();
    }
  });

  it("routes DeepSeek + responses-format client to /responses", () => {
    for (const m of RESPONSES_CAPABLE) {
      expect(pickTransport("opencode-go", "openai-responses", "opencode-go", m)?.baseUrl).toBe("https://opencode.ai/inference/go/openai/v1/responses");
    }
  });

  it("routes Muse Spark (responses-only) to /responses, never to /messages", () => {
    for (const m of ["muse-spark-1.2-contributor", "muse-spark-1.3-contributor", "grok-4.6", "gpt-5.6-luna"]) {
      expect(getModelSupportedFormats("opencode-go", m)).toEqual(["openai-responses"]);
      expect(pickTransport("opencode-go", "openai-responses", "opencode-go", m)?.baseUrl).toBe("https://opencode.ai/inference/go/openai/v1/responses");
      expect(pickTransport("opencode-go", "claude", "opencode-go", m)).toBeNull();
      expect(pickTransport("opencode-go", "openai", "opencode-go", m)).toBeNull();
    }
  });

  it("does NOT route MiniMax (no responses support) to /responses", () => {
    for (const m of CLAUDE_CAPABLE) {
      expect(pickTransport("opencode-go", "openai-responses", "opencode-go", m)).toBeNull();
    }
  });
});
