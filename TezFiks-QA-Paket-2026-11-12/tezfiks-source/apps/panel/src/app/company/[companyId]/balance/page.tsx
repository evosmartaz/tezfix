import { getTranslations } from 'next-intl/server';
import { Wallet } from 'lucide-react';
import { api } from '@tezfiks/shared';
import { DateTime } from '@/components/date-time';
import { Money } from '@/components/money';
import { PageHeader } from '@/components/page-header';
import { StatCard } from '@/components/stat-card';
import { EmptyState } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Section } from '@/features/admin/components/ui';
import {
  LedgerMonthFilter,
  PayoutMethodFormView,
  TopupForm,
  TransactionsList,
} from '@/features/company/components/balance-forms';
import { CompanyLiveRefresh } from '@/features/company/components/live-refresh';
import { CompanyLoadError } from '@/features/company/components/load-error';
import { ledgerMonthParam, ledgerMonths } from '@/features/company/mappers';
import { Note } from '@/features/company/components/ui';
import { optional, section } from '@/features/company/server';
import { moneyText } from '@/lib/format';
import { requireManager } from '@/lib/session/server';
import { cn } from '@/lib/utils';

/**
 * Balans (App UI.02 W5): the black "Şirkət balansı" card with the top-up chips, the operation history (date chip, title,
 * "Qalıq", amount, expandable note), card earnings with payouts, and the payout card.
 */
export default async function CompanyBalancePage({
  params,
  searchParams,
}: {
  params: Promise<{ companyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { companyId } = await params;
  const sp = await searchParams;
  const month = ledgerMonthParam(sp.month);
  const ctx = await requireManager(companyId);
  const { locale } = ctx;
  const p = { params: { companyId } };
  const [wallet, transactions, earnings, payout] = await Promise.all([
    section(ctx.api.call(api.company.wallet, p), locale),
    section(ctx.api.call(api.company.walletTransactions, { ...p, query: { limit: 20, ...(month ? { month } : {}) } }), locale),
    section(ctx.api.call(api.company.earnings, p), locale),
    optional(ctx.api.call(api.company.getPayoutMethod, p)),
  ]);
  const t = await getTranslations('panel.company.balance');
  const payoutMethod = payout?.method ?? (earnings.ok ? earnings.data.payoutMethod : null);

  return (
    <div className="flex flex-col gap-6">
      <CompanyLiveRefresh companyId={companyId} topics={['wallet']} />
      <PageHeader title={t('title')} description={t('subtitle')} className="mb-0" />
      {sp.topup === 'done' ? <Note tone="info">{t('topup.returned')}</Note> : null}
      {wallet.ok && wallet.data.lowBalance ? <Note tone="danger">{t('wallet.lowBalance')}</Note> : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* W5: black wallet card; the top-up lives on it. */}
        <section
          className="flex min-w-0 flex-col gap-5 rounded-2xl bg-ink p-5 text-white md:p-6 xl:col-span-2"
          aria-labelledby="company-wallet-title"
          data-testid="company-wallet"
        >
          <div className="flex flex-col gap-1.5">
            <h2 id="company-wallet-title" className="text-[13px] leading-4 text-white/60">
              {t('wallet.title')}
            </h2>
            {wallet.ok ? (
              <>
                <div
                  className={cn(
                    'text-[32px] leading-[38px] font-bold tracking-tight tabular-nums break-words',
                    wallet.data.lowBalance && 'text-[#ff6b63]',
                  )}
                >
                  {moneyText(wallet.data.available, locale)}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs leading-4 text-white/60">
                  <span title={t('wallet.heldHint')}>
                    {t('wallet.held')}: {moneyText(wallet.data.held, locale)}
                  </span>
                  <span>
                    {t('wallet.posted')}: {moneyText(wallet.data.posted, locale)}
                  </span>
                </div>
              </>
            ) : (
              <CompanyLoadError error={wallet} className="mt-2 text-foreground" />
            )}
          </div>
          <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
            <h3 className="text-sm font-semibold">{t('topup.title')}</h3>
            <TopupForm companyId={companyId} />
          </div>
        </section>

        <Section
          title={t('transactions.title')}
          actions={<LedgerMonthFilter month={month} options={ledgerMonths(Date.now(), locale)} />}
          bodyClassName="p-0"
          className="xl:col-span-3"
        >
          {transactions.ok ? (
            <TransactionsList key={month ?? 'all'} companyId={companyId} initialPage={transactions.data} month={month} />
          ) : (
            <CompanyLoadError error={transactions} className="border-0" />
          )}
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Section title={t('earnings.title')}>
          {earnings.ok ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <StatCard
                  label={t('earnings.balance')}
                  value={moneyText(earnings.data.earningsBalance, locale)}
                  hint={t('earnings.balanceHint')}
                />
                <StatCard label={t('earnings.pending')} value={moneyText(earnings.data.pendingPayouts, locale)} />
              </div>
              <div className="rounded-xl bg-muted p-3 text-sm">
                <div className="mb-1 font-semibold">{t('earnings.thisWeek')}</div>
                <div>
                  {t('earnings.card', {
                    count: earnings.data.thisWeek.cardJobs,
                    amount: moneyText(earnings.data.thisWeek.cardTotal, locale),
                  })}
                </div>
                <div>
                  {t('earnings.cash', {
                    count: earnings.data.thisWeek.cashJobs,
                    amount: moneyText(earnings.data.thisWeek.cashTotal, locale),
                  })}
                </div>
                <div>{t('earnings.tips', { amount: moneyText(earnings.data.thisWeek.tips, locale) })}</div>
              </div>
              <h3 className="text-sm font-semibold">{t('payouts.title')}</h3>
              {earnings.data.payouts.length === 0 ? (
                // UX-W12: centred empty state.
                <EmptyState icon={<Wallet />} title={t('payouts.empty')} className="py-8" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>{t('payouts.period')}</TableHead>
                      <TableHead>{t('payouts.amount')}</TableHead>
                      <TableHead>{t('payouts.status')}</TableHead>
                      <TableHead>{t('payouts.paidAt')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {earnings.data.payouts.map((po) => (
                      <TableRow key={po.id}>
                        <TableCell className="whitespace-nowrap">
                          <DateTime value={po.periodStart} mode="date" /> – <DateTime value={po.periodEnd} mode="date" />
                        </TableCell>
                        <TableCell>
                          <Money minor={po.amount} />
                        </TableCell>
                        <TableCell>
                          <StatusBadge family="payoutStatus" status={po.status} />
                          {po.failureReason ? <div className="text-xs text-danger">{po.failureReason}</div> : null}
                        </TableCell>
                        <TableCell>
                          <DateTime value={po.paidAt} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <p className="text-xs text-muted-foreground">{t('payouts.hint')}</p>
            </div>
          ) : (
            <CompanyLoadError error={earnings} />
          )}
        </Section>
        <Section title={t('payoutMethod.title')}>
          <PayoutMethodFormView companyId={companyId} current={payoutMethod} />
        </Section>
      </div>
    </div>
  );
}
