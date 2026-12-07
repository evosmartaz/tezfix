import { describe, expect, it } from 'vitest';
import { LOCALES } from '@tezfiks/shared';
import {
  COMPANY_FIELDS,
  LEGAL_DOCS,
  companyDetails,
  fillPlaceholders,
  legalContent,
  legalDocument,
  legalLocale,
  legalUrl,
  parseBody,
  type CompanyDetails,
} from '@/features/legal/content';

const FULL: CompanyDetails = {
  company: 'TezFiks MMC',
  taxId: '1234567890',
  address: 'Bakı, Nizami küç. 1',
  email: 'privacy@tezfiks.test',
  phone: '+994 12 000 00 00',
};
const EMPTY: CompanyDetails = { company: null, taxId: null, address: null, email: null, phone: null };

describe('legal pages: content', () => {
  it('parses paragraphs and "- " bullet lists', () => {
    expect(parseBody('First line\nsame paragraph\n\nIntro:\n- one\n- two\nAfter list\n\n- only')).toEqual([
      { kind: 'p', text: 'First line same paragraph' },
      { kind: 'p', text: 'Intro:' },
      { kind: 'ul', items: ['one', 'two'] },
      { kind: 'p', text: 'After list' },
      { kind: 'ul', items: ['only'] },
    ]);
    expect(parseBody('  \n\n ')).toEqual([]);
  });

  it('fills company details and page URLs, and marks missing details visibly', () => {
    const az = legalContent('az');
    const text = 'Write to {{email}} ({{ company }}), see {{privacyUrl}} and {{deleteUrl}}; {{unknown}} stays.';
    expect(fillPlaceholders(text, az, FULL, 'az')).toBe(
      'Write to privacy@tezfiks.test (TezFiks MMC), see https://evosmart.az/tezfix/privacy?lang=az and ' +
        'https://evosmart.az/tezfix/delete-account?lang=az; {{unknown}} stays.',
    );
    const missing = fillPlaceholders('{{email}}', az, EMPTY, 'az');
    expect(missing).toBe(az.meta.missing.replace('{{field}}', az.fields.email));
    expect(missing).not.toContain('{{');
  });

  it('reads the company details from LEGAL_* (phone falls back to SUPPORT_PHONE)', () => {
    expect(companyDetails({ LEGAL_COMPANY_NAME: ' TezFiks MMC ', LEGAL_EMAIL: '', SUPPORT_PHONE: '+994120000000' } as unknown as NodeJS.ProcessEnv)).toEqual({
      company: 'TezFiks MMC',
      taxId: null,
      address: null,
      email: null,
      phone: '+994120000000',
    });
    expect(companyDetails({ LEGAL_PHONE: '+994501112233', SUPPORT_PHONE: '+994120000000' } as unknown as NodeJS.ProcessEnv).phone).toBe('+994501112233');
  });

  it('picks the language from ?lang=, then the cookie, then az', () => {
    expect(legalLocale('ru', 'en')).toBe('ru');
    expect(legalLocale(['en', 'ru'], undefined)).toBe('en');
    expect(legalLocale('xx', 'en')).toBe('en');
    expect(legalLocale(undefined, undefined)).toBe('az');
    expect(legalUrl('terms')).toBe('https://evosmart.az/tezfix/terms');
  });

  it('every document exists in az, ru and en with the same sections and no unfilled placeholder', () => {
    for (const doc of LEGAL_DOCS) {
      const ids = LOCALES.map((l) => legalDocument(doc, l, FULL).sections.map((s) => s.id));
      expect(ids[0].length, doc).toBeGreaterThanOrEqual(3);
      for (const other of ids.slice(1)) expect(other).toEqual(ids[0]);
      for (const locale of LOCALES) {
        const view = legalDocument(doc, locale, FULL);
        expect(view.title.trim(), `${doc}/${locale}`).not.toBe('');
        expect(view.nav.filter((n) => n.current).map((n) => n.doc)).toEqual([doc]);
        const all = JSON.stringify(view);
        expect(all, `${doc}/${locale}`).not.toMatch(/\{\{|\}\}/);
        for (const s of view.sections) expect(s.blocks.length, `${doc}/${locale}/${s.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('the deletion page names the contact e-mail and the privacy policy names the company (Google Play requirements)', () => {
    for (const locale of LOCALES) {
      expect(JSON.stringify(legalDocument('deleteAccount', locale, FULL))).toContain(FULL.email);
      const privacy = JSON.stringify(legalDocument('privacy', locale, FULL));
      for (const field of ['company', 'email'] as const) expect(privacy, `${locale}/${field}`).toContain(FULL[field]);
    }
    expect(COMPANY_FIELDS).toHaveLength(5);
  });
});
