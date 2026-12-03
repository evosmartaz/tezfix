'use client';

import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, ChevronDown, ChevronUp, ClipboardList, ListFilter, Search } from 'lucide-react';
import type { ProAssignment } from '@tezfiks/shared';
import { DateTime } from '@/components/date-time';
import { Money } from '@/components/money';
import { EmptyState } from '@/components/states';
import { StatusBadge } from '@/components/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ActionResult } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { listAssignmentsAction } from '../actions';
import { customerShortName, personName, requestNo } from '../mappers';
import {
  DEFAULT_ORDER_SORT,
  ORDER_PERIODS,
  ORDER_STATUS_FILTERS,
  bakuDayStart,
  filterOrders,
  nextOrderSort,
  ordersQuery,
  sortOrders,
  type OrderPeriod,
  type OrderSort,
  type OrderSortKey,
  type OrderStatusFilter,
} from '../recent-orders';

/** Typing waits this long before the server search runs (the loaded rows filter instantly meanwhile). */
export const SEARCH_DEBOUNCE_MS = 300;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

async function unwrap<T>(p: Promise<ActionResult<T>>): Promise<T> {
  const r = await p;
  if (r?.ok) return r.data;
  throw Object.assign(new Error(r?.message ?? 'failed'), { code: r?.code });
}

/** Header cell with a sort chevron (W1: Sifariş ⌄, Haqq ⌄, Vaxt ⌄). */
export function SortHeader({
  label,
  active,
  dir,
  onSort,
  className,
}: {
  label: ReactNode;
  active: boolean;
  dir: 'asc' | 'desc';
  onSort: () => void;
  className?: string;
}) {
  const Icon = active && dir === 'asc' ? ChevronUp : ChevronDown;
  return (
    <TableHead aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={className}>
      <button
        type="button"
        onClick={onSort}
        className={cn(
          '-mx-1 inline-flex items-center gap-1 rounded-md px-1 py-1 hover:text-foreground',
          active ? 'font-semibold text-foreground' : 'text-muted-foreground',
        )}
      >
        {label}
        <Icon className={cn('size-3.5', active ? 'opacity-100' : 'opacity-60')} aria-hidden />
      </button>
    </TableHead>
  );
}

function FilterSelect<V extends string>({
  label,
  icon,
  value,
  options,
  onChange,
}: {
  label: string;
  icon: ReactNode;
  value: V;
  options: ReadonlyArray<{ value: V; label: string }>;
  onChange: (v: V) => void;
}) {
  return (
    <label className="relative inline-flex h-11 min-w-0 items-center rounded-xl border border-border bg-surface pr-2 pl-3 text-sm font-semibold focus-within:border-primary">
      <span className="pointer-events-none text-foreground [&_svg]:size-4" aria-hidden>
        {icon}
      </span>
      <span className="sr-only">{label}</span>
      <select
        className="h-full min-w-0 cursor-pointer appearance-none bg-transparent pr-6 pl-2 outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value as V)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 size-4 text-muted-foreground" aria-hidden />
    </label>
  );
}

/**
 * "Son sifarişlər" (App UI.02 W1, UX-W13): search by order, customer or handyman; period and status filters; sortable
 * order number, fee and time. The default view (today, newest first) is the jobs the dashboard loaded; any other filter
 * or sort asks the API (api.company.assignments with q / status / from / sort), so it covers every job of the company.
 * The loaded jobs filter instantly while the server answers, and stay as the fallback if it fails.
 */
