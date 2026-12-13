import type { Meta, StoryObj } from "@storybook/react";
import { within, userEvent, expect } from "@storybook/test";
import CheckpointEditor from "./CheckpointEditor";
import { useDraftStore } from "../draft";
import { sampleStory, seedDraft } from "../stories/fixtures";
import { exportDraft, importDraft } from "../io";

const meta: Meta<typeof CheckpointEditor> = {
  title: "Studio/CheckpointEditor",
  component: CheckpointEditor,
  tags: ["b3-open-stretch"],
  beforeEach: () => {
    seedDraft(sampleStory());
  },
};

export default meta;

type Story = StoryObj<typeof CheckpointEditor>;

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Infiltrate/ }));
    await expect(canvas.getByLabelText("Tension target")).toHaveValue("tense");
    await expect(canvas.getByLabelText("Snapshot value")).toHaveValue("stealth");
  },
};

export const AuthorsAnOpenStretch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(/Open stretch: free play/));
    await userEvent.selectOptions(canvas.getByLabelText("Stretch pace"), "brief");
    await userEvent.selectOptions(canvas.getByLabelText("Arrival exit"), "0");
    const draft = useDraftStore.getState().draft;
    await expect(draft.checkpoints[0].stretch).toEqual({
      mode: "open", pace: "brief", pull_after: 3, arrive_when: draft.transitions[0].gate,
    });
    await expect(importDraft(exportDraft(draft))).toEqual(draft);
    await userEvent.click(canvas.getByRole("button", { name: /The Cache/ }));
    await expect(canvasElement.querySelector('[data-so="stretch-editor"]')).toBeNull();
    await expect(canvasElement.querySelector('[data-so="opening-editor"]')).not.toBeNull();
  },
};

export const AuthorsAnOpenOpening: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /The Cache/ }));
    await userEvent.click(canvas.getByText(/Open opening: no objective line/));
    await userEvent.selectOptions(canvas.getByLabelText("Opening pace"), "brief");
    const draft = useDraftStore.getState().draft;
    await expect(draft.checkpoints.find((checkpoint) => checkpoint.name === "The Cache")?.stretch).toEqual({ mode: "open", pace: "brief", pull_after: 3 });
    await expect(importDraft(exportDraft(draft))).toEqual(draft);
  },
};

export const AuthorsAMotivePerMember: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Motive for The Guide"), "keep the party off the east stair");
    await expect(useDraftStore.getState().draft.checkpoints[0].motives).toEqual({ guide: "keep the party off the east stair" });
    await userEvent.clear(canvas.getByLabelText("Motive for The Guide"));
    await expect(useDraftStore.getState().draft.checkpoints[0].motives).toBeUndefined();
  },
};

export const EditName: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nameInput = canvas.getByLabelText("Name");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Prologue");
    await expect(useDraftStore.getState().draft.checkpoints[0].name).toBe("Prologue");
  },
};

export const AddAndDelete: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "+ Checkpoint" }));
    await expect(useDraftStore.getState().draft.checkpoints).toHaveLength(4);
    await userEvent.click(canvas.getByRole("button", { name: "Delete checkpoint" }));
    await expect(useDraftStore.getState().draft.checkpoints).toHaveLength(4);
    await expect(canvas.getByText(/click Delete again to confirm/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Delete checkpoint" }));
    await expect(useDraftStore.getState().draft.checkpoints).toHaveLength(3);
  },
};

export const ToggleNpcReply: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText("Add effect"), "NPC replies");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.npc_replies).toHaveLength(1);
  },
};

export const AuthorsAnOpeningHook: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText("Add effect"), "NPC replies");
    await userEvent.selectOptions(canvas.getByLabelText("Reply kind"), "llm");
    await userEvent.click(canvas.getByLabelText("Reply 1 new chat only"));
    await userEvent.click(canvas.getByLabelText("Reply 1 asks the player"));
    await userEvent.type(canvas.getByLabelText("Reply instruction"), "Ask about the riders.");
    await userEvent.type(canvas.getByLabelText("Reply member"), "Mara");
    const draft = useDraftStore.getState().draft;
    await expect(draft.checkpoints[0].effects?.npc_replies?.[0]).toEqual({
      trigger: "onEnter", member: "Mara", kind: "llm", new_chat_only: true, ask_player: true, instruction: "Ask about the riders.",
    });
    await expect(canvas.getByLabelText("Reply after member")).toHaveValue("");
    await expect(importDraft(exportDraft(draft))).toEqual(draft);
    await userEvent.selectOptions(canvas.getByLabelText("Reply kind"), "scripted");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.npc_replies?.[0]?.ask_player).toBeUndefined();
  },
};

// Deterministic stagecraft: a checkpoint names a background and the boundary switches to it.
export const ToggleBackground: Story = {
  args: { backgroundNames: ["tavern day.jpg", "landscape postapoc.jpg"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText("Add effect"), "Background");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.background).toEqual({ name: "tavern day.jpg" });
    const field = canvas.getByLabelText("Background file");
    await userEvent.clear(field);
    await userEvent.type(field, "royal.jpg");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.background).toEqual({ name: "royal.jpg" });
    await userEvent.click(canvas.getByRole("button", { name: "Remove Background" }));
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.background).toBeUndefined();
  },
};

