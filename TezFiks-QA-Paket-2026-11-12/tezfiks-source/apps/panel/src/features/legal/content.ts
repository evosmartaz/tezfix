/**
 * Public legal pages (privacy policy, terms of use, account deletion) required by Google Play for both apps.
 * The texts live in `@tezfiks/i18n/locales/<lng>/legal.json` (az, ru, en with identical keys); the company's details come
 * from the panel environment (LEGAL_*), so changing them needs no code change.
 *
 * Body format in legal.json: paragraphs separated by a blank line; lines starting with "- " form a bullet list.
 * Placeholders: {{company}} {{taxId}} {{address}} {{email}} {{phone}} {{privacyUrl}} {{termsUrl}} {{deleteUrl}}.
 */
import az from '@tezfiks/i18n/locales/az/legal.json';
import ru from '@tezfiks/i18n/locales/ru/legal.json';
import en from '@tezfiks/i18n/locales/en/legal.json';
import { LOCALES, type Locale } from '@tezfiks/shared';
import { LEGAL_PUBLIC_BASE_URL } from '@/lib/env';
import { resolveLocale } from '@/i18n/config';

export const LEGAL_DOCS = ['privacy', 'terms', 'deleteAccount'] as const;
export type LegalDocKey = (typeof LEGAL_DOCS)[number];

/** Paths under the panel basePath (/tezfix). */
export const LEGAL_PATHS: Record<LegalDocKey, string> = {
  privacy: '/privacy',
  terms: '/terms',
  deleteAccount: '/delete-account',
};

export const COMPANY_FIELDS = ['company', 'taxId', 'address', 'email', 'phone'] as const;
export type CompanyField = (typeof COMPANY_FIELDS)[number];
export type CompanyDetails = Record<CompanyField, string | null>;

interface LegalSectionText {
  title: string;
  body: string;
}
interface LegalDocText {
  title: string;
  intro: string;
  sections: Record<string, LegalSectionText>;
}
export interface LegalContent {
  meta: { updated: string; language: string; missing: string; draft: string };
  fields: Record<CompanyField, string>;
  nav: Record<LegalDocKey, string>;
  privacy: LegalDocText;
  terms: LegalDocText;
  deleteAccount: LegalDocText;
}

const CONTENT: Record<Locale, LegalContent> = { az, ru, en } as Record<Locale, LegalContent>;

export function legalContent(locale: Locale): LegalContent {
  return CONTENT[locale];
}

/** `?lang=` wins (links from the apps and from Google Play), then the panel's locale cookie, then az. */
export function legalLocale(lang: string | string[] | undefined, cookieValue: string | undefined): Locale {
  const fromQuery = Array.isArray(lang) ? lang[0] : lang;
  if (fromQuery && (LOCALES as readonly string[]).includes(fromQuery)) return fromQuery as Locale;
  return resolveLocale(cookieValue);
}

/** Company details from the environment; LEGAL_PHONE falls back to SUPPORT_PHONE. Empty values are null. */
export function companyDetails(env: NodeJS.ProcessEnv = process.env): CompanyDetails {
  const v = (s: string | undefined) => (s && s.trim() ? s.trim() : null);
  return {
    company: v(env.LEGAL_COMPANY_NAME),
    taxId: v(env.LEGAL_TAX_ID),
    address: v(env.LEGAL_ADDRESS),
    email: v(env.LEGAL_EMAIL),
    phone: v(env.LEGAL_PHONE) ?? v(env.SUPPORT_PHONE),
  };
}

export function legalUrl(doc: LegalDocKey, locale?: Locale): string {
  return `${LEGAL_PUBLIC_BASE_URL}${LEGAL_PATHS[doc]}${locale ? `?lang=${locale}` : ''}`;
}

/** Replaces the placeholders; a company field that is not configured shows meta.missing ("[e-poçt göstərilməyib]"). */
export function fillPlaceholders(text: string, content: LegalContent, company: CompanyDetails, locale: Locale): string {
  const urls: Record<string, string> = {
    privacyUrl: legalUrl('privacy', locale),
    termsUrl: legalUrl('terms', locale),
    deleteUrl: legalUrl('deleteAccount', locale),
  };
  return text.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (whole, key: string) => {
    if (key in urls) return urls[key];
    if ((COMPANY_FIELDS as readonly string[]).includes(key)) {
      const field = key as CompanyField;
      return company[field] ?? content.meta.missing.replace(/\{\{\s*field\s*\}\}/g, content.fields[field]);
    }
    return whole;
  });
}

export type LegalBlock = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };

/** Paragraphs split on blank lines; consecutive "- " lines become one list; other lines of a paragraph are joined. */
export function parseBody(body: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  for (const chunk of body.split(/\r?\n\s*\r?\n/)) {
    let para: string[] = [];
    let list: string[] = [];
    const flushPara = () => {
      if (para.length) blocks.push({ kind: 'p', text: para.join(' ') });
      para = [];
    };
    const flushList = () => {
      if (list.length) blocks.push({ kind: 'ul', items: list });
      list = [];
    };
    for (const raw of chunk.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('- ')) {
        flushPara();
        list.push(line.slice(2).trim());
      } else {
        flushList();
        para.push(line);
      }
    }
    flushPara();
    flushList();
  }
  return blocks;
}

export interface LegalDocumentView {
  doc: LegalDocKey;
  locale: Locale;
  title: string;
  intro: string;
  updated: string;
  languageLabel: string;
  draftNotice: string;
  nav: { doc: LegalDocKey; label: string; href: string; current: boolean }[];
  sections: { id: string; title: string; blocks: LegalBlock[] }[];
}

/** Everything a legal page renders, with placeholders filled in. */
export function legalDocument(doc: LegalDocKey, locale: Locale, company: CompanyDetails): LegalDocumentView {
  const content = legalContent(locale);
  const fill = (s: string) => fillPlaceholders(s, content, company, locale);
  const text = content[doc];
  return {
    doc,
    locale,
    title: fill(text.title),
    intro: fill(text.intro),
    updated: content.meta.updated,
    languageLabel: content.meta.language,
    draftNotice: content.meta.draft,
    nav: LEGAL_DOCS.map((d) => ({ doc: d, label: content.nav[d], href: `${LEGAL_PATHS[d]}?lang=${locale}`, current: d === doc })),
    sections: Object.entries(text.sections).map(([id, s]) => ({
      id,
      title: fill(s.title),
      blocks: parseBody(fill(s.body)),
    })),
  };
}
