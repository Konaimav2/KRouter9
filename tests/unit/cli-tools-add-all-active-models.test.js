import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { buildModelGroups, collectModelValues, NO_AUTH_PROVIDER_IDS } from "@/shared/utils/selectableModels.js";

// Regression: "+ Add All Active Models" on /dashboard/cli-tools/pi used to walk the
// static provider registry over connection rows only, so it dropped every model the
// picker could still offer — most visibly OpenCode Free (`oc`), a no-auth provider
// that never owns a connection row and whose usable ids come from /api/models/custom.
describe("buildModelGroups / collectModelValues for Add All Active Models", () => {
  it("includes a no-auth free provider that has no connection row", () => {
    expect(NO_AUTH_PROVIDER_IDS).toContain("opencode");

    const values = collectModelValues(
      buildModelGroups({
        connections: [],
        allConnections: [],
        modelAliases: {},
        customModels: [],
        disabledModels: {},
      })
    );

    // Static registry entries for OpenCode Free must survive with zero connections.
    // (jev-1.13-free is kind: "systemone", so the LLM view hides it — picker parity.
    // The Muse Spark contributor ids were retired in this tree's registry.)
    expect(values).toContain("oc/union-alpha");
    expect(values).not.toContain("oc/jev-1.13-free");
  });

  it("includes custom models registered under the provider alias", () => {
    const customModels = [
      { providerAlias: "oc", id: "big-pickle", type: "llm", name: "big-pickle" },
      { providerAlias: "oc", id: "glm-5.3-flash-free", type: "llm", name: "glm-5.3-flash-free" },
    ];

    const values = collectModelValues(
      buildModelGroups({ connections: [], allConnections: [], modelAliases: {}, customModels, disabledModels: {} })
    );

    expect(values).toContain("oc/big-pickle");
    expect(values).toContain("oc/glm-5.3-flash-free");
  });

  it("includes user aliases for a passthrough provider", () => {
    const values = collectModelValues(
      buildModelGroups({
        connections: [],
        allConnections: [],
        modelAliases: { "oc/beam-free": "oc/beam-free" },
        customModels: [],
        disabledModels: {},
      })
    );

    expect(values).toContain("oc/beam-free");
  });

  it("skips models disabled for the provider", () => {
    const values = collectModelValues(
      buildModelGroups({
        connections: [],
        allConnections: [],
        modelAliases: {},
        customModels: [
          { providerAlias: "oc", id: "big-pickle", type: "llm" },
          { providerAlias: "oc", id: "keep-me", type: "llm" },
        ],
        disabledModels: { oc: ["big-pickle", "union-alpha"] },
      })
    );

    expect(values).not.toContain("oc/big-pickle");
    expect(values).not.toContain("oc/union-alpha");
    expect(values).toContain("oc/keep-me");
  });

  it("routes connections through their provider alias", () => {
    const values = collectModelValues(
      buildModelGroups({
        connections: [{ id: "c1", provider: "claude", isActive: true }],
        allConnections: [{ id: "c1", provider: "claude", isActive: true }],
        modelAliases: {},
        customModels: [],
        disabledModels: {},
      })
    );

    // Connected provider models resolve under the routing alias (claude -> cc).
    expect(values.some((value) => value.startsWith("cc/"))).toBe(true);
  });

  it("drops providers whose connections are all deactivated", () => {
    const values = collectModelValues(
      buildModelGroups({
        connections: [],
        allConnections: [{ id: "c1", provider: "gemini", isActive: false }],
        modelAliases: {},
        customModels: [],
        disabledModels: {},
      })
    );

    expect(values.some((value) => value.startsWith("gemini/"))).toBe(false);
  });

  it("returns unique values only", () => {
    const customModels = [
      { providerAlias: "oc", id: "jev-1.13-free", type: "llm" },
      { providerAlias: "oc", id: "jev-1.13-free", type: "llm" },
    ];
    const values = collectModelValues(
      buildModelGroups({ connections: [], allConnections: [], modelAliases: {}, customModels, disabledModels: {} })
    );

    expect(values.filter((value) => value === "oc/jev-1.13-free")).toHaveLength(1);
  });

  it("tolerates empty and missing inputs", () => {
    expect(collectModelValues(buildModelGroups())).toEqual(expect.any(Array));
    expect(collectModelValues({})).toEqual([]);
  });
});

// NOTE (Warm Relay v2 rebuild, obsolete-test audit): the "pi" CLI tool and
// its GenericCliToolCard.js "Add All Active Models" bulk-add button were
// dropped when the rebuild replaced ~20 bespoke per-tool cards with one
// generic, config-driven ToolCard (see toolConfig.js — 9 tools, no "pi").
// The regression this block pinned (bulk-add must resolve no-auth/custom/
// aliased models via buildModelGroups/collectModelValues, not the static
// registry alone) is still true of those shared utilities themselves — see
// the describe block above, which still exercises selectableModels.js
// directly and passes unchanged. The per-tool "Add All" UI feature itself
// is a real gap versus the old UI, not a shared-logic regression: it needs
// the "pi" tool and a model multi-select re-added to the generic settings
// form, which is new feature work, not a broken-function fix. Flagged in
// the QA report rather than silently dropped.
