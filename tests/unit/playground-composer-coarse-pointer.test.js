// Fix: on mobile (coarse pointer, 390x844 account1 QA) the Playground
// composer computed height 52px / minHeight 44px instead of the required
// 96px multi-line floor. Root cause: the blanket coarse-pointer rule
// `.playground-shell textarea { min-height: var(--touch-min) }` (44px) is a
// plain unlayered CSS rule, which always beats Tailwind's `min-h-[96px]`
// utility class (Tailwind utilities live in @layer utilities, which loses to
// any unlayered rule regardless of source order) - so it silently collapsed
// the composer back to a single 44px line on every touch device, which was
// the owner's main complaint ("doesn't qualify as a Playground"). The fix
// excludes #playground-composer from the blanket rule and gives it its own
// 96px floor inside the same coarse-pointer media query, so every other
// control (buttons, selects, inputs, the example-prompt tiles) still gets
// the 44px touch-target floor unchanged.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const PAGE = readFileSync(new URL("../../src/app/(dashboard)/dashboard/basic-chat/BasicChatPageClient.js", import.meta.url), "utf8");

function coarsePointerBlocks() {
  const blocks = [];
  const re = /@media \(pointer:\s*coarse\),\s*\(any-pointer:\s*coarse\)\s*\{/g;
  let match;
  while ((match = re.exec(CSS))) {
    const start = match.index;
    let depth = 0;
    let i = match.index + match[0].length - 1; // sit on the opening brace
    do {
      if (CSS[i] === "{") depth += 1;
      else if (CSS[i] === "}") depth -= 1;
      i += 1;
    } while (depth > 0 && i < CSS.length);
    blocks.push(CSS.slice(start, i));
  }
  return blocks;
}

describe("Playground composer keeps its 96px floor under coarse-pointer media", () => {
  it("the .playground-shell coarse-pointer block excludes #playground-composer from the blanket 44px textarea rule", () => {
    const playgroundBlock = coarsePointerBlocks().find((block) => block.includes(".playground-shell"));
    expect(playgroundBlock, "coarse-pointer block containing .playground-shell rules").toBeTruthy();
    // The blanket textarea rule must not apply to the composer.
    expect(playgroundBlock).toMatch(/\.playground-shell\s+textarea:not\(#playground-composer\)/);
    expect(playgroundBlock).not.toMatch(/\.playground-shell\s+textarea\s*,/);
    // Other control types in the same rule still get the 44px floor.
    expect(playgroundBlock).toMatch(/\.playground-shell\s+button/);
    expect(playgroundBlock).toMatch(/\.playground-shell\s+select/);
    expect(playgroundBlock).toMatch(/\.playground-shell\s+a\s*,/);
  });

  it("gives #playground-composer its own 96px floor inside the same coarse-pointer media query", () => {
    const playgroundBlock = coarsePointerBlocks().find((block) => block.includes(".playground-shell"));
    expect(playgroundBlock).toMatch(/#playground-composer\s*\{\s*min-height:\s*96px;\s*\}/);
  });

  it("no other coarse-pointer media block reintroduces a blanket 44px rule on #playground-composer or .playground-composer textarea", () => {
    const offending = coarsePointerBlocks().filter((block) => /\.playground-composer\s+textarea(?!:focus)|#playground-composer\s*\{[^}]*min-height:\s*var\(--touch-min\)/.test(block));
    expect(offending).toEqual([]);
  });

  it("the composer textarea keeps the 96px floor class in JSX (defense in depth alongside the CSS fix)", () => {
    expect(PAGE).toMatch(/id="playground-composer"[\s\S]{0,600}min-h-\[96px\]/);
  });
});
