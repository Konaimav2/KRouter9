// Adapted from the upstream cli-tools-add-all-active-models live-catalog cases.
// buildModelGroups() from that suite is not present in this tree (the
// selectableModels helper was introduced upstream after this fork), so the
// picker-level contract (shared provider list + live row capability mapping)
// is pinned here instead.

import { describe, it, expect } from "vitest";
import { LIVE_CATALOG_PROVIDERS, liveModelCaps } from "@/shared/utils/selectableModels.js";

describe("LIVE_CATALOG_PROVIDERS", () => {
  it("asks for commandcode and claude as well", () => {
    expect(LIVE_CATALOG_PROVIDERS).toEqual(
      expect.arrayContaining(["cursor", "cline", "clinepass", "zed", "claude", "commandcode"])
    );
  });
});

describe("liveModelCaps", () => {
  it("maps live-row fields into picker capability names", () => {
    expect(liveModelCaps({
      id: "deepseek/deepseek-v4.1-flash-fast",
      isVL: true,
      isReasoning: true,
      contextLength: 1000000,
    })).toEqual({
      vision: true,
      reasoning: true,
      contextWindow: 1000000,
      maxOutput: undefined,
    });
  });

  it("returns undefined when the row carries no capability fields", () => {
    expect(liveModelCaps({ id: "zed-model", name: "Zed Model" })).toBeUndefined();
  });

  it("passes thinking_levels on, so a card can map real levels", () => {
    expect(liveModelCaps({
      id: "m",
      isVL: true,
      isReasoning: true,
      contextLength: 1000000,
      thinking_levels: ["none", "low", "high", "max"],
    }).thinking_levels).toEqual(["none", "low", "high", "max"]);
  });

  it("reports caps for a row that only carries levels", () => {
    expect(liveModelCaps({ id: "m", thinking_levels: ["low", "high"] })).toEqual({
      vision: false,
      reasoning: false,
      contextWindow: undefined,
      maxOutput: undefined,
      thinking_levels: ["low", "high"],
    });
  });
});
