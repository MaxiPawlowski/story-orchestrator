import type { Checkpoint } from "@engine/index";
import { executeSlashCommands } from "@services/STAPI";
import { EffectsApplier } from "./effectsApplier";
import type { RuntimeExtras } from "./types";
import { testOwnership } from "../../test/findings/testOwnership";

type Row = { is_user: boolean; is_system?: boolean; mes: string; name: string };

const host = { chat: [] as Row[], name1: "Wren" };

jest.mock("@services/STAPI", () => ({
  settingsAreLoaded: () => true,
  settingsReady: async () => {},
  getContext: () => host,
  executeSlashCommands: jest.fn(async () => true),
}));

const makeExtras = (): RuntimeExtras => ({ firedNpcReplies: {}, firedNpcRepliesAt: {}, lastSelfInjectionMessageId: null, effects: { ledger: [], cast: [] } } as unknown as RuntimeExtras);

const posted = () => (executeSlashCommands as jest.Mock).mock.calls.filter(([command]) => String(command).startsWith("/sendas")).length;

const checkpoint = (replies: unknown[]): Checkpoint => ({ id: "mill", name: "The Mill", objective: "", type: "anchor", effects: { npc_replies: replies } }) as unknown as Checkpoint;

const row = (name: string, mes: string, is_user = false): Row => ({ is_user, mes, name });

describe("v3.0 75 B: a scripted line never follows its own member's reply", () => {
  beforeEach(() => {
    (executeSlashCommands as jest.Mock).mockClear();
    host.chat = [row("Wren", "I push the mill door open.", true)];
  });

  it("an afterSpeak line of the narrator waits while the narrator spoke last, and posts after another voice", async () => {
    const applier = new EffectsApplier(testOwnership());
    const extras = makeExtras();
    const mill = checkpoint([{ trigger: "afterSpeak", member: "Story Voice", kind: "scripted", text: "Flour dust hangs in the light." }]);
    host.chat.push(row("Story Voice", "*The wheel creaks overhead.*"));
    expect(await applier.fireActiveReplies(mill, extras, "afterSpeak", null, undefined, ["Story Voice"])).toBe(0);
    expect(posted()).toBe(0);
    host.chat.push(row("Tamsin", "\"Smells like old grain in here.\""));
    expect(await applier.fireActiveReplies(mill, extras, "afterSpeak", null, undefined, ["Tamsin"])).toBe(1);
    expect(posted()).toBe(1);
  });

  it("control: a line the author tied to its own member with after_member still follows that member", async () => {
    const applier = new EffectsApplier(testOwnership());
    const mill = checkpoint([{ trigger: "afterSpeak", member: "Story Voice", kind: "scripted", text: "The wheel stops.", after_member: "Story Voice" }]);
    host.chat.push(row("Story Voice", "*The wheel creaks overhead.*"));
    expect(await applier.fireActiveReplies(mill, makeExtras(), "afterSpeak", null, undefined, ["Story Voice"])).toBe(1);
  });

  it("a held opener is dropped when its member already spoke in the scene while it waited", async () => {
    const lines: string[] = [];
    const applier = new EffectsApplier(testOwnership(), { journal: (summary, note) => { lines.push(`${summary}: ${note ?? ""}`); } });
    const extras = makeExtras();
    const mill = checkpoint([{ trigger: "onEnter", member: "Story Voice", kind: "scripted", text: "The miller bars the door behind you." }]);
    host.chat.push(row("Tamsin", "\"We go in now, Wren, or not at all?\""));
    extras.deferredOpener = { checkpointId: "mill", at: host.chat.length - 1, gate: host.chat.length - 1 };
    host.chat.push(row("Wren", "Now. I step inside.", true));
    host.chat.push(row("Story Voice", "*The miller bars the door behind them and turns.*"));
    await applier.fireActiveReplies(mill, extras, "afterSpeak", null, undefined, ["Story Voice"]);
    expect(posted()).toBe(0);
    expect(extras.deferredOpener).toBeUndefined();
    expect(lines).toEqual(["the opening of The Mill was dropped: Story Voice already spoke in this scene while it waited"]);
  });

  it("control: a held opener whose member has not spoken since posts after the player's answer", async () => {
    const applier = new EffectsApplier(testOwnership());
    const extras = makeExtras();
    const mill = checkpoint([{ trigger: "onEnter", member: "Story Voice", kind: "scripted", text: "The miller bars the door behind you." }]);
    host.chat.push(row("Tamsin", "\"We go in now, Wren, or not at all?\""));
    extras.deferredOpener = { checkpointId: "mill", at: host.chat.length - 1, gate: host.chat.length - 1 };
    host.chat.push(row("Wren", "Now. I step inside.", true));
    host.chat.push(row("Tamsin", "*Tamsin follows, hand on her knife.*"));
    await applier.fireActiveReplies(mill, extras, "afterSpeak", null, undefined, ["Tamsin"]);
    expect(posted()).toBe(1);
    expect(extras.deferredOpener).toBeUndefined();
  });
});
