/**
 * Company dashboard KPI texts (App UI.02 W1): "+12%" against yesterday under today's jobs, "142 sifariş × 10 ₼" under the
 * fees, and the 7-day cancel rate with its change against the week before. Pure; an older API that does not send the
 * fields gives nulls and the cards fall back to their plain hints.
 */
import type { EndpointOutput, api } from '@tezfiks/shared';
import { signedPercent } from '@/features/admin/mappers';

export type CompanyDashboard = EndpointOutput<typeof api.company.dashboard>;

export interface CompanyKpis {
  /** "+12%" / "-8%" / "0%": today's jobs against yesterday up to the same time; null without a comparison. */
  jobsTrend: string | null;
  /** Fee hint parts ("142 sifariş × 10 ₼"); null when the server does not send them. */
  feeJobs: { count: number; fee: number } | null;
  /** "6,3%" of the last 7 days; null when no job was accepted in them. */
  cancelRate: string | null;
  /** True when the rate is above zero (the value is shown in the danger colour). */
  hasCancellations: boolean;
  /** "-1,1%": change in percentage points against the 7 days before; null without jobs in either week. */
  cancelRateDelta: string | null;
}

function rate(w: { jobs: number; cancelled: number }): number | null {
  return w.jobs > 0 ? w.cancelled / w.jobs : null;
}

const NO_KPIS: CompanyKpis = { jobsTrend: null, feeJobs: null, cancelRate: null, hasCancellations: false, cancelRateDelta: null };

/** The KPI texts of a loaded dashboard; all empty when it failed to load. */
export function companyKpis(d: CompanyDashboard | null, locale: string): CompanyKpis {
  if (!d) return NO_KPIS;
  const yesterday = d.jobsYesterdaySameTime;
  const jobsTrend =
    typeof yesterday === 'number' && yesterday > 0 ? signedPercent(((d.jobsToday - yesterday) / yesterday) * 100, locale, 0) : null;
  const feeJobs =
    typeof d.feeJobsToday === 'number' && typeof d.feePerJob === 'number' ? { count: d.feeJobsToday, fee: d.feePerJob } : null;
  const week = d.cancellations ? rate(d.cancellations.week) : null;
  const prev = d.cancellations ? rate(d.cancellations.prevWeek) : null;
  return {
    jobsTrend,
    feeJobs,
    cancelRate: week === null ? null : signedPercent(week * 100, locale).replace(/^\+/, ''),
    hasCancellations: week !== null && week > 0,
    cancelRateDelta: week === null || prev === null ? null : signedPercent((week - prev) * 100, locale),
  };
}
