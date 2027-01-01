import type { PayoutMethodType } from '@tezfiks/shared';

const MASK = '••••';

/** Luhn checksum over a digit string. */
export function luhnValid(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export const AZ_IBAN_RE = /^AZ\d{2}[A-Z]{4}[A-Z0-9]{20}$/;

/**
 * ISO 13616 check digits of a compact upper-case IBAN: the first four characters go to the end, letters count as
 * A = 10 ... Z = 35, and the resulting number must leave 1 when divided by 97. Catches a mistyped or swapped character.
 */
export function ibanChecksumValid(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
  let remainder = 0;
  for (const ch of iban.slice(4) + iban.slice(0, 4)) {
    const code = ch.charCodeAt(0);
    // A digit shifts the number by one decimal place, a letter (two digits) by two.
    remainder = code >= 65 ? (remainder * 100 + (code - 55)) % 97 : (remainder * 10 + (code - 48)) % 97;
  }
  return remainder === 1;
}

/**
 * Validates a payout card or IBAN and returns only its masked form (the full number is never stored):
 * card (Luhn-valid, 16-19 digits) -> "•••• 4242"; IBAN (AZ + 2 check digits + 4 letters + 20 alphanumerics, check digits
 * valid) -> "AZ21 •••• 1234". Returns null when invalid.
 */
export function maskPayoutNumber(type: PayoutMethodType, raw: string): string | null {
  const compact = raw.replace(/[\s-]/g, '');
  if (type === 'CARD') {
    if (!/^\d{16,19}$/.test(compact) || !luhnValid(compact)) return null;
    return `${MASK} ${compact.slice(-4)}`;
  }
  const iban = compact.toUpperCase();
  if (!AZ_IBAN_RE.test(iban) || !ibanChecksumValid(iban)) return null;
  return `${iban.slice(0, 4)} ${MASK} ${iban.slice(-4)}`;
}
