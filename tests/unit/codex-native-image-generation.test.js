import { afterEach, describe, expect, it, vi } from "vitest";
import { handleImageGenerationCore } from "../../open-sse/handlers/imageGenerationCore.js";

const image = { created: 123, data: [{ b64_json: "aW1hZ2U=" }] };
const credentials = {
  accessToken: "test-oauth-token",
  apiKey: "unused-platform-key",
  providerSpecificData: { chatgptAccountId: "test-account" },
};

const request = (overrides = {}) => ({
  modelInfo: { provider: "codex", model: "gpt-image-2.5" },
  body: { prompt: "Edit this image" },
  credentials: structuredClone(credentials),
  ...overrides,
});

const response = (data = image) => Response.json(data);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("native Codex OAuth image edits", () => {
  it.each(["gpt-image-1.5", "gpt-image-2", "gpt-image-2.5", "gpt-image-2.5-flare", "gpt-image-2.5-sunburst", "gpt-image-2.6-flare", "gpt-image-2.6-sunburst"])("sends %s reference-image edits to the native Images edits endpoint", async (model) => {
    const fetchMock = vi.fn().mockResolvedValue(response());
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
    const fetchMock = vi.fn().mockResolvedValue(response());
    vi.stubGlobal("fetch", fetchMock);

    const result = await handleImageGenerationCore(request({
      body: { prompt: "Edit this image", image: "data:image/png;base64,cmVm" },
    }));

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
      'event: response.output_item.done\ndata: {"item":{"type":"image_generation_call","result":"aW1hZ2U="}}\n\n',
      { headers: { "content-type": "text/event-stream" } },
    ));
    vi.stubGlobal("fetch", fetchMock);

    const result = await handleImageGenerationCore(request({
      body: { prompt: "Edit this image", image: "data:image/png;base64,cmVm", ...controls },
    }));

    expect(result.success).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://chatgpt.com/backend-api/codex/responses");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).input[0].content).toContainEqual({
      type: "input_image",
      image_url: "data:image/png;base64,cmVm",
      detail: "high",
    });
  });
});
