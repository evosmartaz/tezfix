import type { PayoutMethodType } from '@tezfiks/shared';

/**
 * Same rules as the server (apps/api payout-method.ts): Luhn card 16-19 digits; AZ IBAN = AZ + 2 check digits + 4 letters
 * + 20 alphanumerics, and the check digits must be right (ISO 13616 mod 97, TZ-023).
 */
export const AZ_IBAN_RE = /^AZ\d{2}[A-Z]{4}[A-Z0-9]{20}$/;

/** An IBAN is 15 to 34 characters: country, two check digits, then the account part. */
const IBAN_SHAPE_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/**
 * ISO 13616 check digits of an IBAN (upper case, no spaces: see sanitizeIban). The first four characters move to the
 * end, letters count as numbers (A = 10 … Z = 35) and the whole number must leave 1 when divided by 97. The remainder
 * is carried character by character, so the 30-digit number never has to fit into a JS number. It does for an IBAN
 * what Luhn does for a card: one mistyped digit is always caught, and so is nearly every swap of two neighbours.
 */
export function ibanChecksumValid(iban: string): boolean {
  if (!IBAN_SHAPE_RE.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    // '0'..'9' → 0..9 (one decimal digit), 'A'..'Z' → 10..35 (two decimal digits)
    const value = code >= 65 ? code - 55 : code - 48;
    remainder = (value > 9 ? remainder * 100 + value : remainder * 10 + value) % 97;
  }
  return remainder === 1;
}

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

/** Card input: digits only, at most 19. */
export function sanitizeCardNumber(text: string): string {
  return (text ?? '').replace(/\D/g, '').slice(0, 19);
}

/** "4242424242424242" → "4242 4242 4242 4242". */
export function formatCardNumber(digits: string): string {
  return sanitizeCardNumber(digits).replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** IBAN input: uppercase letters and digits, at most 28. */
export function sanitizeIban(text: string): string {
  return (text ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 28);
}

/** "AZ21NABZ00000000137010001944" → "AZ21 NABZ 0000 0000 1370 1000 1944". */
export function formatIban(iban: string): string {
  return sanitizeIban(iban).replace(/(.{4})(?=.)/g, '$1 ');
}

export interface PayoutForm {
  type: PayoutMethodType;
  number: string;
  holderName: string;
}

export type PayoutField = 'number' | 'holderName';

/** Validates the payout card / IBAN form; returns the PUT /pro/payout-method body (unformatted number). */
export function validatePayoutForm(form: PayoutForm): {
  errors: Partial<Record<PayoutField, 'invalidCard' | 'invalidIban' | 'holderRequired'>>;
  body: PayoutForm | null;
} {
  const errors: Partial<Record<PayoutField, 'invalidCard' | 'invalidIban' | 'holderRequired'>> = {};
  let number: string;
  if (form.type === 'CARD') {
    number = sanitizeCardNumber(form.number);
    if (number.length < 16 || !luhnValid(number)) errors.number = 'invalidCard';
  } else {
    number = sanitizeIban(form.number);
    if (!AZ_IBAN_RE.test(number) || !ibanChecksumValid(number)) errors.number = 'invalidIban';
  }
  const holderName = (form.holderName ?? '').trim().replace(/\s+/g, ' ');
  if (holderName.length < 3 || holderName.length > 100) errors.holderName = 'holderRequired';
  return Object.keys(errors).length ? { errors, body: null } : { errors, body: { type: form.type, number, holderName } };
}
