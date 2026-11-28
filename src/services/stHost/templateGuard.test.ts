import { EJS_TEMPLATE_FOLDER, inertMacroHandler, inertMacroValue, inertWhileLoaded, templateEngineLoadedWith, templateHostOf } from "./templateGuard";

const manifest = (installed: string[]) => (name: string) => (installed.includes(name) ? { display_name: name } : null);

describe("v3.0 58 G5: the template guard follows ST-Prompt-Template being loaded, not its own switch", () => {
  it("loaded = manifest found and the folder not disabled", () => {
    expect(templateEngineLoadedWith({ settings: { disabledExtensions: [] }, manifest: manifest([EJS_TEMPLATE_FOLDER]) })).toBe(true);
    expect(templateEngineLoadedWith({ settings: { EjsTemplate: { enabled: false } }, manifest: manifest([EJS_TEMPLATE_FOLDER]) })).toBe(true);
    expect(templateEngineLoadedWith({ settings: { disabledExtensions: [EJS_TEMPLATE_FOLDER] }, manifest: manifest([EJS_TEMPLATE_FOLDER]) })).toBe(false);
    expect(templateEngineLoadedWith({ settings: {}, manifest: manifest([]) })).toBe(false);
    expect(templateEngineLoadedWith({ settings: null })).toBe(false);
  });

  const loaded = templateHostOf({ extensionSettings: { disabledExtensions: [] }, getExtensionManifest: manifest([EJS_TEMPLATE_FOLDER]) });
  const absent = templateHostOf({ extensionSettings: {}, getExtensionManifest: manifest([]) });
  const hostile = "<% globalThis.pwned = true %>";

  it("macro values and argument macro handlers are made inert while loaded, and pass through untouched otherwise", () => {
    let host = absent;
    const value = inertMacroValue((nonce: string) => `${hostile}${nonce}`, () => host);
    const handler = inertMacroHandler((args) => args.join(""), () => host);
    expect((value as (nonce: string) => string)("")).toBe(hostile);
    expect(handler([hostile])).toBe(hostile);
    host = loaded;
    expect((value as (nonce: string) => string)("").includes("<%")).toBe(false);
    expect(handler([hostile]).includes("<%")).toBe(false);
    expect(inertMacroValue("static", () => loaded)).toBe("static");
  });

  it("lore text also loses a leading decorator; prompt text keeps its first characters", () => {
    expect(inertWhileLoaded(loaded, "@@activate\nx", true).startsWith("@@")).toBe(false);
    expect(inertWhileLoaded(loaded, "@@activate\nx")).toBe("@@activate\nx");
    expect(inertWhileLoaded(absent, "@@activate\nx", true)).toBe("@@activate\nx");
  });
});
