// RequestDetailsTab and usage chart token display helpers (issues #3890,
// #5670). The Warm Relay v2 rebuild moved these pure helpers from the
// archived tokenDisplay.js into format.js (tokenTotalsOf covers both the
// Claude/OpenAI field-name fallback and the cache-inclusive input fix that
// getInputTokens/getOutputTokens covered; formatCompact is the chart
// tick-label formatter that regressed the #5670 boundary/unit fix during
// the rebuild and was restored here against this same assertion set).
import { describe, it, expect } from "vitest";
import { tokenTotalsOf, formatCompact } from "@/app/(dashboard)/dashboard/usage/components/format.js";

describe("tokenTotalsOf.completion - issue #3890", () => {
  it("Claude-format usage {output_tokens: 100} displays 100, not 0", () => {
    expect(tokenTotalsOf({ input_tokens: 50, output_tokens: 100 }).completion).toBe(100);
  });

  it("OpenAI-format usage {completion_tokens: 100} still displays 100", () => {
    expect(tokenTotalsOf({ prompt_tokens: 50, completion_tokens: 100 }).completion).toBe(100);
  });

  it("missing/empty tokens -> 0, no throw", () => {
    expect(tokenTotalsOf(undefined).completion).toBe(0);
    expect(tokenTotalsOf(null).completion).toBe(0);
    expect(tokenTotalsOf({}).completion).toBe(0);
    expect(() => tokenTotalsOf(undefined).completion.toLocaleString()).not.toThrow();
  });

  it("input helper unchanged: Claude input_tokens fallback still works", () => {
    expect(tokenTotalsOf({ input_tokens: 50 }).prompt).toBe(50);
  });
});

describe("formatCompact - issue #5670", () => {
  it("formats zero, nullish, and small counts cleanly", () => {
    expect(formatCompact(0)).toBe("0");
    expect(formatCompact(null)).toBe("N/A");
    expect(formatCompact(undefined)).toBe("N/A");
    expect(formatCompact(842)).toBe("842");
  });

  it("formats thousands and millions with one decimal place", () => {
    expect(formatCompact(1000)).toBe("1.0k");
    expect(formatCompact(15_400)).toBe("15.4k");
    expect(formatCompact(550_000_000)).toBe("550.0M");
  });

  it("formats billions and trillions instead of 4+ digit M strings that clip on YAxis", () => {
    expect(formatCompact(1_000_000_000)).toBe("1.0B");
    expect(formatCompact(1_100_000_000)).toBe("1.1B");
    expect(formatCompact(1_650_000_000)).toBe("1.6B");
    expect(formatCompact(2_200_000_000)).toBe("2.2B");
    expect(formatCompact(1_250_000_000_000)).toBe("1.3T");
  });

  it("promotes boundary values that round to 1000.0 into the next unit", () => {
    expect(formatCompact(999_950)).toBe("1.0M");
    expect(formatCompact(999_950_000)).toBe("1.0B");
    expect(formatCompact(999_950_000_000)).toBe("1.0T");
  });
});
