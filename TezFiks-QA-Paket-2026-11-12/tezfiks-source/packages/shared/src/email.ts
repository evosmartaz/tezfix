/** Lengths from RFC 5321: 254 characters for the whole address, 64 for the part before "@". */
const MAX_EMAIL = 254;
const MAX_LOCAL = 64;
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/;

/**
 * Normalizes a login email: trimmed and lower-cased, or null when it is not an address.
 * Dots and "+tags" are kept: on most providers they are different mailboxes, and the user types what they read.
 */
export function normalizeEmail(input: string): string | null {
  const s = (input ?? '').trim().toLowerCase();
  if (!s || s.length > MAX_EMAIL) return null;
  const at = s.lastIndexOf('@');
  if (at < 1 || at > MAX_LOCAL) return null;
  return EMAIL_RE.test(s) ? s : null;
}

/** For logs and support screens: "ni***@gmail.com". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}
