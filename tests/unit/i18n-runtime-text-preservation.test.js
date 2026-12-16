// Regression guard for runtime i18n: re-processing the DOM after React has
// updated a text node must never restore stale cached source text.
import { afterEach, describe, expect, it, vi } from "vitest";
import { reloadTranslations } from "../../src/i18n/runtime.js";

function textNode(value) {
  const parent = { tagName: "SPAN", hasAttribute: () => false, parentElement: null };
  return { nodeType: 3, nodeValue: value, parentElement: parent };
}

function installDom({ locale = "en", translations = {}, texts = [] } = {}) {
  const nodes = texts.map(textNode);
  const body = { _nodes: nodes };
  const doc = {
    cookie: `locale=${locale}`,
    body,
    createTreeWalker(element) {
      let index = 0;
      const list = element._nodes || [];
      return { nextNode: () => (index < list.length ? list[index++] : null) };
    },
  };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("NodeFilter", { SHOW_TEXT: 4 });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => translations })));
  return { doc, nodes };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("runtime i18n text-node preservation", () => {
  it("does not revert a React-updated node back to cached Checking gateway", async () => {
    const { doc, nodes } = installDom({ locale: "en", texts: ["Checking gateway"] });
    const [node] = nodes;

    await reloadTranslations();
    expect(node.nodeValue).toBe("Checking gateway");

    // React updates the same text node while the gateway health check resolves.
    node.nodeValue = "Gateway healthy";

    await reloadTranslations();
    expect(node.nodeValue).toBe("Gateway healthy");
    expect(doc.cookie).toBe("locale=en");
  });

  it("keeps a React update while translated and translates the new source text", async () => {
    const translations = {
      "Checking gateway": "Vérifier la passerelle",
      "Gateway healthy": "Passerelle saine",
    };
    const { doc, nodes } = installDom({ locale: "fr", translations, texts: ["Checking gateway"] });
    const [node] = nodes;

    await reloadTranslations();
    expect(node.nodeValue).toBe("Vérifier la passerelle");

    node.nodeValue = "Gateway healthy";
    await reloadTranslations();
    expect(node.nodeValue).toBe("Passerelle saine");

    await reloadTranslations();
    expect(node.nodeValue).toBe("Passerelle saine");

    doc.cookie = "locale=en";
    await reloadTranslations();
    expect(node.nodeValue).toBe("Gateway healthy");
  });

  it("does not revert an external update whose new text has no translation entry", async () => {
    const { doc, nodes } = installDom({
      locale: "fr",
      translations: { "Checking gateway": "Vérifier la passerelle" },
      texts: ["Checking gateway"],
    });
    const [node] = nodes;

    await reloadTranslations();
    expect(node.nodeValue).toBe("Vérifier la passerelle");

    node.nodeValue = "Gateway healthy";
    await reloadTranslations();
    expect(node.nodeValue).toBe("Gateway healthy");

    doc.cookie = "locale=en";
    await reloadTranslations();
    expect(node.nodeValue).toBe("Gateway healthy");
  });

  it("translates when switching locale and restores English when switching back", async () => {
    const { doc, nodes } = installDom({
      locale: "en",
      translations: { "Client setup": "Configuration client" },
      texts: ["Client setup"],
    });
    const [node] = nodes;

    await reloadTranslations();
    expect(node.nodeValue).toBe("Client setup");

    doc.cookie = "locale=fr";
    await reloadTranslations();
    expect(node.nodeValue).toBe("Configuration client");

    await reloadTranslations();
    expect(node.nodeValue).toBe("Configuration client");

    doc.cookie = "locale=en";
    await reloadTranslations();
    expect(node.nodeValue).toBe("Client setup");
  });
});
