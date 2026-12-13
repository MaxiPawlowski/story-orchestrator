import type { Meta, StoryObj } from "@storybook/react";
import { expect, fn, userEvent, waitFor } from "@storybook/test";
import { DiscoveryCard } from "./DiscoveryCard";
import { fitsAt, VIEWPORTS } from "../../../.storybook/fit";

const meta: Meta<typeof DiscoveryCard> = {
  title: "Inline/InChat/DiscoveryCard",
  component: DiscoveryCard,
  args: { item: { key: "people:keeper:3", page: "people", name: "The keeper", first: true, facts: ["Keeps the gate keys."] }, onOpen: fn() },
};

export default meta;

type Story = StoryObj<typeof DiscoveryCard>;

export const NewPerson: Story = {
  play: async ({ canvasElement, args }) => {
    const card = canvasElement.querySelector<HTMLElement>('[data-so="discovery-card"]');
    await expect(card?.textContent).toContain("New in your journal");
    await expect(card?.textContent).toContain("Keeps the gate keys.");
    await userEvent.click(canvasElement.querySelector('[data-so="discovery-open"]') as HTMLElement);
    await expect(args.onOpen).toHaveBeenCalledTimes(1);
  },
};

export const MoreAboutAPlace: Story = {
  args: { item: { key: "places:mill:6", page: "places", name: "The old mill", first: false, facts: ["The wheel still turns at night.", "Someone oils the gears."] } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('[data-so="discovery-card"]')?.getAttribute("data-page")).toBe("places");
  },
};

const DOT = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export const WithFocusShot: Story = {
  args: { item: { key: "places:mill:7", page: "places", name: "The old mill", first: false, facts: ["A letter is pinned under the wheel."],
    images: [{ src: DOT, alt: "a torn letter sealed with black wax" }] } },
  play: async ({ canvasElement }) => {
    const image = canvasElement.querySelector<HTMLImageElement>('[data-so="discovery-focus"]');
    await expect(image?.getAttribute("alt")).toBe("a torn letter sealed with black wax");
  },
};

export const FocusShotNotPrepared: Story = {
  args: { item: { key: "places:mill:8", page: "places", name: "The old mill", first: false, facts: ["A letter is pinned under the wheel."],
    images: [{ src: "/so-missing-focus.png", alt: "a torn letter" }] } },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-so="discovery-focus"]')).toBeNull());
    await expect(canvasElement.querySelector('[data-so="discovery-card"]')?.textContent).toContain("A letter is pinned under the wheel.");
  },
};

const card = (canvasElement: HTMLElement) => canvasElement.querySelector('[data-so="discovery-card"]');

export const Phone: Story = fitsAt(VIEWPORTS.phone, card);
export const Wide: Story = fitsAt(VIEWPORTS.wide, card);
