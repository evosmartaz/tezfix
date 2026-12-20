/**
 * ISO 13616 IBAN check digits (mod 97): the first four characters move to the end, letters become 10..35, and the
 * resulting number must leave 1 when divided by 97. Catches a mistyped digit that the format alone lets through
 * (TZ-023: "AZ21NABZ00000000137010001945" passed the regex and the weekly payout would have failed).
 * Expects a compact, upper-case IBAN; anything with other characters is invalid.
 */
export function ibanChecksumValid(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    // '0'..'9' stay one digit; 'A'..'Z' are 10..35 (two digits).
    const value = code >= 65 ? String(code - 55) : ch;
    for (const digit of value) rest = (rest * 10 + (digit.charCodeAt(0) - 48)) % 97;
  }
  return rest === 1;
}
