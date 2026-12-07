import { sheetCeiling } from "@runtime/panelGeometry";

export interface CardAnchor {
  top: number;
  left: number;
  width: number;
}

export interface CardPlace {
  stage: boolean;
  room: number;
  left: number;
  top: number;
  width: number;
}

export const CARD_GAP = 4;

export const cardRoom = (hudTop: number, clipTop: number): number => Math.max(120, Math.floor(hudTop - clipTop - 8));

export const cardPlace = (anchor: CardAnchor, clipTop: number, barBottom: number | null, splitStage: boolean): CardPlace => {
  const ceiling = sheetCeiling(clipTop, barBottom, splitStage);
  return {
    stage: ceiling < clipTop,
    room: cardRoom(anchor.top, ceiling),
    left: Math.max(0, Math.round(anchor.left)),
    top: Math.max(0, Math.round(anchor.top - CARD_GAP)),
    width: Math.max(0, Math.round(anchor.width)),
  };
};
