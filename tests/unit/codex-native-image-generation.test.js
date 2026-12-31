// Ported from upstream 85c91c4e4 tests/unit/codex-native-image-generation.test.js.
// The upstream "native Codex OAuth image generation" block (783c9325f, POST
// /codex/images/generations) is intentionally not ported: this fork only ships the
// native edits path (24515ea5e) and keeps Responses for generation.
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleImageGenerationCore } from "../../open-sse/handlers/imageGenerationCore.js";

const imageModels = ["gpt-image-1.5", "gpt-image-2", "gpt-image-2.5", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst"];
const image = { created: 123, data: [{ b64_json: "aW1hZ2U=" }] };
const credentials = {
  accessToken: "test-oauth-token",
  apiKey: "unused-platform-key",
  providerSpecificData: { chatgptAccountId: "test-account" },
};
const jsonResponse = (data = image) => Response.json(data);
const request = (overrides = {}) => ({
  modelInfo: { provider: "codex", model: "gpt-image-2.5" },
  body: { prompt: "A cute cat wearing a hat", output_format: "PNG" },
  credentials: structuredClone(credentials),
  ...overrides,
});
const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("legacy Codex image Responses compatibility", () => {
  it.each([
    { n: 2 },
    { size: "1024x1024" },
    { output_format: "webp" },
    { output_format: "jpeg" },
    { output_compression: 80 },
    { background: "transparent" },
    { quality: "xhigh" },
    { quality: "max" },
  ])("keeps requests outside the verified native output scope on Responses: %o", async (controls) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      sse("response.output_item.done", { item: { type: "image_generation_call", result: "aW1hZ2U=" } }),
      { headers: { "content-type": "text/event-stream" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({ body: { prompt: "cat", ...controls } }));
    expect(result.success).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://chatgpt.com/backend-api/codex/responses");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toHaveProperty("tools");
  });

  it.each([...imageModels, "gpt-image-2.6-flare", "gpt-image-2.6-sunburst"])("sends %s reference-image edits to the native Images edits endpoint", async (model) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse());
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({
      modelInfo: { provider: "codex", model },
      body: { prompt: "Edit this image", images: ["data:image/png;base64,cmVm", "Zm9v"], size: "auto" },
    }));
    expect(result.success).toBe(true);
    expect(await result.response.json()).toEqual(image);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://chatgpt.com/backend-api/codex/images/edits");
    expect(options.headers.accept).toBe("application/json");
    expect(JSON.parse(options.body)).toEqual({
      model,
      prompt: "Edit this image",
      images: [{ image_url: "data:image/png;base64,cmVm" }, { image_url: "data:image/png;base64,Zm9v" }],
      n: 1,
      size: "auto",
      quality: "auto",
      background: "auto",
    });
  });

  it("sends a single image reference to the native edits endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse());
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({ body: { prompt: "Edit this image", image: "data:image/png;base64,cmVm" } }));
    expect(result.success).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://chatgpt.com/backend-api/codex/images/edits");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).images).toEqual([{ image_url: "data:image/png;base64,cmVm" }]);
  });

  it.each([
    { n: 2 },
    { size: "1024x1024" },
    { output_format: "webp" },
  ])("keeps reference-image requests outside the native output scope on Responses: %o", async (controls) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      sse("response.output_item.done", { item: { type: "image_generation_call", result: "aW1hZ2U=" } }),
      { headers: { "content-type": "text/event-stream" } },
    ));
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({ body: { prompt: "Edit this image", image: "data:image/png;base64,cmVm", ...controls } }));
    expect(result.success).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://chatgpt.com/backend-api/codex/responses");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).input[0].content).toContainEqual({ type: "input_image", image_url: "data:image/png;base64,cmVm", detail: "high" });
  });

  it.each(["error", "response.failed"])("preserves the observed %s instead of guessing a paid plan is missing", async (event) => {
    const error = { type: "image_generation_user_error", code: "invalid_value", message: "Complexity 'medium' is not supported for this image model.", param: "complexity" };
    const data = event === "error" ? { error } : { response: { error } };
    let cancelled = false;
    const upstream = new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode(sse(event, data))); },
      cancel() { cancelled = true; },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(upstream, { headers: { "content-type": "text/event-stream" } })));
    const onRequestSuccess = vi.fn();
    const result = await handleImageGenerationCore(request({
      body: { prompt: "Edit this image", image: "data:image/png;base64,cmVm", size: "1024x1024" },
      streamToClient: true,
      onRequestSuccess,
    }));
    const output = await result.response.text();
    expect(output).toContain(sse("error", { message: error.message, code: error.code, type: error.type, param: error.param }));
    expect(output).not.toContain("paid ChatGPT plan required");
    expect(onRequestSuccess).not.toHaveBeenCalled();
    expect(cancelled).toBe(true);
  });

  it("accepts a final image included only in response.completed output", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(sse("response.completed", {
      response: { output: [{ type: "image_generation_call", result: "aW1hZ2U=" }] },
    }))));
    const result = await handleImageGenerationCore(request({ modelInfo: { provider: "codex", model: "gpt-6-sol-image" } }));
    expect(result.success).toBe(true);
    expect((await result.response.json()).data).toEqual(image.data);
  });

  const hostRejected = () => Response.json({
    detail: "The 'gpt-6-sol' model is not supported when using Codex with a ChatGPT account.",
    error: { type: "invalid_request_error", code: "model_not_found" },
  }, { status: 400 });
  const imageStream = () => new Response(
    sse("response.output_item.done", { item: { type: "image_generation_call", result: "aW1hZ2U=" } }),
    { headers: { "content-type": "text/event-stream" } },
  );

  it("retries once on the fallback host model when the account rejects gpt-6-sol", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(hostRejected()).mockResolvedValueOnce(imageStream());
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({ body: { prompt: "cat", size: "1024x1024" } }));
    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, second] = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(first.model).toBe("gpt-6-sol");
    expect(second.model).toBe("gpt-5.6-terra");
    expect(second.tools[0].model).toBe("gpt-image-2.5");
  });

  it("does not swap the host of a *-image model requested by name", async () => {
    const fetchMock = vi.fn().mockResolvedValue(hostRejected());
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({ modelInfo: { provider: "codex", model: "gpt-6-sol-image" } }));
    expect(result.success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry other upstream 400s", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ detail: "Invalid size." }, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await handleImageGenerationCore(request({ body: { prompt: "cat", size: "1024x1024" } }));
    expect(result.success).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
