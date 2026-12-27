import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(__dirname, "../..");
const s = fs.readFileSync(path.join(root, "src/app/(dashboard)/dashboard/combos/page.js"), "utf8");
const drawerSrc = fs.readFileSync(
  path.join(root, "src/app/(dashboard)/dashboard/combos/components/ComboFormDrawer.js"),
  "utf8"
);
const adapterSrc = fs.readFileSync(
  path.join(root, "src/app/(dashboard)/dashboard/combos/components/CapacityAdapterSection.js"),
  "utf8"
);
const between = (source, start, end) => {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  expect(a).toBeGreaterThan(-1);
  expect(b).toBeGreaterThan(a);
  return source.slice(a, b);
};

// Warm Relay v2 rebuild: toast flows now live across three files instead of
// one monolithic page.js — page.js (create/save/delete/test), ComboFormDrawer.js
// (the rename-migration warning path), and CapacityAdapterSection.js +
// page.js's handleSetCapacityAdapter (the coalesced adapter toast). Same
// fixes, same contracts, reorganized by the rebuild's component split.
describe("combo toast fixes (2026-11-12)", () => {
  it("success toasts stay for create, save, delete and strategy", () => {
    expect(s).toMatch(/notify\.success\(mode === "create" \? "Combo created\." : "Combo saved\."\)/);
    expect(s).toMatch(/notify\.success\(`Combo "\$\{target\.name\}" deleted\."?`?\)/);
    // The drawer itself never toasts: it reports the outcome through
    // onSaved({ warning }), and page.js's handleSaved (asserted above) is
    // the single success/warning toast site for create and save.
    expect(drawerSrc).not.toMatch(/notify\./);
    expect(drawerSrc).toMatch(/onSaved\(\{ warning \}\)/);
  });

  it("D3 delete network failure and non-ok both show an error toast with a reason", () => {
    const del = between(s, "const handleDelete", "const handleTest");
    expect(del).toMatch(/if \(!res\.ok\) throw new Error\(payload\.error \|\| "Could not delete the combo\."\)/);
    const catchBlock = del.slice(del.lastIndexOf("} catch (err) {"));
    expect(catchBlock).toMatch(/notify\.error\(err\.message \|\| "Could not delete the combo\."\)/);
  });

  it("D5 re-clicking the active adapter mode is a no-op", () => {
    expect(adapterSrc).toMatch(/if \(!roundRobin\) return;\s*patch\(\{ roundRobin: false \}\)/);
    expect(adapterSrc).toMatch(/if \(roundRobin\) return;\s*patch\(\{ roundRobin: true \}\)/);
    // The strategy picker is a native <select>: the browser itself never
    // fires onChange when the same option is re-selected, so no extra
    // same-value guard is needed there (unlike the old button-pair UI).
    expect(drawerSrc).toMatch(/onChange=\{\(event\) => setStrategyValue\(event\.target\.value\)\}/);
  });

  it("D6 capacity adapter toast is coalesced, cleared on failure and unmount", () => {
    const fn = between(s, "const handleSetCapacityAdapter", "const llmCombos");
    expect(fn.match(/fetch\("\/api\/settings"/g).length).toBe(1);
    expect(fn).toMatch(/clearTimeout\(adapterToastTimerRef\.current\);\s*adapterToastTimerRef\.current = setTimeout\(/);
    expect(fn).toMatch(/notify\.success\("Capacity adapter saved"\);\s*\}, 1500\)/);
    const catchBlock = fn.slice(fn.indexOf("} catch (err) {"));
    expect(catchBlock).toMatch(/clearTimeout\(adapterToastTimerRef\.current\)/);
    expect(catchBlock).not.toMatch(/notify\.success/);
    expect(s).toMatch(/useEffect\(\(\) => \(\) => clearTimeout\(adapterToastTimerRef\.current\), \[\]\)/);
  });

  it("D7 the adapter card has no self-announcing live region", () => {
    expect(adapterSrc).not.toMatch(/setAnnouncement|aria-live/);
  });

  it("D9 a failed strategy migration on rename warns instead of claiming success", () => {
    const fn = between(drawerSrc, "const saveStrategy", "const handleSubmit");
    expect(fn).toMatch(/const settingsRes = await fetch\("\/api\/settings"/);
    expect(fn).toMatch(/if \(!settingsData\) throw new Error\("Could not read settings to save the routing strategy\."\)/);
    expect(fn).toMatch(/if \(previousName && previousName !== nextName && next\[previousName\]\)/);
    const submitFn = between(drawerSrc, "const handleSubmit", "return (");
    expect(submitFn).toMatch(/let warning = "";/);
    expect(submitFn).toMatch(/catch \(strategyError\) \{\s*warning = `Combo saved, but the routing strategy could not be saved: \$\{strategyError\.message \|\| "settings update failed"\}\.`;/);
    expect(submitFn).toMatch(/onSaved\(\{ warning \}\)/);
    expect(s).toMatch(/if \(result\?\.warning\) notify\.warning\(result\.warning\);\s*else notify\.success/);
  });
});

describe("combo toast round 2 + usage trend table removal (2026-11-13)", () => {
  it("keeps one live adapter toast by removing the previous one before showing a new one", () => {
    expect(s).toMatch(/adapterToastIdRef = useRef\(null\)/);
    expect(s).toMatch(/notify\.removeNotification\(adapterToastIdRef\.current\)/);
    expect(s).toMatch(/adapterToastIdRef\.current = notify\.success\("Capacity adapter saved"\)/);
  });
  it("Usage chart has no raw data table; the trend is a Recharts graphic with an accessible label", () => {
    const u = fs.readFileSync(path.join(root, "src/app/(dashboard)/dashboard/usage/components/UsageChart.js"), "utf8");
    expect(u).not.toMatch(/<table|<th\b|Usage trend data table/);
    // Warm Relay v2 rebuild: the old plain-text screen-reader summary row
    // (`Usage trend, ...`) became role="img" + aria-label on a live
    // ResponsiveContainer/ComposedChart, matching the pattern used by the
    // PXPIPE savings timeline chart. Content is equivalent (an accessible
    // description of the chart), not a literal string match.
    expect(u).toMatch(/role="img"\s*\n\s*aria-label=\{/);
  });
});
