// W3 secondary dashboard polish: 44px controls, secondary header spacing,
// truthful residual routes, and media-combo icon resolution.
import { readFileSync } from "node:fs";
import { parseSync, traverse } from "@babel/core";
import presetReact from "next/dist/compiled/babel/preset-react";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), "utf8");
const DASH = "src/app/(dashboard)/dashboard/";
const MEDIA = `${DASH}media-providers/[kind]/[id]/components/`;

function scanJsx(source, filename) {
  const ast = parseSync(source, {
    filename,
    presets: [[presetReact, { runtime: "classic" }]],
    babelrc: false,
    configFile: false,
  });
  const out = [];
  const attrsOf = (open) => {
    const attrs = {};
    for (const attr of open.attributes) {
      if (attr.type !== "JSXAttribute") continue;
      attrs[attr.name?.name] = attr.value ? source.slice(attr.value.start, attr.value.end) : "true";
    }
    return attrs;
  };
  const tagOf = (node) => {
    const name = node.openingElement.name;
    if (name.type === "JSXIdentifier") return name.name;
    if (name.type === "JSXMemberExpression") return `${name.object.name}.${name.property.name}`;
    return "";
  };
  traverse(ast, {
    JSXElement(path) {
      const open = path.node.openingElement;
      const attrs = attrsOf(open);
      const parentPath = path.findParent((parent) => parent.isJSXElement());
      const parentOpen = parentPath?.node.openingElement;
      const parent = parentOpen
        ? { tag: tagOf(parentPath.node), className: attrsOf(parentOpen).className || "" }
        : null;
      out.push({
        tag: tagOf(path.node),
        line: open.loc.start.line,
        attrs,
        className: attrs.className || "",
        parent,
        src: source.slice(path.node.start, path.node.end),
      });
    },
  });
  return out;
}

const globalsCss = read("src/app/globals.css");
const CSS_44_CLASSES = ["media-field", "media-control", "media-icon-btn", "media-chip"];
const cssDefines44 = (name) =>
  new RegExp(`\\.${name}\\s*\\{[^}]*min-height:\\s*44px`).test(globalsCss);

const has44 = (className = "") =>
  /\b(?:min-h-11|h-11|size-11|min-h-12|h-12|size-12)\b/.test(className) ||
  /\bhit-target\b/.test(className) ||
  CSS_44_CLASSES.some(
    (name) => new RegExp(`\\b${name}\\b`).test(className) && cssDefines44(name)
  );

