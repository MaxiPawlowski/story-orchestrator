import { readFileSync } from "fs";
import { join } from "path";
import { CODEX_GUIDE_TOPIC } from "./guideTopicsCodex";
import { AGENT_TOOLS } from "./agent/tools";

const guide = readFileSync(join(process.cwd(), "docs/authoring/story-guide.md"), "utf8");
const codexSection = guide.slice(guide.indexOf("<!-- topic: codex -->"), guide.indexOf("<!-- topic: codex-returns -->"));

describe("v2.8 52 H14b: a codex fact may record a settled past event", () => {
  it("the guide, the compact topic and the wizard's tool all allow settled history and still rule out passing scene moments", () => {
    for (const text of [codexSection, CODEX_GUIDE_TOPIC.codex.text, AGENT_TOOLS.setCodexEntry.doc]) {
      expect(text).toMatch(/settled past event/);
      expect(text).toMatch(/passing scene moment/);
    }
    expect(codexSection).toContain("Fought in the river war");
  });
});
