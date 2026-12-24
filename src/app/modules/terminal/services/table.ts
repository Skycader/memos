/**
 * Plain text tables for the terminal. Pure: no Angular, no database.
 *
 *   id    Original  Translation
 *   ────  ────────  ───────────
 *   aB3x  Un chat   A cat
 *
 * Columns are aligned by the width a monospace font gives them (an emoji is two cells wide, a
 * combining mark none). There are no vertical bars: the box characters of a font do not reach the
 * edges of a row, so a table with them has gaps; the horizontal rule under the header is fine.
 */

/** the gap between two columns */
const GAP = '  ';

/**
 * How many cells of a monospace line a text takes: an emoji or a CJK letter is 2, a combining mark
 * or a joiner 0, a pair of regional indicators (a flag) 2 in all, everything else 1
 */
export function cellWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    if (code >= 0x1f1e6 && code <= 0x1f1ff) width += 1;
    else if (
      (code >= 0x300 && code <= 0x36f) ||
      code === 0x200d ||
      (code >= 0xfe00 && code <= 0xfe0f)
    )
      width += 0;
    else if (
      code >= 0x1f000 ||
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe4f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6)
    )
      width += 2;
    else width += 1;
  }
  return width;
}

/**
 * A text for one cell: line breaks and runs of spaces become one space, and what does not fit
 * `width` is cut with `…`
 */
export function fit(text: string, width: number): string {
  const plain = text.replace(/\s+/g, ' ').trim();
  if (cellWidth(plain) <= width) return plain;
  let out = '';
  for (const char of plain) {
    if (cellWidth(out + char) > width - 1) break;
    out += char;
  }
  return out + '…';
}

/**
 * The lines of a table: the header, a rule of `─` under every column, the rows
 * @param align `r` right-aligns a column (numbers, times); `l` is the default
 * @param width the widest a cell may be, longer texts are cut (see fit); a number for all the
 * columns or one number per column
 */
export function renderTable(
  head: string[],
  rows: string[][],
  align: ('l' | 'r')[] = [],
  width: number | number[] = 40
): string[] {
  const limit = (at: number) => (Array.isArray(width) ? (width[at] ?? 40) : width);
  const cells = rows.map((row) => head.map((_, at) => fit(row[at] ?? '', limit(at))));
  const sizes = head.map((title, at) =>
    Math.max(cellWidth(title), ...cells.map((row) => cellWidth(row[at])))
  );
  const pad = (text: string, at: number) => {
    const gap = ' '.repeat(sizes[at] - cellWidth(text));
    return align[at] === 'r' ? gap + text : text + gap;
  };
  const line = (row: string[]) => row.map(pad).join(GAP).trimEnd();
  return [line(head), sizes.map((size) => '─'.repeat(size)).join(GAP), ...cells.map(line)];
}