export function RecentOrdersTable({
  companyId,
  items,
  nowMs,
  unavailable,
}: {
  companyId: string;
  items: ProAssignment[];
  /** Server-rendered "now" (period filter), so the server and browser agree. */
  nowMs: number;
  /** The jobs could not be loaded (the KPIs above still work). */
  unavailable?: boolean;
}) {
  const t = useTranslations('panel.company.dashboard.recent');
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<OrderPeriod>('today');
  const [status, setStatus] = useState<OrderStatusFilter>('all');
  const [sort, setSort] = useState<OrderSort>(DEFAULT_ORDER_SORT);
  const local = useMemo(
    () => sortOrders(filterOrders(items, { query, period, status, nowMs }), sort),
    [items, query, period, status, nowMs, sort],
  );
  const debounced = useDebounced(query, SEARCH_DEBOUNCE_MS);
  const remoteQuery = useMemo(
    () => ordersQuery({ query: debounced, period, status, nowMs }, sort),
    [debounced, period, status, nowMs, sort],
  );
  const isDefault =
    !remoteQuery.q &&
    period === 'today' &&
    status === 'all' &&
    sort.key === DEFAULT_ORDER_SORT.key &&
    sort.dir === DEFAULT_ORDER_SORT.dir;
  const remote = useQuery({
    queryKey: ['company', companyId, 'recentOrders', remoteQuery],
    queryFn: async () => (await unwrap(listAssignmentsAction(companyId, remoteQuery))).items,
    enabled: !unavailable && !isDefault,
    staleTime: 15_000,
  });
  // Server rows once they answer the current filters; the loaded rows while typing, loading or after a failure.
  const fromServer = !isDefault && query === debounced && remote.data !== undefined;
  const rows = fromServer ? remote.data! : local;
  const searching = !isDefault && !unavailable && (query !== debounced || remote.isFetching);
  const today = bakuDayStart(nowMs);
  const base = `/company/${companyId}`;
  const sortBy = (key: OrderSortKey) => setSort((s) => nextOrderSort(s, key));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row" role="search">
        <label htmlFor={searchId} className="sr-only">
          {t('search')}
        </label>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('search')}
            className="h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-10 text-sm placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none"
          />
        </div>
        <div className="flex gap-3">
          <FilterSelect
            label={t('periodLabel')}
            icon={<CalendarDays />}
            value={period}
            options={ORDER_PERIODS.map((p) => ({ value: p, label: t(`period.${p}`) }))}
            onChange={setPeriod}
          />
          <FilterSelect
            label={t('statusLabel')}
            icon={<ListFilter />}
            value={status}
            options={ORDER_STATUS_FILTERS.map((s) => ({ value: s, label: t('statusValue', { value: t(`status.${s}`) }) }))}
            onChange={setStatus}
          />
        </div>
      </div>

      <section
        className="rounded-2xl border border-border bg-surface shadow-xs"
        aria-labelledby={`${searchId}-title`}
        aria-busy={searching}
        data-source={fromServer ? 'server' : 'loaded'}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-2">
          <h2 id={`${searchId}-title`} className="text-base leading-[22px] font-semibold">
            {t('title')}
          </h2>
          <Link href={`${base}/orders`} className="inline-flex items-center gap-1 text-sm font-semibold hover:underline">
            {t('viewAll')}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {!isDefault && remote.isError && !fromServer ? (
          <p role="status" className="px-5 pb-2 text-xs text-muted-foreground">
            {t('serverError')}
          </p>
        ) : null}
        {unavailable ? (
          <p className="px-6 py-12 text-center text-sm text-muted-foreground">{t('unavailable')}</p>
        ) : rows.length === 0 ? (
          <EmptyState icon={<ClipboardList />} title={items.length === 0 && isDefault ? t('emptyAll') : t('empty')} />
        ) : (
          <div className="px-2 pb-2">
            <Table data-testid="recent-orders">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <SortHeader label={t('columns.number')} active={sort.key === 'number'} dir={sort.dir} onSort={() => sortBy('number')} />
                  <TableHead>{t('columns.customer')}</TableHead>
                  <TableHead>{t('columns.worker')}</TableHead>
                  <TableHead>{t('columns.category')}</TableHead>
                  <TableHead>{t('columns.status')}</TableHead>
                  <SortHeader label={t('columns.fee')} active={sort.key === 'fee'} dir={sort.dir} onSort={() => sortBy('fee')} />
                  <SortHeader label={t('columns.time')} active={sort.key === 'time'} dir={sort.dir} onSort={() => sortBy('time')} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((a) => (
                  <TableRow key={a.id} data-assignment-id={a.id}>
                    <TableCell>
                      <Link href={`${base}/orders/${a.id}`} className="font-bold whitespace-nowrap hover:underline">
                        {requestNo(a.requestNumber)}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{customerShortName(a.customer)}</TableCell>
                    <TableCell className="whitespace-nowrap">{personName(a.worker) || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{a.category.name}</TableCell>
                    <TableCell>
                      <StatusBadge family="assignmentStatus" status={a.status} />
                    </TableCell>
                    <TableCell>
                      <Money minor={a.fee?.amount ?? null} compact />
                    </TableCell>
                    <TableCell>
                      <DateTime value={a.acceptedAt} mode={Date.parse(a.acceptedAt) >= today ? 'time' : 'datetime'} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
