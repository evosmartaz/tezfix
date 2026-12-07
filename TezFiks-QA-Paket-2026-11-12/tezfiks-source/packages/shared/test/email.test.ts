import { describe, expect, it } from 'vitest';
import { maskEmail, normalizeEmail } from '../src/email';

describe('normalizeEmail', () => {
  it('trims and lower-cases a valid address', () => {
    expect(normalizeEmail('  Nizami.Aliyev@Gmail.COM ')).toBe('nizami.aliyev@gmail.com');
    expect(normalizeEmail('usta+test@mail.ru')).toBe('usta+test@mail.ru');
    expect(normalizeEmail('a@b.co')).toBe('a@b.co');
    expect(normalizeEmail('info@sub.example.az')).toBe('info@sub.example.az');
  });

  it('rejects things that are not an address', () => {
    for (const bad of ['', '   ', 'nizami', 'nizami@', '@gmail.com', 'nizami@gmail', 'ni zami@gmail.com', 'a@b@c.com', 'a@b.c', 'a@.com', 'a@b..com']) {
      expect(normalizeEmail(bad), bad).toBeNull();
    }
  });

  it('rejects over-long addresses', () => {
    expect(normalizeEmail(`${'a'.repeat(65)}@gmail.com`)).toBeNull();
    expect(normalizeEmail(`a@${'b'.repeat(250)}.com`)).toBeNull();
  });
});

describe('maskEmail', () => {
  it('keeps the first two letters and the domain', () => {
    expect(maskEmail('nizami@gmail.com')).toBe('ni***@gmail.com');
    expect(maskEmail('a@b.co')).toBe('a***@b.co');
    expect(maskEmail('broken')).toBe('***');
  });
});
