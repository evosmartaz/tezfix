import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE } from '@/lib/session/cookies';
import { companyDetails, legalContent, legalDocument, legalLocale, type LegalDocKey } from './content';
import { LegalPage } from './legal-page';

/** Next.js page props of the three legal routes. */
export type LegalRouteProps = { searchParams: Promise<{ lang?: string | string[] }> };

async function localeFor(props: LegalRouteProps) {
  const [{ lang }, store] = await Promise.all([props.searchParams, cookies()]);
  return legalLocale(lang, store.get(LOCALE_COOKIE)?.value);
}

export async function legalMetadata(doc: LegalDocKey, props: LegalRouteProps): Promise<Metadata> {
  const locale = await localeFor(props);
  // Public pages that Google Play and the apps link to: unlike the panels, they may be indexed, and the tab title names
  // the service, not the admin panel (title.absolute skips the panel layout's title template).
  return { title: { absolute: `${legalContent(locale)[doc].title} · TezFiks` }, robots: { index: true, follow: true } };
}

export async function renderLegal(doc: LegalDocKey, props: LegalRouteProps) {
  const locale = await localeFor(props);
  const company = companyDetails();
  const view = legalDocument(doc, locale, company);
  return <LegalPage view={view} showDraft={Object.values(company).some((v) => v === null)} />;
}
