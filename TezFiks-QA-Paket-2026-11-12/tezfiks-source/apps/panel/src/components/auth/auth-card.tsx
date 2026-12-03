import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { LanguageSwitcher } from '@/components/language-switcher';

/**
 * Centered card used by the login pages and the invite landing (App UI.02 W6): logo square + "TezFiks · {brand}",
 * then the H1 ("Daxil olun") and a muted subtitle.
 */
export function AuthCard({
  title,
  subtitle,
  brand,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Panel name after "TezFiks · " in the brand row (e.g. "Şirkət paneli"). */
  brand?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 py-12">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-sm font-semibold text-foreground">
              TezFiks
              {brand ? <span className="font-normal text-muted-foreground"> · {brand}</span> : null}
            </span>
          </div>
          <h1 className="mt-6 text-[26px] leading-8 font-bold tracking-tight">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {children}
      </div>
      <LanguageSwitcher />
    </main>
  );
}
