import { useEffect, useState } from "react";

export interface PanelBox { left: number; right: number; width: number; height: number }
export interface StageBand { left: number; right: number }

export const PANEL_IDS = ["left-nav-panel", "right-nav-panel"] as const;
const NO_BAND: StageBand = { left: 0, right: 0 };
const MIN_SHARE = 0.4;
const CROWD = 4;
const FOCUS_GROWTH = 1.35;
const MAX_WIDTH = 34;

export function stageBand(viewport: number, panels: readonly PanelBox[]): StageBand {
  let left = 0;
  let right = 0;
  for (const panel of panels) {
    if (panel.width <= 0 || panel.height <= 0 || panel.right <= 0 || panel.left >= viewport) continue;
    if ((panel.left + panel.right) / 2 < viewport / 2) left = Math.max(left, Math.min(panel.right, viewport));
    else right = Math.max(right, viewport - Math.max(panel.left, 0));
  }
  return viewport - left - right < viewport * MIN_SHARE ? NO_BAND : { left: Math.round(left), right: Math.round(right) };
}

export const crowdFocusWidth = (width: number, count: number): number => (count >= CROWD ? Math.min(MAX_WIDTH, width * FOCUS_GROWTH) : width);

const readBand = (): StageBand => {
  const panels = PANEL_IDS.flatMap((id) => {
    const element = document.getElementById(id);
    if (!element) return [];
    const box = element.getBoundingClientRect();
    return [{ left: box.left, right: box.right, width: box.width, height: box.height }];
  });
  return stageBand(window.innerWidth, panels);
};

export function useStageBand(active: boolean): StageBand {
  const [band, setBand] = useState<StageBand>(NO_BAND);
  useEffect(() => {
    if (!active) { setBand(NO_BAND); return; }
    const update = () => {
      const next = readBand();
      setBand((current) => (current.left === next.left && current.right === next.right ? current : next));
    };
    update();
    const panels = PANEL_IDS.map((id) => document.getElementById(id)).filter((element): element is HTMLElement => Boolean(element));
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    const classes = typeof MutationObserver === "undefined" ? null : new MutationObserver(update);
    for (const panel of panels) {
      resize?.observe(panel);
      classes?.observe(panel, { attributes: true, attributeFilter: ["class", "style"] });
    }
    window.addEventListener("resize", update);
    return () => {
      resize?.disconnect();
      classes?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [active]);
  return band;
}
