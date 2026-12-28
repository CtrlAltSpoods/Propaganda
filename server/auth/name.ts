/** Tidies text typed by players: one line, no invisible characters, at most `max` long. */
export function cleanName(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value
    .slice(0, 1000)
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    // Control, direction-changing and unassigned characters.
    .replace(/\p{C}/gu, '')
    // Stacks of accents that would spill over other text.
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim();
  let out = '';
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out.trim();
}
