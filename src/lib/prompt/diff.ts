import { diffWordsWithSpace } from "diff";
import { SECTION_IDS, TARGETS, type SectionId, type Sections, type TargetId } from "./sections";

export interface Piece {
  text: string;
  changed: boolean;
}

export interface SectionDiff {
  id: SectionId;
  label: string;
  same: boolean;
  before: Piece[];
  after: Piece[];
}

/** Word-by-word comparison, kept apart so each side can be read on its own. */
export function diffText(before: string, after: string): { before: Piece[]; after: Piece[] } {
  // The timeout keeps two very long, unrelated texts from freezing the page.
  const parts = diffWordsWithSpace(before, after, { timeout: 400 });
  if (!parts) {
    return { before: [{ text: before, changed: true }], after: [{ text: after, changed: true }] };
  }
  return {
    before: parts.filter((p) => !p.added).map((p) => ({ text: p.value, changed: Boolean(p.removed) })),
    after: parts.filter((p) => !p.removed).map((p) => ({ text: p.value, changed: Boolean(p.added) })),
  };
}

export function diffSections(before: Sections, after: Sections, target: TargetId): SectionDiff[] {
  return TARGETS[target].order
    .filter((id) => SECTION_IDS.includes(id) && (before[id].trim() || after[id].trim()))
    .map((id) => ({
      id,
      label: TARGETS[target].sections[id].label,
      same: before[id] === after[id],
      ...diffText(before[id], after[id]),
    }));
}
