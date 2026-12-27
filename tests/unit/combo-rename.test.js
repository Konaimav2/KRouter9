import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// F12 structural RED: renaming a combo must reuse the PUT merge path, migrate
// the comboStrategies-by-name entry on rename, and surface failures inline.
//
// Warm Relay v2 rebuild: there is no separate inline rename control — editing
// a combo's name field through the same ComboFormDrawer used for "Edit" IS
// the rename flow (PUT with the new name), so the contract is pinned there.
const source = readFileSync(
  new URL(
    "../../src/app/(dashboard)/dashboard/combos/components/ComboFormDrawer.js",
    import.meta.url,
  ),
  "utf8",
);

describe("combo rename (F12)", () => {
  it("edit mode reuses the PUT merge path with the (possibly renamed) name", () => {
    expect(source).toMatch(/method: isEdit \? "PUT" : "POST"/);
    expect(source).toMatch(/body: JSON\.stringify\(\{ name: trimmedName, models: members \}\)/);
  });

  it("validates the name inline with the same pattern as the old VALID_NAME_REGEX", () => {
    expect(source).toMatch(/const VALID_NAME = \/\^\[a-zA-Z0-9_\.-\]\+\$\//);
    expect(source).toMatch(/VALID_NAME\.test\(trimmedName\)/);
  });

  it("migrates comboStrategies keys on rename (no by-name staleness)", () => {
    // saveStrategy(nextName, previousName) moves the settings-keyed strategy
    // entry from the old name to the new one before writing it back.
    expect(source).toMatch(/saveStrategy = async \(nextName, previousName\)/);
    expect(source).toMatch(/if \(previousName && previousName !== nextName && next\[previousName\]\)/);
    expect(source).toMatch(/next\[nextName\] = next\[previousName\];\s*delete next\[previousName\];/);
    // The page passes the pre-edit name in as previousName on edit.
    const pageSource = readFileSync(
      new URL("../../src/app/(dashboard)/dashboard/combos/page.js", import.meta.url),
      "utf8",
    );
    expect(pageSource).toMatch(/combo=\{editor\.mode === "edit" \? editor\.combo : null\}/);
  });

  it("reports save failures inline, never via alert()", () => {
    expect(source).not.toMatch(/alert\(/);
    expect(source).toMatch(/setError\(saved\.error \|\| "Could not save the combo\."\)/);
    expect(source).toMatch(/role="alert"/);
  });
});
