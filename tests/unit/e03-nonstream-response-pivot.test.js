import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
}));

const { FORMATS } = await import("../../open-sse/translator/formats.js");
const { translateNonStreamingResponse } = await import("../../open-sse/handlers/chatCore/nonStreamingHandler.js");

const GEMINI_TEXT = {
  candidates: [{ content: { role: "model", parts: [{ text: "hi" }] }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 },
  modelVersion: "gemini-x",
};

const GEMINI_TOOL = {
  candidates: [{
    content: { role: "model", parts: [{ functionCall: { name: "lookup", args: { code: "A" } } }] },
    finishReason: "STOP",
  }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12 },
  modelVersion: "gemini-x",
};

const CLAUDE_TEXT = {
  id: "msg_1", type: "message", role: "assistant", model: "claude-x",
  content: [{ type: "text", text: "hi" }], stop_reason: "end_turn",
  usage: { input_tokens: 10, output_tokens: 2 },
};

const CLAUDE_TOOL = {
  id: "msg_2", type: "message", role: "assistant", model: "claude-x",
  content: [{ type: "tool_use", id: "toolu_1", name: "lookup", input: { code: "A" } }],
  stop_reason: "tool_use",
  usage: { input_tokens: 10, output_tokens: 2 },
};

const RESPONSES_TEXT = {
  id: "resp_1",
  object: "response",
  created_at: 1700000000,
  model: "resp-x",
  status: "completed",
  output: [{
    type: "message",
    role: "assistant",
    content: [{ type: "output_text", text: "hi", annotations: [] }],
  }],
  usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 },
};

const RESPONSES_TOOL = {
  id: "resp_2",
  object: "response",
  created_at: 1700000000,
  model: "resp-x",
  status: "completed",
  output: [{ type: "function_call", call_id: "call_1", name: "lookup", arguments: '{"code":"A"}' }],
  usage: { input_tokens: 10, output_tokens: 2, total_tokens: 12 },
};

const CHAT_TOOL = {
  id: "chatcmpl-1",
  object: "chat.completion",
  created: 1700000000,
  model: "chat-x",
  choices: [{
    index: 0,
    message: {
      role: "assistant",
      content: null,
      tool_calls: [{ id: "call_1", type: "function", function: { name: "lookup", arguments: '{"code":"A"}' } }],
    },
    finish_reason: "tool_calls",
  }],
  usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 },
};

