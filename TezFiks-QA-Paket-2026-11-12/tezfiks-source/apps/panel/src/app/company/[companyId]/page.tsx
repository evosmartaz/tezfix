import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Plus, Radio } from 'lucide-react';
import { api } from '@tezfiks/shared';
import { PageHeader } from '@/components/page-header';
import { StatCard } from '@/components/stat-card';
import { buttonVariants } from '@/components/ui/button';
import { CompanyLiveRefresh } from '@/features/company/components/live-refresh';
import { CompanyLoadError } from '@/features/company/components/load-error';
import { RecentOrdersTable } from '@/features/company/components/recent-orders-table';
import { Note } from '@/features/company/components/ui';
import { companyKpis } from '@/features/company/dashboard-kpis';
import { mergeRecentOrders } from '@/features/company/recent-orders';
import { optional, section } from '@/features/company/server';
import { moneyText } from '@/lib/format';
import { requireManager } from '@/lib/session/server';
import { cn } from '@/lib/utils';

const DATE_LOCALE: Record<string, string> = { az: 'az-AZ', ru: 'ru-RU', en: 'en-GB' };

/** "1 sentyabr 2026" in Baku time. */
function longDate(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[locale] ?? 'az-AZ', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Baku',
  }).format(ms);
}

/**
 * Company dashboard (App UI.02 W1): today's KPIs (orders, team online, fees, active jobs), the company balance, and
 * "Son sifarişlər" with search, period / status filters and sortable columns (api.company.dashboard + assignments).
 */
export default async function CompanyDashboardPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const ctx = await requireManager(companyId);
  const { locale } = ctx;
  const p = { params: { companyId } };
  const [dash, company, offers, active, history] = await Promise.all([
    section(ctx.api.call(api.company.dashboard, p), locale),
    optional(ctx.api.call(api.company.get, p)),
    optional(ctx.api.call(api.company.offers, p)),
    optional(ctx.api.call(api.company.assignments, { ...p, query: { scope: 'active', limit: 50 } })),
    optional(ctx.api.call(api.company.assignments, { ...p, query: { scope: 'history', limit: 50 } })),
  ]);
  const t = await getTranslations('panel.company.dashboard');
  const tc = await getTranslations('common');
  const status = company?.status ?? ctx.company.companyStatus;
  const base = `/company/${companyId}`;
  const waiting = offers?.items.filter((o) => o.status === 'SENT').length ?? 0;
  const kpis = companyKpis(dash.ok ? dash.data : null, locale);
  // Server-rendered "now": the date line and the "Bu gün" filter agree between the server and the browser.
  const nowMs = Date.now();

  return (
    <div className="flex flex-col gap-6">
      <CompanyLiveRefresh companyId={companyId} topics={['offers', 'assignments', 'workers', 'wallet']} intervalMs={60_000} />
      <PageHeader
        title={t('title')}
        description={t('today', { date: longDate(nowMs, locale) })}
        className="mb-0"
        actions={
          <Link href={`${base}/dispatch`} className={buttonVariants({})}>
            <Radio className="size-4" aria-hidden />
            {waiting > 0 ? t('openDispatchWaiting', { count: waiting }) : t('openDispatch')}
          </Link>
        }
      />

      {status !== 'APPROVED' ? (
        <Note tone={status === 'REJECTED' || status === 'BLOCKED' ? 'danger' : 'warning'}>
          <strong>{tc(`verificationStatus.${status}`)}.</strong> {t(`statusBanner.${status}`)}
          {status === 'REJECTED' && company?.rejectReason ? ` ${t('rejectReason', { value: company.rejectReason })}` : ''}
        </Note>
      ) : null}

      {dash.ok ? (
        <>
          {dash.data.wallet.lowBalance ? <Note tone="danger">{t('lowBalance')}</Note> : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* W1: "Bu gün sifarişlər 142 — +12% dünənlə müqayisədə" (yesterday up to the same time). */}
            <StatCard
              label={t('jobsToday')}
              value={dash.data.jobsToday}
              hint={kpis.jobsTrend ? t('jobsTrend', { delta: kpis.jobsTrend }) : t('jobsTodayHint')}
            />
            {/* UX-W04: "Komanda onlayn 2 / 3 — Sifariş qəbul edə bilənlər". */}
            <StatCard
              label={t('workersOnline')}
              value={`${dash.data.onlineWorkers} / ${dash.data.membersCount}`}
              hint={t('workersHint')}
            />
            <StatCard
              label={t('feesToday')}
              value={moneyText(dash.data.feesToday, locale)}
              hint={
                kpis.feeJobs
                  ? t('feesTodayCount', { count: kpis.feeJobs.count, fee: moneyText(kpis.feeJobs.fee, locale) })
                  : t('feesTodayHint')
              }
            />
            {dash.data.cancellations ? (
              <StatCard
                label={t('cancelRate')}
                value={kpis.cancelRate ?? '—'}
                tone={kpis.hasCancellations ? 'danger' : 'ink'}
                hint={kpis.cancelRateDelta ? t('cancelRateDelta', { delta: kpis.cancelRateDelta }) : t('cancelRateHint')}
              />
            ) : (
              <StatCard label={t('activeJobs')} value={dash.data.activeJobs} hint={t('activeJobsHint')} />
            )}
          </div>
          <div className={cn('grid grid-cols-1 gap-4', dash.data.cancellations ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3')}>
            <div className="flex flex-col gap-1.5 rounded-2xl bg-ink p-5 text-white" data-testid="company-balance">
              <div className="text-[13px] leading-4 text-white/60">{t('balance')}</div>
              <div className="text-[32px] leading-[38px] font-bold tracking-tight tabular-nums">
                {moneyText(dash.data.wallet.available, locale)}
              </div>
              <div className="text-xs leading-4 text-white/60">
                {t('balanceHint', { amount: moneyText(dash.data.wallet.held, locale) })}
              </div>
              <Link
                href={`${base}/balance`}
                className={cn(buttonVariants({ variant: 'secondary' }), 'mt-3 w-full sm:w-auto sm:self-start')}
              >
                <Plus className="size-4" aria-hidden />
                {t('topUp')}
              </Link>
            </div>
            {dash.data.cancellations ? (
              <StatCard label={t('activeJobs')} value={dash.data.activeJobs} hint={t('activeJobsHint')} />
            ) : null}
            <StatCard label={t('revenueToday')} value={moneyText(dash.data.revenueToday, locale)} hint={t('revenueHint')} />
            <StatCard label={t('earnings')} value={moneyText(dash.data.earningsBalance, locale)} hint={t('earningsHint')} />
          </div>
        </>
      ) : (
        <CompanyLoadError error={dash} />
      )}

      <RecentOrdersTable
        companyId={companyId}
        items={mergeRecentOrders(active?.items, history?.items)}
        nowMs={nowMs}
        unavailable={active === null && history === null}
      />
    </div>
  );
}
