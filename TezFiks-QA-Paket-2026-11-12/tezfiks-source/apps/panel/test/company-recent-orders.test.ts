/**
 * App UI.02 company panel helpers: "Son sifarişlər" search / period / status / sort (W1, UX-W13) and the settings
 * unsaved-changes check (UX-W14).
 */
import { describe, expect, it } from 'vitest';
import {
  bakuDayStart,
  filterOrders,
  mergeRecentOrders,
  nextOrderSort,
  orderStatusGroup,
  sortOrders,
} from '@/features/company/recent-orders';
import { ratingText, settingsDirty, settingsFormOf } from '@/features/company/mappers';
import { PID, assignment, companyView } from './company-fixtures';

// 2026-10-25 14:00 in Baku (UTC+4).
const NOW = Date.parse('2026-10-25T10:00:00.000Z');

const today = assignment({ id: PID.asg1, requestNumber: 2851, acceptedAt: '2026-10-25T08:00:00.000Z', status: 'EN_ROUTE' });
const yesterday = assignment({
  id: PID.asg2,
  requestNumber: 2840,
  acceptedAt: '2026-10-24T18:00:00.000Z', // 22:00 in Baku, the day before
  status: 'COMPLETED',
  worker: { ...today.worker, firstName: 'Tural', lastName: 'Əliyev' },
  fee: { amount: 1500, captured: true, refunded: false },
});
const lastMonth = assignment({
  id: PID.asg3,
  requestNumber: 2700,
  acceptedAt: '2026-09-25T08:00:00.000Z',
  status: 'CANCELLED_BY_CUSTOMER',
  customer: { ...today.customer, firstName: 'Nigar', lastInitial: 'M.' },
});

describe('recent orders', () => {
  it('the Baku day starts at 20:00 UTC of the previous day', () => {
    expect(new Date(bakuDayStart(NOW)).toISOString()).toBe('2026-10-24T20:00:00.000Z');
    expect(new Date(bakuDayStart(Date.parse('2026-10-24T19:59:59.000Z'))).toISOString()).toBe('2026-10-23T20:00:00.000Z');
  });

  it('merges active and history pages without duplicates, newest first', () => {
    const merged = mergeRecentOrders([yesterday, today], [today, lastMonth], null);
    expect(merged.map((a) => a.requestNumber)).toEqual([2851, 2840, 2700]);
  });

  it('groups statuses for the status filter', () => {
    expect(orderStatusGroup('ACCEPTED')).toBe('active');
    expect(orderStatusGroup('PRICE_PROPOSED')).toBe('active');
    expect(orderStatusGroup('COMPLETED')).toBe('completed');
    expect(orderStatusGroup('CANCELLED_BY_PROVIDER')).toBe('cancelled');
  });

  it('filters by period, status and search (number with or without #, customer, handyman, service)', () => {
    const all = [today, yesterday, lastMonth];
    const f = (over: Partial<Parameters<typeof filterOrders>[1]>) =>
      filterOrders(all, { query: '', period: 'all', status: 'all', nowMs: NOW, ...over }).map((a) => a.requestNumber);
    expect(f({ period: 'today' })).toEqual([2851]);
    expect(f({ period: 'week' })).toEqual([2851, 2840]);
    expect(f({})).toEqual([2851, 2840, 2700]);
    expect(f({ status: 'completed' })).toEqual([2840]);
    expect(f({ status: 'cancelled' })).toEqual([2700]);
    expect(f({ query: '#2840' })).toEqual([2840]);
    expect(f({ query: '2700' })).toEqual([2700]);
    expect(f({ query: 'nigar' })).toEqual([2700]);
    expect(f({ query: 'TURAL' })).toEqual([2840]);
    expect(f({ query: 'elektrik', period: 'today' })).toEqual([2851]);
  });

  it('sorts by number, fee and time; a header click flips the direction', () => {
    const all = [lastMonth, today, yesterday];
    expect(sortOrders(all, { key: 'time', dir: 'desc' }).map((a) => a.requestNumber)).toEqual([2851, 2840, 2700]);
    expect(sortOrders(all, { key: 'number', dir: 'asc' }).map((a) => a.requestNumber)).toEqual([2700, 2840, 2851]);
    expect(sortOrders(all, { key: 'fee', dir: 'desc' })[0]!.requestNumber).toBe(2840);
    expect(nextOrderSort({ key: 'time', dir: 'desc' }, 'fee')).toEqual({ key: 'fee', dir: 'desc' });
    expect(nextOrderSort({ key: 'fee', dir: 'desc' }, 'fee')).toEqual({ key: 'fee', dir: 'asc' });
    expect(nextOrderSort({ key: 'fee', dir: 'asc' }, 'fee')).toEqual({ key: 'fee', dir: 'desc' });
  });
});

describe('settings unsaved changes', () => {
  it('is clean for the saved values and ignores trade order and surrounding spaces', () => {
    const saved = settingsFormOf(companyView());
    expect(settingsDirty(saved, { ...saved })).toBe(false);
    expect(settingsDirty(saved, { ...saved, name: ` ${saved.name} ` })).toBe(false);
    expect(settingsDirty(saved, { ...saved, tradeIds: [...saved.tradeIds].reverse() })).toBe(false);
  });

  it('is dirty after any real change', () => {
    const saved = settingsFormOf(companyView());
    expect(settingsDirty(saved, { ...saved, name: 'Başqa MMC' })).toBe(true);
    expect(settingsDirty(saved, { ...saved, finalPriceEntry: saved.finalPriceEntry === 'WORKER' ? 'MANAGER' : 'WORKER' })).toBe(true);
    expect(settingsDirty(saved, { ...saved, isVatPayer: !saved.isVatPayer })).toBe(true);
    expect(settingsDirty(saved, { ...saved, tradeIds: [...saved.tradeIds, 'x'] })).toBe(true);
    expect(settingsDirty(saved, { ...saved, serviceRadiusKm: '49' })).toBe(true);
    expect(settingsDirty(saved, { ...saved, baseLat: '40.1' })).toBe(true);
  });
});

describe('ratingText', () => {
  it('uses a decimal comma in az/ru and a point in en', () => {
    expect(ratingText(4.75, 'az')).toBe('4,8');
    expect(ratingText(4.7, 'ru')).toBe('4,7');
    expect(ratingText(4.7, 'en')).toBe('4.7');
  });
});
