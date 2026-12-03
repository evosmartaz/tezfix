'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Home } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

/** 404 inside the company panel frame (App UI.02 UX-W17): sidebar and header stay, "Ana səhifə" goes to the dashboard. */
export default function CompanyNotFound() {
  const t = useTranslations('panel.errorPage');
  const params = useParams<{ companyId?: string }>();
  const home = params?.companyId ? `/company/${params.companyId}` : '/company';
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 px-4 text-center" data-testid="company-not-found">
      <div className="text-[40px] leading-[48px] font-bold text-foreground">404</div>
      <h1 className="text-xl leading-[26px] font-bold">{t('notFoundTitle')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{t('notFoundDescription')}</p>
      <Link href={home} className={buttonVariants({ className: 'mt-2' })}>
        <Home className="size-4" aria-hidden />
        {t('backHome')}
      </Link>
    </div>
  );
}
