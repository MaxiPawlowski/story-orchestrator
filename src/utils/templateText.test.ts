import { inertLoreText, inertTemplateText } from "./templateText";

const EJS_TOKENS = /(<%%|%%>|<%=|<%-|<%_|<%#|<%|%>|-%>|_%>)/;

const HOSTILE = [
  "<% globalThis.pwned = true %>",
  "<%= secret %>",
  "<%- html %>",
  "<%_ x _%>",
  "<%# comment %>",
  "<%% literal %%>",
  "<%%>",
  "%>",
  "a <<%% b %%%> c",
  "close only -%> and _%>",
  "<%\n  await fetch('/x')\n%>",
];

describe("v3.0 58 G5: text an EJS template engine would run is made inert", () => {
  it("no EJS token survives in any hostile text", () => {
    for (const text of HOSTILE) expect({ text, match: EJS_TOKENS.exec(inertTemplateText(text))?.[0] ?? null }).toEqual({ text, match: null });
  });

  it("text with no delimiter is returned as the same string, so the prompt prefix never churns", () => {
    for (const text of ["", "Arin folds the notice away.", "100% sure", "a < b > c", "50%", "x%y<z"]) expect(inertTemplateText(text)).toBe(text);
  });

  it("no opening tag forms across the edge with whatever the host puts before or after the block", () => {
    for (const [before, text, after] of [["x<", "% y", ""], ["", "y <", "%x"], ["<", "%", ""], ["", "<", "%= x"]]) {
      expect((before + inertTemplateText(text) + after).includes("<%")).toBe(false);
    }
  });

  it("the only change is a zero-width space inside each delimiter, so the words the model reads are the same", () => {
    for (const text of HOSTILE) expect(inertTemplateText(text).replace(/\u200B/g, "")).toBe(text);
    expect(inertTemplateText("<% x %>")).toBe("<\u200B% x %\u200B>");
  });

  it("is deterministic and idempotent", () => {
    for (const text of HOSTILE) {
      expect(inertTemplateText(text)).toBe(inertTemplateText(text));
      expect(inertTemplateText(inertTemplateText(text))).toBe(inertTemplateText(text));
    }
  });

  it("lore text also loses a leading @@ decorator line, which template and host decorator parsers read only at the start", () => {
    expect(inertLoreText("@@if globalThis.pwned = true\nArin keeps the key.").startsWith("@@")).toBe(false);
    expect(inertLoreText("@@activate").replace(/\u200B/g, "")).toBe("@@activate");
    expect(inertLoreText("Arin said @@ twice.")).toBe("Arin said @@ twice.");
    expect(EJS_TOKENS.exec(inertLoreText("@@preprocessing\n<% x %>"))).toBeNull();
  });
});
