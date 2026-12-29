import { describe, expect, it } from "vitest";
import {
  normalizeGenerationParams,
  readAssistantReasoning,
  updateMessageContent,
  removeMessageFromList,
  buildRegeneratePrefix,
  findPreviousUserMessage,
  filterPlaygroundSessions,
  lastUserMessageText,
} from "@/shared/utils/playgroundChat.js";

describe("playground chat helpers", () => {
  it("validates generation parameters", () => {
    expect(normalizeGenerationParams({ temperature: "0.7", top_p: "0.9", max_tokens: "1024" })).toEqual({ temperature: 0.7, top_p: 0.9, max_tokens: 1024 });
    expect(normalizeGenerationParams({ temperature: "3", top_p: "-0.1", max_tokens: "0" })).toEqual({});
    expect(normalizeGenerationParams({ temperature: "", top_p: "abc", max_tokens: "12.9" })).toEqual({ max_tokens: 12 });
  });

  it("extracts reasoning deltas from common provider chunk shapes", () => {
    expect(readAssistantReasoning({ choices: [{ delta: { reasoning_content: "step " } }] })).toBe("step ");
    expect(readAssistantReasoning({ choices: [{ delta: { reasoning: "more" } }] })).toBe("more");
    expect(readAssistantReasoning({ output: { reasoning: "out" } })).toBe("out");
    expect(readAssistantReasoning({ choices: [{ delta: { content: "answer" } }] })).toBe("");
  });

  it("builds message edit/delete/regenerate prefixes", () => {
    const messages = [
      { id: "u1", role: "user", content: "hi" },
      { id: "a1", role: "assistant", content: "hello" },
      { id: "u2", role: "user", content: "again" },
      { id: "a2", role: "assistant", content: "sure" },
    ];
    expect(updateMessageContent(messages, "u1", "edited")[0].content).toBe("edited");
    expect(removeMessageFromList(messages, "a1").map((m) => m.id)).toEqual(["u1", "u2", "a2"]);
    expect(buildRegeneratePrefix(messages, "a2").map((m) => m.id)).toEqual(["u1", "a1", "u2"]);
    expect(buildRegeneratePrefix(messages, "u2").map((m) => m.id)).toEqual(["u1", "a1", "u2"]);
    expect(buildRegeneratePrefix(messages, "missing")).toBeNull();
    expect(findPreviousUserMessage(messages, 3)?.id).toBe("u2");
    expect(lastUserMessageText(messages)).toBe("again");
  });

  it("filters sessions by title, model and message content", () => {
    const sessions = [
      { id: "s1", title: "Alpha", modelName: "GPT-6", messages: [{ content: "hello world" }] },
      { id: "s2", title: "Beta", modelName: "Claude", messages: [{ content: "needle" }] },
    ];
    expect(filterPlaygroundSessions(sessions, "alpha").map((s) => s.id)).toEqual(["s1"]);
    expect(filterPlaygroundSessions(sessions, "claude").map((s) => s.id)).toEqual(["s2"]);
    expect(filterPlaygroundSessions(sessions, "needle").map((s) => s.id)).toEqual(["s2"]);
    expect(filterPlaygroundSessions(sessions, "  ").map((s) => s.id)).toEqual(["s1", "s2"]);
  });
});
