import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Home } from 'lucide-react';
import { BrandMark } from '@/components/brand-mark';
import { buttonVariants } from '@/components/ui/button';

/** Root 404 (outside any panel): logo, "404", the message and "Ana səhifə" (App UI.02 UX-W17). */
export default async function NotFound() {
  const t = await getTranslations('panel.errorPage');
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-4 text-center">
      <BrandMark className="mb-2 size-10 rounded-xl" />
      <div className="text-[40px] leading-[48px] font-bold text-foreground">404</div>
      <h1 className="text-xl leading-[26px] font-bold">{t('notFoundTitle')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{t('notFoundDescription')}</p>
      <Link href="/" className={buttonVariants({ className: 'mt-2' })}>
        <Home className="size-4" aria-hidden />
        {t('backHome')}
      </Link>
    </main>
  );
}
