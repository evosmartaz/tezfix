import Link from 'next/link';
import { LOCALES } from '@tezfiks/shared';
import { BrandMark } from '@/components/brand-mark';
import { cn } from '@/lib/utils';
import { LEGAL_PATHS, type LegalDocumentView } from './content';

/**
 * A public legal document (privacy policy, terms of use, account deletion): brand row, az/ru/en switch (?lang=), links
 * between the three documents, then the text. `showDraft` puts a note on top while the company details are not configured.
 */
export function LegalPage({ view, showDraft }: { view: LegalDocumentView; showDraft: boolean }) {
  return (
    <main lang={view.locale} className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-sm font-semibold">TezFiks</span>
          </div>
          <nav aria-label={view.languageLabel} className="flex items-center gap-1">
            {LOCALES.map((l) => (
              <Link
                key={l}
                href={`${LEGAL_PATHS[view.doc]}?lang=${l}`}
                aria-current={l === view.locale ? 'true' : undefined}
                className={cn(
                  'rounded px-2 py-1 text-xs font-semibold uppercase transition-colors',
                  l === view.locale ? 'bg-ink text-white' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {l}
              </Link>
            ))}
          </nav>
        </div>
        <nav className="mx-auto flex max-w-3xl gap-5 overflow-x-auto px-4 text-sm">
          {view.nav.map((n) => (
            <Link
              key={n.doc}
              href={n.href}
              aria-current={n.current ? 'page' : undefined}
              className={cn(
                'shrink-0 border-b-2 pb-2.5 whitespace-nowrap transition-colors',
                n.current ? 'border-ink font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
      </header>

      <article className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        {showDraft ? (
          <p role="note" className="mb-6 rounded-md border border-border bg-muted p-3 text-sm text-muted-foreground">
            {view.draftNotice}
          </p>
        ) : null}
        <h1 className="text-[28px] leading-9 font-bold tracking-tight">{view.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{view.updated}</p>
        <p className="mt-6 text-base leading-7">{view.intro}</p>
        {view.sections.map((s) => (
          <section key={s.id} id={s.id} className="mt-9">
            <h2 className="text-lg leading-7 font-semibold">{s.title}</h2>
            {s.blocks.map((b, i) =>
              b.kind === 'p' ? (
                <p key={i} className="mt-3 leading-7">
                  {b.text}
                </p>
              ) : (
                <ul key={i} className="mt-3 list-disc space-y-1.5 pl-6 leading-7">
                  {b.items.map((item, j) => (
                    <li key={j}>{item}</li>
                  ))}
                </ul>
              ),
            )}
          </section>
        ))}
      </article>
    </main>
  );
}
