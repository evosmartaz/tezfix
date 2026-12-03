import type { TFunction } from 'i18next';

const MARK = '\u0001';

/** A plain piece of a translated sentence, or the place where slot `slot` goes. */
export type TextPart = string | { slot: string };

/**
 * Translates `key` with each name in `slots` interpolated as a marker and splits the sentence there, so a screen can
 * draw that slot as its own element (the bold phone number in A2, the underlined links in A1) wherever each language
 * puts it. Other interpolation values go in `values`.
 */
export function translateParts(t: TFunction, key: string, slots: string[], values: Record<string, unknown> = {}): TextPart[] {
  const marked = Object.fromEntries(slots.map((s) => [s, `${MARK}${s}${MARK}`]));
  const text = String(t(key, { ...values, ...marked }));
  // "a␁phone␁b" splits into ["a", "phone", "b"]: odd positions are slot names, even ones plain text.
  return text
    .split(MARK)
    .map((chunk, i): TextPart => (i % 2 === 1 ? { slot: chunk } : chunk))
    .filter((p) => p !== '');
}
