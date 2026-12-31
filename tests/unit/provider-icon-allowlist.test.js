import { describe, it, expect } from "vitest";
import { getProviderIconSrc } from "@/shared/utils/providerIcon";

// `getProviderIconSrc` must only ever point at a PNG that actually ships
// under `public/providers/`. Built-ins such as `runcrate` and `synthetic`
// (and any other unpackaged id) have no logo file and must resolve to null
// instead of a guaranteed-404 request.
describe("providerIcon allowlist", () => {
  it("returns the packaged path for a known icon", () => {
    expect(getProviderIconSrc("openai")).toBe("/providers/openai.png");
  });

  it("returns null for built-ins with no packaged icon", () => {
    expect(getProviderIconSrc("runcrate")).toBeNull();
    expect(getProviderIconSrc("synthetic")).toBeNull();
  });

  it("returns null for an unknown id", () => {
    expect(getProviderIconSrc("totally-made-up-provider")).toBeNull();
  });

  it("resolves an alias to its packaged target", () => {
    expect(getProviderIconSrc("jina-reader-free")).toBe("/providers/jina-reader.png");
  });

  it("returns null for a custom connection's generated UUID id", () => {
    expect(getProviderIconSrc("myprovider-3fa85f64-5717-4562-b3fc-2c963f66afa6")).toBeNull();
  });
});
