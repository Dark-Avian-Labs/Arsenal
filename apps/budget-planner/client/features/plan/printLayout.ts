// ponytail: floor is 6.5pt. A month that still overflows an A5 landscape page continues on the next page instead of going smaller. Upgrade path is a third column, not a lower floor.
export const PRINT_FONT_START_PT = 8.5;
export const PRINT_FONT_FLOOR_PT = 6.5;
const PRINT_FONT_STEP_PT = 0.5;
// A longer name may ellipsize. A shorter one, or a clipped amount, day, or account, means the type is too big.
export const PRINT_NAME_KEEP_CHARS = 24;

export function stepPrintFont(pt: number): number | null {
  if (pt <= PRINT_FONT_FLOOR_PT) return null;
  return Math.max(PRINT_FONT_FLOOR_PT, pt - PRINT_FONT_STEP_PT);
}

/** Split sections into two columns with about the same number of lines. */
export function splitPrintSections<Row, Section extends { rows: Row[] }>(
  sections: readonly Section[],
): [Section[], Section[]] {
  const lines = (section: Section) => section.rows.length + 1;
  const half = sections.reduce((sum, section) => sum + lines(section), 0) / 2;
  const left: Section[] = [];
  const right: Section[] = [];
  let used = 0;

  for (const section of sections) {
    if (used >= half && left.length > 0) {
      right.push(section);
      continue;
    }

    const room = half - used;
    if (lines(section) <= room || section.rows.length <= 1) {
      left.push(section);
      used += lines(section);
      continue;
    }

    const rowTake = Math.min(section.rows.length - 1, Math.max(1, Math.floor(room)));
    left.push({ ...section, rows: section.rows.slice(0, rowTake) });
    right.push({ ...section, rows: section.rows.slice(rowTake) });
    used += rowTake + 1;
  }

  return [left, right];
}