describe("W3 44px touch targets", () => {
  it("shared Input uses wr-field, min-h-11, and outline focus tokens", () => {
    const source = read("src/shared/components/Input.js");
    const inputs = scanJsx(source, "Input.js").filter((el) => el.tag === "input");
    expect(inputs).toHaveLength(1);
    expect(inputs[0].className).toMatch(/\bwr-field\b/);
    expect(inputs[0].className).toMatch(/\bmin-h-11\b/);
    expect(inputs[0].className).toContain("px-3 py-2.5");
    expect(inputs[0].className).toContain("focus-visible:outline-2");
    expect(inputs[0].className).toContain("focus-visible:outline-offset-2");
    expect(inputs[0].className).toContain("focus-visible:outline-[var(--focus-ring-color)]");
    expect(inputs[0].className).not.toContain("focus:shadow-");
  });

  it("translator step disclosure reaches 44px and keeps its expanded state", () => {
    const source = read(`${DASH}translator/page.js`);
    const toggles = scanJsx(source, "translator/page.js").filter(
      (el) => el.tag === "button" && /toggle\(step\.id\)/.test(el.src)
    );
    expect(toggles).toHaveLength(1);
    expect(toggles[0].className).toMatch(/\bmin-h-11\b/);
    expect(toggles[0].src).toContain("aria-expanded={isExpanded}");
  });

  it("MITM action buttons reach 44px and use semantic state tokens", () => {
    const file = `${DASH}cli-tools/components/MitmServerCard.js`;
    const source = read(file);
    const buttons = scanJsx(source, file).filter((el) => el.tag === "button");
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const button of buttons) {
      expect(button.className, `line ${button.line}`).toMatch(/\bmin-h-11\b/);
    }
    const trust = buttons.find((button) => /handleAction\("trust-cert"\)/.test(button.src));
    expect(trust, "Trust Cert action").toBeTruthy();
    expect(trust.className).toContain("--warning");
    expect(trust.className).toContain("--warning-wash");
    expect(trust.className).not.toMatch(/(?:yellow|amber)-500/);

    const stop = buttons.find((button) => /handleAction\("stop"\)/.test(button.src));
    expect(stop, "Stop Server action").toBeTruthy();
    expect(stop.className).toContain("--danger");
    expect(stop.className).toContain("--danger-wash");
    expect(stop.className).not.toMatch(/(?:red|rose)-500/);

    const start = buttons.find((button) => /handleAction\("start"\)/.test(button.src));
    expect(start, "Start Server action").toBeTruthy();
    expect(start.className).toMatch(/\bmin-h-11\b/);
  });

  it("media example cards give every interactive control a 44px target", () => {
    const cards = [
      "EmbeddingExampleCard.js",
      "GenericExampleCard.js",
      "SttExampleCard.js",
      "TtsExampleCard.js",
    ];
    for (const name of CSS_44_CLASSES) {
      expect(cssDefines44(name), `globals.css ${name} 44px min-height`).toBe(true);
    }
    const interactive = new Set(["input", "select", "button", "textarea", "a"]);
    for (const card of cards) {
      const file = `${MEDIA}${card}`;
      const controls = scanJsx(read(file), file).filter((el) => {
        if (!interactive.has(el.tag)) return false;
        if (el.tag === "input" && /"(?:checkbox|radio|hidden)"/.test(el.attrs.type || "")) return false;
        return true;
      });
      expect(controls.length, `${card}: interactive controls`).toBeGreaterThanOrEqual(10);
      for (const control of controls) {
        expect(
          has44(control.className),
          `${card}:${control.line} <${control.tag}> ${control.className}`
        ).toBe(true);
        if (/\bpy-1\.5\b/.test(control.className)) {
          expect(
            control.className,
            `${card}:${control.line} compact control lacks min-h-11`
          ).toMatch(/\bmin-h-11\b/);
        }
      }
      const checkbox = scanJsx(read(file), file).find(
        (el) => el.tag === "input" && /"checkbox"/.test(el.attrs.type || "")
      );
      if (checkbox) {
        expect(checkbox.parent?.tag, `${card}: checkbox parent label`).toBe("label");
        expect(checkbox.parent.className, `${card}: checkbox label`).toMatch(/\bmin-h-11\b/);
      }
    }
  });

  it("proxy-pools checkbox labels are 44px targets", () => {
    const file = `${DASH}proxy-pools/page.js`;
    const boxes = scanJsx(read(file), file).filter(
      (el) => el.tag === "input" && /"checkbox"/.test(el.attrs.type || "")
    );
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const box of boxes) {
      expect(box.parent?.tag, `line ${box.line}`).toBe("label");
      expect(box.parent.className, `line ${box.line}`).toMatch(/\b(?:min-h-11|size-11)\b/);
    }
  });
});

