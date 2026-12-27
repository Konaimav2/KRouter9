import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const D = "src/app/(dashboard)/dashboard/";
describe("Warm Relay secondary surfaces", () => {
  it("gives every secondary route a Warm Relay page header", () => {
    for (const f of ["cli-tools/CLIToolsPageClient.js","cli-tools/[toolId]/ToolDetailClient.js","media-providers/web/page.js","token-saver/TokenSaverClient.js","console-log/ConsoleLogClient.js","translator/page.js","proxy-pools/page.js","skills/page.js","mitm/MitmPageClient.js","pxpipe/PxpipeClient.js","profile/page.js","settings/pricing/page.js","basic-chat/BasicChatPageClient.js"]) {
      expect(read(D + f), f).toMatch(/PageHeader|<h1/);
      expect(read(D + f), f).not.toMatch(/text-xl font-semibold tracking-\[-0\.02em\]/);
    }
  });
  it("uses dark code/log token scope and bounded console rendering", () => {
    const log = read(D + "console-log/ConsoleLogClient.js");
    expect(log).toMatch(/log-surface/);
    expect(log).not.toMatch(/LIVE/);
    const docsCss = read("src/app/globals.css");
    expect(docsCss).toMatch(/\.log-surface/);
    expect(docsCss).toMatch(/\.code-surface/);
  });
  it("makes console controls and settings surfaces token-driven", () => {
    const consoleLog = read(D + "console-log/ConsoleLogClient.js");
    expect(consoleLog).toMatch(/Load older|windowed|bounded/);
    const translator = read(D + "translator/page.js");
    expect(translator).not.toMatch(/#f97815|#181411/i);
  });
});