// v2.7 02 C1: the story scenario has three states, inherit (off), clear (on and empty) and text.
export const ScenarioThreeStates: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.scenario).toBeUndefined();
    await userEvent.selectOptions(canvas.getByLabelText("Add effect"), "Scenario");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.scenario).toBe("");
    await expect(canvasElement.querySelector('[data-so="scenario-clear-note"]')).not.toBeNull();
    await userEvent.type(canvas.getByLabelText("Scenario text"), "The party waits at the city gate.");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.scenario).toBe("The party waits at the city gate.");
    await expect(canvasElement.querySelector('[data-so="scenario-clear-note"]')).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Remove Scenario" }));
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.scenario).toBeUndefined();
  },
};

// v2.4 plan 06 (X20): the preset is an overlay on this checkpoint's replies, and the editor says so.
export const PresetSaysOverlay: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText("Add effect"), "Preset");
    await userEvent.type(canvas.getByLabelText("Preset name"), "Artemis Cool");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.preset).toBe("Artemis Cool");
    await expect(canvas.getByText(/this checkpoint's replies only; your selected preset is untouched/)).toBeInTheDocument();
  },
};

export const AuthorNoteKeepsRole: Story = {
  beforeEach: () => {
    const story = sampleStory();
    story.checkpoints[0].effects = { author_note: { text: "Whisper.", position: "chat", depth: 2, role: "user" } };
    seedDraft(story);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Author note text"), "!");
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.author_note).toEqual({ text: "Whisper.!", position: "chat", depth: 2, role: "user" });
    await userEvent.click(canvas.getByLabelText("Inject blackboard"));
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.author_note).toEqual({ text: "Whisper.!", position: "chat", depth: 2, role: "user", inject_blackboard: true });
  },
};

export const ToggleTalkControl: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Talk control"));
    await expect(useDraftStore.getState().draft.checkpoints[0].talk_control).toEqual({});
    await userEvent.click(canvas.getByLabelText("LLM director picks the speaker"));
    await expect(useDraftStore.getState().draft.checkpoints[0].talk_control).toEqual({ director: true });
  },
};

export const CastChangesShowRosterIdsAsMembers: Story = {
  beforeEach: () => {
    const story = sampleStory();
    seedDraft({
      ...story,
      roster: [...story.roster, { id: "lord_vael", name: "Lord Vael" }, { id: "player", name: "The Apprentice", role: "player persona" }],
      checkpoints: story.checkpoints.map((checkpoint, index) => (index === 0 ? { ...checkpoint, effects: { cast_changes: { disable: ["lord_vael", "ghost"] } } } : checkpoint)),
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [, disableVael] = canvas.getAllByRole("checkbox", { name: "Lord Vael" });
    await expect(disableVael).toBeChecked();
    await expect(canvas.queryByRole("checkbox", { name: "The Apprentice" })).toBeNull();
    const unresolved = canvasElement.querySelector("[data-so='cast-unresolved']");
    await expect(unresolved?.textContent).toContain("ghost");
    await userEvent.click(within(unresolved as HTMLElement).getByRole("button", { name: "Remove" }));
    await expect(useDraftStore.getState().draft.checkpoints[0].effects?.cast_changes).toEqual({ enable: [], disable: ["Lord Vael"] });
  },
};

export const OffersAsRows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const id = useDraftStore.getState().draft.checkpoints[0].id;
    const offers = () => useDraftStore.getState().draft.checkpoints.find((checkpoint) => checkpoint.id === id)?.offers;
    await userEvent.click(canvas.getByRole("button", { name: "Add offer" }));
    await userEvent.type(canvas.getByLabelText("Offer 1 text"), "Ask about the debt");
    await userEvent.click(canvas.getByRole("button", { name: "Add offer" }));
    await userEvent.type(canvas.getByLabelText("Offer 2 text"), "Leave");
    await userEvent.click(canvas.getByRole("button", { name: "Move Offer 2 up" }));
    await expect(offers()?.map((offer) => offer.text)).toEqual(["Leave", "Ask about the debt"]);
    await userEvent.click(canvas.getByLabelText("Offer 1 needs"));
    await userEvent.type(canvas.getByLabelText("Offer 1 needs reason"), "Not yet");
    await expect(offers()?.[0].needs?.reason).toBe("Not yet");
    await userEvent.click(canvas.getByRole("button", { name: "Edit as JSON" }));
    await expect((canvas.getByLabelText("Offers as JSON") as HTMLTextAreaElement).value).toContain("Not yet");
    await userEvent.click(canvas.getByRole("button", { name: "Edit as rows" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove Offer 2" }));
    await expect(offers()).toHaveLength(1);
  },
};

export const SectionIndexNamesEverySection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const index = await canvas.findByRole("navigation", { name: /Sections of/ });
    await expect([...index.querySelectorAll("button")].map((button) => button.textContent))
      .toEqual(["Basics", "Player sees", "Pacing", "State", "Effects", "Cast", "Stretch", "Offers", "Discoveries", "Agency", "Scope"]);
    await expect(canvasElement.querySelectorAll("[data-so-section]").length).toBe(11);
  },
};

export const AuthorsDwellAndLeads: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /The Cache/ }));
    await userEvent.type(canvas.getByLabelText("Minimum player turns"), "3");
    await userEvent.type(canvas.getByLabelText("Stuck after"), "4");
    await userEvent.type(canvas.getByLabelText("Leads"), "a dockhand mentions the ledger{enter}fresh scratches by the back door");
    const draft = useDraftStore.getState().draft;
    const cache = draft.checkpoints.find((checkpoint) => checkpoint.name === "The Cache");
    await expect(cache?.min_turns).toBe(3);
    await expect(cache?.stuck_after).toBe(4);
    await expect(cache?.leads).toEqual(["a dockhand mentions the ledger", "fresh scratches by the back door"]);
    await expect(importDraft(exportDraft(draft))).toEqual(draft);
  },
};