describe("W3 secondary surface headers and titles", () => {
  it("secondary page headers keep bottom separation with Warm Relay spacing tokens", () => {
    const files = [
      `${DASH}media-providers/web/page.js`,
      `${DASH}media-providers/[kind]/page.js`,
      `${DASH}mitm/MitmPageClient.js`,
      `${DASH}pxpipe/PxpipeClient.js`,
      `${DASH}profile/page.js`,
    ];
    const css = read("src/app/globals.css");
    expect(css, ".settings-header spacing token").toMatch(
      /\.settings-header\s*\{[^}]*margin-bottom:\s*var\(--space-5\)/
    );
    const legacyDivider = "border-b border-[var(--border)] pb-3";
    for (const file of files) {
      const source = read(file);
      const headerTags = source.match(/<header\b[^>]*>/g) || [];
      const separated = headerTags.some(
        (tag) =>
          tag.includes(legacyDivider) ||
          /\bsettings-header\b/.test(tag) ||
          /\b(?:pb|mb)-\[var\((--space-\d+)\)\]/.test(tag)
      );
      expect(separated, `${file}: header bottom separation`).toBe(true);
      for (const match of source.matchAll(/\b(?:pb|mb)-\[var\((--space-\d+)\)\]/g)) {
        expect(css, `${file}: ${match[1]} token defined`).toContain(`${match[1]}:`);
      }
    }
  });

  it("remaining route surfaces retain a visible h1 or shared PageHeader title", () => {
    const routes = [
      `${DASH}basic-chat/BasicChatPageClient.js`,
      `${DASH}cli-tools/CLIToolsPageClient.js`,
      `${DASH}cli-tools/[toolId]/ToolDetailClient.js`,
      `${DASH}console-log/ConsoleLogClient.js`,
      `${DASH}media-providers/[kind]/page.js`,
      `${DASH}media-providers/[kind]/[id]/page.js`,
      `${DASH}media-providers/combo/[id]/page.js`,
      `${DASH}media-providers/web/page.js`,
      `${DASH}mitm/MitmPageClient.js`,
      `${DASH}profile/page.js`,
      `${DASH}providers/[id]/page.js`,
      `${DASH}providers/new/page.js`,
      `${DASH}proxy-pools/page.js`,
      `${DASH}pxpipe/PxpipeClient.js`,
      `${DASH}quota/page.js`,
      `${DASH}settings/pricing/page.js`,
      `${DASH}skills/page.js`,
      `${DASH}token-saver/TokenSaverClient.js`,
      `${DASH}translator/page.js`,
    ];
    for (const file of routes) {
      const source = read(file);
      const elements = scanJsx(source, file);
      const h1s = elements.filter((el) => el.tag === "h1");
      const pageHeaders = elements.filter((el) => el.tag === "PageHeader");
      expect(
        h1s.length + pageHeaders.length,
        `${file}: missing h1 or PageHeader`
      ).toBeGreaterThan(0);
      for (const h1 of h1s) {
        expect(h1.className, `${file}: sr-only h1`).not.toMatch(/\bsr-only\b/);
        expect(h1.className, `${file}: h1 title scale`).toMatch(/\btext-title\b/);
      }
      if (pageHeaders.length > 0) {
        const pageHeader = read("src/shared/components/PageHeader.js");
        expect(h1s, `${file}: mixes PageHeader and raw h1`).toHaveLength(0);
        expect(source, `${file}: PageHeader import`).toContain(
          'import PageHeader from "@/shared/components/PageHeader"'
        );
        for (const ph of pageHeaders) {
          expect(ph.className, `${file}: sr-only PageHeader`).not.toMatch(/\bsr-only\b/);
        }
        const phH1s = pageHeader.match(/<h1\b[^>]*>/g) || [];
        expect(phH1s, "PageHeader renders exactly one h1").toHaveLength(1);
        expect(phH1s[0], "PageHeader h1 visible").not.toMatch(/\bsr-only\b/);
        expect(phH1s[0], "PageHeader h1 page-title").toMatch(
          /className="[^"]*\bpage-title\b/
        );
      }
    }
  });

  it("media combo resolves LLM aliases and custom prefixes before requesting icons", () => {
    const file = `${DASH}media-providers/combo/[id]/page.js`;
    const source = read(file);
    expect(source).toContain("resolveProviderId");
    expect(source).toContain("resolveComboIconId");
    expect(source).not.toContain("src={`/providers/${providerId}.png`}");
  });
});
