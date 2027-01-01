/**
 * App UI.02 data the company panel now gets from the API: the W1 KPI texts (trend against yesterday, fee per job, 7-day
 * cancel rate), the "Son sifarişlər" filters as an api.company.assignments query (UX-W13) and the W5 ledger month filter.
 */
import { describe, expect, it } from 'vitest';
import { companyKpis, type CompanyDashboard } from '@/features/company/dashboard-kpis';
import { ledgerMonthParam, ledgerMonths } from '@/features/company/mappers';
import { DEFAULT_ORDER_SORT, ordersQuery } from '@/features/company/recent-orders';
import { dashboard } from './company-fixtures';

// 2026-10-25 14:00 in Baku (UTC+4).
const NOW = Date.parse('2026-10-25T10:00:00.000Z');

function dash(over: Partial<CompanyDashboard> = {}): CompanyDashboard {
  return { ...(dashboard as CompanyDashboard), ...over };
}

describe('companyKpis (W1)', () => {
  it('trend of today against yesterday up to the same time, as a whole signed percent', () => {
    expect(companyKpis(dash({ jobsToday: 7, jobsYesterdaySameTime: 5 }), 'az').jobsTrend).toBe('+40%');
    expect(companyKpis(dash({ jobsToday: 3, jobsYesterdaySameTime: 4 }), 'az').jobsTrend).toBe('-25%');
    expect(companyKpis(dash({ jobsToday: 4, jobsYesterdaySameTime: 4 }), 'az').jobsTrend).toBe('0%');
    // No comparison without jobs yesterday, or from an API that does not send the field.
    expect(companyKpis(dash({ jobsToday: 4, jobsYesterdaySameTime: 0 }), 'az').jobsTrend).toBeNull();
    expect(companyKpis(dash(), 'az').jobsTrend).toBeNull();
  });

  it('fee hint parts: jobs that carried a fee today and the platform fee per job', () => {
    expect(companyKpis(dash({ feeJobsToday: 7, feePerJob: 1000 }), 'az').feeJobs).toEqual({ count: 7, fee: 1000 });
    expect(companyKpis(dash({ feeJobsToday: 7 }), 'az').feeJobs).toBeNull();
  });

  it('cancel rate of the last 7 days and its change in points against the 7 days before', () => {
    const k = companyKpis(dash({ cancellations: { week: { jobs: 16, cancelled: 2 }, prevWeek: { jobs: 20, cancelled: 3 } } }), 'az');
    expect(k).toMatchObject({ cancelRate: '12,5%', hasCancellations: true, cancelRateDelta: '-2,5%' });
    expect(companyKpis(dash({ cancellations: { week: { jobs: 16, cancelled: 2 }, prevWeek: { jobs: 20, cancelled: 3 } } }), 'en'))
      .toMatchObject({ cancelRate: '12.5%', cancelRateDelta: '-2.5%' });
    const none = companyKpis(dash({ cancellations: { week: { jobs: 5, cancelled: 0 }, prevWeek: { jobs: 0, cancelled: 0 } } }), 'az');
    expect(none).toMatchObject({ cancelRate: '0%', hasCancellations: false, cancelRateDelta: null });
    const empty = companyKpis(dash({ cancellations: { week: { jobs: 0, cancelled: 0 }, prevWeek: { jobs: 4, cancelled: 1 } } }), 'az');
    expect(empty).toMatchObject({ cancelRate: null, hasCancellations: false, cancelRateDelta: null });
  });

  it('a dashboard that failed to load gives no KPI texts', () => {
    expect(companyKpis(null, 'az')).toEqual({ jobsTrend: null, feeJobs: null, cancelRate: null, hasCancellations: false, cancelRateDelta: null });
  });
});

describe('ordersQuery (UX-W13 server-side filters)', () => {
  it('today, all statuses, newest first: the Baku day start and the sort only', () => {
    expect(ordersQuery({ query: '', period: 'today', status: 'all', nowMs: NOW }, DEFAULT_ORDER_SORT)).toEqual({
      limit: 50,
      sort: 'time',
      order: 'desc',
      from: '2026-10-24T20:00:00.000Z',
    });
  });

  it('search text (trimmed, single spaces, max 100), status group, the 7-day window and another sort', () => {
    expect(
      ordersQuery({ query: '  #2851   Rauf ', period: 'week', status: 'cancelled', nowMs: NOW }, { key: 'fee', dir: 'asc' }, 20),
    ).toEqual({ limit: 20, sort: 'fee', order: 'asc', q: '#2851 Rauf', status: 'cancelled', from: '2026-10-18T20:00:00.000Z' });
    expect(ordersQuery({ query: 'x'.repeat(150), period: 'all', status: 'all', nowMs: NOW }, DEFAULT_ORDER_SORT).q).toHaveLength(100);
    expect(ordersQuery({ query: '', period: 'all', status: 'active', nowMs: NOW }, { key: 'number', dir: 'desc' })).toEqual({
      limit: 50,
      sort: 'number',
      order: 'desc',
      status: 'active',
    });
  });
});

describe('ledger month filter (W5)', () => {
  it('accepts only "YYYY-MM" month keys from the URL', () => {
    expect(ledgerMonthParam('2026-11')).toBe('2026-11');
    for (const bad of [undefined, '', '2026-13', '2026-1', 'november', ['2026-11']]) expect(ledgerMonthParam(bad)).toBeUndefined();
  });

  it('the current Baku month and the ones before it, newest first, with localized labels', () => {
    // 2026-10-31 22:00 UTC is already 1 November in Baku.
    const now = Date.parse('2026-10-31T22:00:00.000Z');
    const az = ledgerMonths(now, 'az', 3);
    expect(az.map((m) => m.value)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(az[0]!.label).toMatch(/^Noyabr 2026/);
    expect(ledgerMonths(now, 'ru', 1)[0]!.label).toMatch(/^Ноябрь 2026/);
    expect(ledgerMonths(now, 'en', 1)[0]!.label).toBe('November 2026');
    // Across a year boundary.
    expect(ledgerMonths(Date.parse('2027-01-10T08:00:00.000Z'), 'en', 3).map((m) => m.value)).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(ledgerMonths(now, 'az')).toHaveLength(12);
  });
});
