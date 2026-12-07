export interface LoreOverlayRow {
  lorebook: string;
  uid: number;
  comment: string;
  content: string;
  disabled: boolean;
  keys?: string[];
  created?: true;
}
