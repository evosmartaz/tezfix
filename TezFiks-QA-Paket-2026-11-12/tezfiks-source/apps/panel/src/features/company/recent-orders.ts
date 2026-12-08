/**
 * "Son sifarişlər" of the company dashboard (App UI.02 W1, UX-W13): search, period and status filters and sortable
 * columns over the jobs the API returned (the newest active + history pages). Pure functions, no React.
 */
import type { AssignmentStatus, ProAssignment } from '@tezfiks/shared';
import { customerShortName, personName } from './mappers';

export type OrderPeriod = 'today' | 'week' | 'all';
export type OrderStatusFilter = 'all' | 'active' | 'completed' | 'cancelled';
export type OrderSortKey = 'number' | 'fee' | 'time';
export interface OrderSort {
  key: OrderSortKey;
  dir: 'asc' | 'desc';
}

export const ORDER_PERIODS: readonly OrderPeriod[] = ['today', 'week', 'all'];
export const ORDER_STATUS_FILTERS: readonly OrderStatusFilter[] = ['all', 'active', 'completed', 'cancelled'];
export const DEFAULT_ORDER_SORT: OrderSort = { key: 'time', dir: 'desc' };

const ACTIVE: readonly AssignmentStatus[] = ['ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'PRICE_PROPOSED', 'PRICE_DISPUTED'];
const DAY_MS = 86_400_000;
/** Baku is UTC+4 all year (no DST). */
const BAKU_OFFSET_MS = 4 * 3_600_000;

/** Which status filter a job belongs to. */
export function orderStatusGroup(status: AssignmentStatus | (string & {})): Exclude<OrderStatusFilter, 'all'> {
  if ((ACTIVE as readonly string[]).includes(status)) return 'active';
  if (status === 'COMPLETED') return 'completed';
  return 'cancelled';
}

/** Start (UTC ms) of the Baku calendar day that contains `nowMs`. */
export function bakuDayStart(nowMs: number): number {
  return Math.floor((nowMs + BAKU_OFFSET_MS) / DAY_MS) * DAY_MS - BAKU_OFFSET_MS;
}

/** Active and history pages merged: one row per job, newest acceptance first. */
export function mergeRecentOrders(...pages: ReadonlyArray<readonly ProAssignment[] | null | undefined>): ProAssignment[] {
  const byId = new Map<string, ProAssignment>();
  for (const page of pages) for (const a of page ?? []) if (!byId.has(a.id)) byId.set(a.id, a);
  return [...byId.values()].sort((a, b) => Date.parse(b.acceptedAt) - Date.parse(a.acceptedAt));
}

function normalize(text: string): string {
  return text.toLocaleLowerCase('az').replace(/\s+/g, ' ').trim();
}

export interface OrderFilter {
  query: string;
  period: OrderPeriod;
  status: OrderStatusFilter;
  nowMs: number;
}

/** Search matches the order number ("#2851" or "2851"), the customer, the handyman and the service. */
export function filterOrders(items: readonly ProAssignment[], f: OrderFilter): ProAssignment[] {
  const q = normalize(f.query).replace(/^#/, '');
  const from = f.period === 'today' ? bakuDayStart(f.nowMs) : f.period === 'week' ? bakuDayStart(f.nowMs) - 6 * DAY_MS : null;
  return items.filter((a) => {
    if (from !== null && Date.parse(a.acceptedAt) < from) return false;
    if (f.status !== 'all' && orderStatusGroup(a.status) !== f.status) return false;
    if (!q) return true;
    const haystack = normalize(
      [String(a.requestNumber), customerShortName(a.customer), personName(a.worker), a.category.name].join(' '),
    );
    return haystack.includes(q);
  });
}

function sortValue(a: ProAssignment, key: OrderSortKey): number {
  if (key === 'number') return a.requestNumber;
  if (key === 'fee') return a.fee?.amount ?? -1;
  return Date.parse(a.acceptedAt);
}

export function sortOrders(items: readonly ProAssignment[], sort: OrderSort): ProAssignment[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => sign * (sortValue(a, sort.key) - sortValue(b, sort.key)) || b.requestNumber - a.requestNumber);
}

/** Query of api.company.assignments for the same filters (server-side search over every job, not just the loaded ones). */
export interface OrdersQuery {
  limit: number;
  sort: OrderSortKey;
  order: 'asc' | 'desc';
  q?: string;
  status?: Exclude<OrderStatusFilter, 'all'>;
  from?: string;
}

export const RECENT_ORDERS_LIMIT = 50;

/** The filters as an API query: trimmed search (max 100 chars), status group, period start (Baku day) and sort. */
export function ordersQuery(f: OrderFilter, sort: OrderSort, limit = RECENT_ORDERS_LIMIT): OrdersQuery {
  const q = f.query.replace(/\s+/g, ' ').trim().slice(0, 100);
  const from = f.period === 'today' ? bakuDayStart(f.nowMs) : f.period === 'week' ? bakuDayStart(f.nowMs) - 6 * DAY_MS : null;
  return {
    limit,
    sort: sort.key,
    order: sort.dir,
    ...(q ? { q } : {}),
    ...(f.status !== 'all' ? { status: f.status } : {}),
    ...(from !== null ? { from: new Date(from).toISOString() } : {}),
  };
}

/** Clicking a header: a new column sorts descending first; the same column flips the direction. */
export function nextOrderSort(current: OrderSort, key: OrderSortKey): OrderSort {
  if (current.key !== key) return { key, dir: 'desc' };
  return { key, dir: current.dir === 'desc' ? 'asc' : 'desc' };
}