describe("E03 non-streaming response pivot: target -> OpenAI -> client format", () => {
  it("claude client + gemini provider returns an Anthropic message, including tool_use", () => {
    const textOut = translateNonStreamingResponse(GEMINI_TEXT, FORMATS.GEMINI, FORMATS.CLAUDE);
    expect(textOut.type).toBe("message");
    expect(textOut.choices).toBeUndefined();
    expect(textOut.content).toEqual([{ type: "text", text: "hi" }]);
    expect(textOut.stop_reason).toBe("end_turn");
    expect(textOut.usage).toEqual({ input_tokens: 10, output_tokens: 2 });

    const toolOut = translateNonStreamingResponse(GEMINI_TOOL, FORMATS.GEMINI, FORMATS.CLAUDE);
    expect(toolOut.type).toBe("message");
    expect(toolOut.choices).toBeUndefined();
    expect(toolOut.content).toEqual([
      { type: "tool_use", id: expect.any(String), name: "lookup", input: { code: "A" } },
    ]);
    expect(toolOut.stop_reason).toBe("tool_use");
  });

  it("claude client + enveloped vertex body maps finishReason MAX_TOKENS to max_tokens", () => {
    const out = translateNonStreamingResponse(
      { response: { ...GEMINI_TEXT, candidates: [{ content: { role: "model", parts: [{ text: "cut" }] }, finishReason: "MAX_TOKENS" }] } },
      FORMATS.VERTEX,
      FORMATS.CLAUDE,
    );
    expect(out.type).toBe("message");
    expect(out.content).toEqual([{ type: "text", text: "cut" }]);
    expect(out.stop_reason).toBe("max_tokens");
  });

  it("responses client + claude provider returns a Responses object, not chat.completion", () => {
    const textOut = translateNonStreamingResponse(CLAUDE_TEXT, FORMATS.CLAUDE, FORMATS.OPENAI_RESPONSES);
    expect(textOut.object).toBe("response");
    expect(textOut.choices).toBeUndefined();
    expect(textOut.output).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: "message",
        content: [expect.objectContaining({ type: "output_text", text: "hi" })],
      }),
    ]));
    expect(textOut.usage).toMatchObject({ input_tokens: 10, output_tokens: 2 });

    const toolOut = translateNonStreamingResponse(CLAUDE_TOOL, FORMATS.CLAUDE, FORMATS.OPENAI_RESPONSES);
    expect(toolOut.object).toBe("response");
    expect(toolOut.choices).toBeUndefined();
    const fc = toolOut.output.find((item) => item.type === "function_call");
    expect(fc).toMatchObject({ call_id: "toolu_1", name: "lookup", arguments: '{"code":"A"}' });
    expect(toolOut.status).toBe("completed");
  });

  it("claude client + responses provider converts to an Anthropic message with tool_use", () => {
    const textOut = translateNonStreamingResponse(RESPONSES_TEXT, FORMATS.OPENAI_RESPONSES, FORMATS.CLAUDE);
    expect(textOut.type).toBe("message");
    expect(textOut.content).toEqual([{ type: "text", text: "hi" }]);
    expect(textOut.stop_reason).toBe("end_turn");

    const toolOut = translateNonStreamingResponse(RESPONSES_TOOL, FORMATS.OPENAI_RESPONSES, FORMATS.CLAUDE);
    expect(toolOut.type).toBe("message");
    expect(toolOut.choices).toBeUndefined();
    expect(toolOut.content).toEqual([
      { type: "tool_use", id: "call_1", name: "lookup", input: { code: "A" } },
    ]);
    expect(toolOut.stop_reason).toBe("tool_use");
  });

  it("responses client + gemini provider returns Responses output including function_call", () => {
    const textOut = translateNonStreamingResponse(GEMINI_TEXT, FORMATS.GEMINI, FORMATS.OPENAI_RESPONSES);
    expect(textOut.object).toBe("response");
    expect(textOut.choices).toBeUndefined();
    expect(textOut.output[0].content[0].text).toBe("hi");

    const toolOut = translateNonStreamingResponse(GEMINI_TOOL, FORMATS.GEMINI, FORMATS.OPENAI_RESPONSES);
    expect(toolOut.object).toBe("response");
    const fc = toolOut.output.find((item) => item.type === "function_call");
    expect(fc).toMatchObject({ name: "lookup", arguments: '{"code":"A"}' });
  });

  it("gemini client + claude provider returns Gemini candidates with functionCall", () => {
    const textOut = translateNonStreamingResponse(CLAUDE_TEXT, FORMATS.CLAUDE, FORMATS.GEMINI);
    expect(textOut.response.candidates[0].content.parts).toEqual([{ text: "hi" }]);
    expect(textOut.response.candidates[0].finishReason).toBe("STOP");
    expect(textOut.response.usageMetadata).toMatchObject({
      promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12,
    });

    const toolOut = translateNonStreamingResponse(CLAUDE_TOOL, FORMATS.CLAUDE, FORMATS.GEMINI);
    const candidate = toolOut.response.candidates[0];
    expect(candidate.content.parts).toEqual([{ functionCall: { name: "lookup", args: { code: "A" } } }]);
    expect(candidate.finishReason).toBe("STOP");
  });

  it("gemini client + openai provider returns Gemini candidates and maps finish_reason length", () => {
    const chat = {
      ...CHAT_TOOL,
      choices: [{ index: 0, message: { role: "assistant", content: "cut" }, finish_reason: "length" }],
    };
    const out = translateNonStreamingResponse(chat, FORMATS.OPENAI, FORMATS.GEMINI);
    expect(out.response.candidates[0].content.parts).toEqual([{ text: "cut" }]);
    expect(out.response.candidates[0].finishReason).toBe("MAX_TOKENS");
    expect(out.response.usageMetadata).toMatchObject({
      promptTokenCount: 10, candidatesTokenCount: 2, totalTokenCount: 12,
    });

    const toolOut = translateNonStreamingResponse(CHAT_TOOL, FORMATS.OPENAI, FORMATS.GEMINI);
    expect(toolOut.response.candidates[0].content.parts).toEqual([
      { functionCall: { name: "lookup", args: { code: "A" } } },
    ]);
    expect(toolOut.response.candidates[0].finishReason).toBe("STOP");
  });

  it("keeps OpenAI output for OpenAI clients behind Gemini and Responses providers", () => {
    const geminiToOpenAI = translateNonStreamingResponse(GEMINI_TOOL, FORMATS.GEMINI, FORMATS.OPENAI);
    expect(geminiToOpenAI.object).toBe("chat.completion");
    expect(geminiToOpenAI.choices[0].message.tool_calls[0].function.name).toBe("lookup");
    expect(geminiToOpenAI.choices[0].finish_reason).toBe("tool_calls");

    const responsesToOpenAI = translateNonStreamingResponse(RESPONSES_TEXT, FORMATS.OPENAI_RESPONSES, FORMATS.OPENAI);
    expect(responsesToOpenAI.choices[0].message.content).toBe("hi");
  });
});
