// Fix: axe "aria-conditional-attr" (serious) flagged aria-expanded on
// `.group-summary` <tr> elements in UsageTable.js (row role rejects it under
// wcag22aa). The accessible disclosure now lives entirely on the toggle
// <button> inside the row's first cell: aria-expanded tracks open state and
// aria-controls points at the id of the first rendered detail row when
// expanded. The <tr> itself never carries aria-expanded.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { compile, hooks, nodes, propTypes } from "./usage-wave-b-harness.js";

function table(h, props) {
  const fn = compile("components/UsageTable.js", {
    react: h.react,
    "prop-types": propTypes,
    "lucide-react": { ArrowDown: () => null, ArrowUp: () => null, ArrowUpDown: () => null, ChevronRight: () => null },
  }).default;
  return h.render(fn, {
    title: "",
    columns: [{ field: "rawModel", label: "Model" }],
    groupedData: [],
    sortBy: "rawModel",
    sortOrder: "asc",
    viewMode: "tokens",
    onToggleSort: () => {},
    tableType: "model",
    renderSummaryCells: () => null,
    renderDetailCells: () => null,
    ...props,
  });
}

const GROUPED = [
  {
    groupKey: "openai/gpt-4o-mini",
    summary: { pending: 0 },
    items: [{ key: "row-1" }, { key: "row-2" }],
  },
];

describe("UsageTable group disclosure is axe-valid (no aria-conditional-attr)", () => {
  it("never puts aria-expanded on the group-summary <tr>", () => {
    const h = hooks();
    const tree = table(h, { groupedData: GROUPED });
    const summaryRows = nodes(tree, (n) => n.type === "tr" && (n.props.className || "").includes("group-summary"));
    expect(summaryRows).toHaveLength(1);
    expect(summaryRows[0].props["aria-expanded"]).toBeUndefined();
    const markup = renderToStaticMarkup(tree);
    expect(markup).not.toMatch(/<tr[^>]*aria-expanded/);
  });

  it("puts aria-expanded on the toggle button and aria-controls points at the rendered detail panel", () => {
    const h = hooks();
    const tree = table(h, { groupedData: GROUPED });
    const toggleButton = nodes(tree, (n) => n.type === "button" && n.props["aria-label"]?.includes("details"))[0];
    expect(toggleButton).toBeTruthy();
    expect(toggleButton.props["aria-expanded"]).toBe(false);
    expect(toggleButton.props["aria-controls"]).toBeUndefined();

    toggleButton.props.onClick();
    const expandedTree = table(h, { groupedData: GROUPED });
    const expandedToggle = nodes(expandedTree, (n) => n.type === "button" && n.props["aria-label"]?.includes("details"))[0];
    expect(expandedToggle.props["aria-expanded"]).toBe(true);
    const controlsId = expandedToggle.props["aria-controls"];
    expect(controlsId).toBeTruthy();

    const detailRows = nodes(expandedTree, (n) => n.type === "tr" && (n.props.className || "").includes("group-detail"));
    expect(detailRows).toHaveLength(2);
    expect(detailRows[0].props.id).toBe(controlsId);
    expect(detailRows[1].props.id).toBeUndefined();

    const markup = renderToStaticMarkup(expandedTree);
    expect(markup).toContain(`id="${controlsId}"`);
  });
});
