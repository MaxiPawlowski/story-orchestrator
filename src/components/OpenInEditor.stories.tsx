import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, within } from "@storybook/test";
import { OpenInEditor, type LoreOpener } from "./OpenInEditor";

const opener = (prepare: LoreOpener["prepare"]): LoreOpener => ({ prepare: fn(prepare), show: fn(async (prepared) => ({ ok: true as const, ...prepared })) });

const meta: Meta<typeof OpenInEditor> = {
  title: "Author/OpenInEditor",
  component: OpenInEditor,
};

export default meta;

type Story = StoryObj<typeof OpenInEditor>;

export const Entry: Story = {
  args: { target: { lorebook: "Story Lore", uid: 12, comment: "The harbour" }, opener: opener(async (target) => ({ ok: true, book: target.lorebook, uid: target.uid ?? null })) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open \"The harbour\" in Story Lore in the lorebook editor" }));
    await expect(args.opener?.show).toHaveBeenCalledWith({ book: "Story Lore", uid: 12 });
    await expect(canvas.queryByRole("status")).toBeNull();
  },
};

export const MissingBook: Story = {
  args: { target: { lorebook: "Gone" }, opener: opener(async () => ({ ok: false, reason: "There is no lorebook named \"Gone\"." })) },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Open Gone in the lorebook editor" }));
    await expect(await canvas.findByRole("status")).toHaveTextContent("There is no lorebook named \"Gone\".");
    await expect(args.opener?.show).not.toHaveBeenCalled();
  },
};
