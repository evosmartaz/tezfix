import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@tezfiks/shared';
import { createTestApp, type TestApp } from '../helpers/app';
import { BAKU, createCustomer, createSoloHandyman } from '../helpers/factories';
import { ENV, loadEnv, type Env } from '../../src/config/env';
import {
  advance,
  assignmentRow,
  bal,
  companyJob,
  createRequest,
  expectLedgerSound,
  platform,
  setSettings,
  soloJob,
  toArrived,
  toPriceProposed,
  type SoloJob,
} from './helpers';

/**
 * Admin settings of the free launch. Outside the demo there is no payment provider and admins cannot top up balances, so
 * every wallet stays at zero: the platform fee, the emergency surcharge and the B2B fee must not be held, and the customer
 * penalty must be zero too (a penalty would leave a debt nobody can pay, and a customer in debt cannot order).
 */
const FREE_LAUNCH = {
  requestFee: 0,
  emergencyFeePerSlot: 0,
  cancelPenalty: 0,
  penaltyCompensation: 0,
  b2bFeePerWorkerDay: 0,
  lowBalanceThreshold: 0,
} as const;

const EMPTY = { posted: 0, held: 0, available: 0 };

describe('free launch: zero platform fees outside the demo, cash only, every wallet empty', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp((b) =>
      b.overrideProvider(ENV).useValue({ ...loadEnv(), DEMO_MODE: false, PAYMENTS_TEST_MODE: false } satisfies Env),
    );
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    await setSettings(t, { minCandidates: 0, ...FREE_LAUNCH });
  });

  it('the public config reports zero fees and cash only', async () => {
    expect(await t.client().call(api.health.config)).toMatchObject({
      demoMode: false,
      cardPayments: false,
      requestFee: 0,
      emergencyFeePerSlot: 0,
      cancelPenalty: 0,
      penaltyCompensation: 0,
      lowBalanceThreshold: 0,
    });
  });

  it('a solo handyman with an empty wallet goes online without a balance warning, is offered and accepts; nothing is held or captured and cash completes the job', async () => {
    const c = await createCustomer(t);
    const h = await createSoloHandyman(t, { trades: ['plumbing'] });
    const H = t.client(h.token);
    expect(await bal(t, h.walletAccountId!)).toEqual(EMPTY);
    expect(await H.call(api.pro.setOnline, { body: { online: true, location: BAKU.center } })).toEqual({ isOnline: true, warnings: [] });
    const revenue0 = await platform(t, 'REVENUE');

    const req = await createRequest(t, c, { slug: 'plumbing' });
    const offer = await t.prisma.offer.findFirstOrThrow({ where: { requestId: req.id, handymanId: h.handymanId } });
    const res = await H.call(api.pro.acceptOffer, { params: { id: offer.id } });
    const job: SoloJob = { c, h, requestId: req.id, requestNumber: req.number, assignmentId: res.assignment.id };
    expect(await assignmentRow(t, job.assignmentId)).toMatchObject({ status: 'ACCEPTED', feeHoldId: null, feeAmount: 0n, feeCaptured: false });
    expect(await t.prisma.hold.count()).toBe(0);

    // The free-cancel window closes: there is no fee to capture.
    await advance(t, 301_000);
    expect(await assignmentRow(t, job.assignmentId)).toMatchObject({ feeCaptured: false });
    expect(await platform(t, 'REVENUE')).toBe(revenue0);

    await toPriceProposed(t, job, 3000, 500);
    const out = await t.client(c.token).call(api.assignments.confirmPrice, { params: { id: job.assignmentId }, body: { method: 'CASH' } });
    expect(out.payment).toBeNull();
    expect(out.assignment).toMatchObject({ status: 'COMPLETED', paymentMethod: 'CASH' });
    const pv = await H.call(api.pro.assignment, { params: { id: job.assignmentId } });
    expect(pv).toMatchObject({ status: 'COMPLETED', fee: { amount: 0, captured: false, refunded: false } });

    expect(await bal(t, h.walletAccountId!)).toEqual(EMPTY);
    expect(await bal(t, c.walletAccountId)).toEqual(EMPTY);
    expect(await platform(t, 'REVENUE')).toBe(revenue0);
    expect(await t.prisma.hold.count()).toBe(0);
    await expectLedgerSound(t);
  });

  it('the same handyman takes a second job straight after the first (no balance is used up)', async () => {
    const first = await soloJob(t, { proBalance: 0 });
    await toPriceProposed(t, first, 2000, 0);
    await t.client(first.c.token).call(api.assignments.confirmPrice, { params: { id: first.assignmentId }, body: { method: 'CASH' } });

    const c2 = await createCustomer(t);
    const req = await createRequest(t, c2, { slug: 'plumbing' });
    const offer = await t.prisma.offer.findFirstOrThrow({ where: { requestId: req.id, handymanId: first.h.handymanId } });
    const res = await t.client(first.h.token).call(api.pro.acceptOffer, { params: { id: offer.id } });
    expect(await assignmentRow(t, res.assignment.id)).toMatchObject({ status: 'ACCEPTED', feeHoldId: null, feeAmount: 0n });
    expect(await bal(t, first.h.walletAccountId!)).toEqual(EMPTY);
    await expectLedgerSound(t);
  });

  it('an emergency request needs no customer balance: no surcharge is held, and the job completes in cash', async () => {
    const job = await soloJob(t, { proBalance: 0, customerBalance: 0, emergency: true });
    const C = t.client(job.c.token);
    const view = await C.call(api.requests.get, { params: { id: job.requestId } });
    expect(view).toMatchObject({ timing: 'EMERGENCY', emergencyFee: { perSlot: 0, total: 0, captured: 0 } });
    expect(await t.prisma.hold.count()).toBe(0);

    await toPriceProposed(t, job, 6000, 0);
    const out = await C.call(api.assignments.confirmPrice, { params: { id: job.assignmentId }, body: { method: 'CASH' } });
    expect(out.assignment).toMatchObject({ status: 'COMPLETED', paymentMethod: 'CASH' });
    expect(await bal(t, job.c.walletAccountId)).toEqual(EMPTY);
    expect(await bal(t, job.h.walletAccountId!)).toEqual(EMPTY);
    await expectLedgerSound(t);
  });

  it('a company with an empty wallet is offered the job and its manager accepts without a hold', async () => {
    const job = await companyJob(t, { balance: 0 });
    expect(await assignmentRow(t, job.assignmentId)).toMatchObject({ providerType: 'COMPANY', status: 'ACCEPTED', feeHoldId: null, feeAmount: 0n });
    expect(await t.prisma.hold.count()).toBe(0);
    expect(await bal(t, job.co.walletAccountId)).toEqual(EMPTY);
    await expectLedgerSound(t);
  });

  it('a late customer cancel costs nothing: no debt, no compensation, and the customer can order again', async () => {
    const job = await soloJob(t, { proBalance: 0 });
    const C = t.client(job.c.token);
    const revenue0 = await platform(t, 'REVENUE');
    const promo0 = await platform(t, 'PROMO');
    await advance(t, 301_000);
    await t.client(job.h.token).call(api.pro.enRoute, { params: { id: job.assignmentId }, body: { location: BAKU.narimanov } });
    const view = await C.call(api.assignments.get, { params: { id: job.assignmentId } });
    expect(view.actions).toMatchObject({ cancel: true, cancelPenalty: 0 });
    const out = await C.call(api.assignments.cancel, { params: { id: job.assignmentId }, body: {} });
    expect(out.status).toBe('CANCELLED_BY_CUSTOMER');
    expect(await bal(t, job.c.walletAccountId)).toEqual(EMPTY);
    expect(await bal(t, job.h.walletAccountId!)).toEqual(EMPTY);
    expect(await platform(t, 'REVENUE')).toBe(revenue0);
    expect(await platform(t, 'PROMO')).toBe(promo0);
    // Not in debt: the next request is accepted.
    expect(await createRequest(t, job.c, { slug: 'plumbing' })).toMatchObject({ timing: 'NOW' });
    await expectLedgerSound(t);
  });

  it('a decline on arrival costs nothing either, and the customer can order again', async () => {
    const job = await soloJob(t, { proBalance: 0 });
    const C = t.client(job.c.token);
    const promo0 = await platform(t, 'PROMO');
    await toArrived(t, job);
    const view = await C.call(api.assignments.get, { params: { id: job.assignmentId } });
    expect(view.actions).toMatchObject({ declineOnArrival: true, declinePenalty: 0 });
    const out = await C.call(api.assignments.declineOnArrival, { params: { id: job.assignmentId }, body: {} });
    expect(out.status).toBe('DECLINED_ON_ARRIVAL');
    expect(await bal(t, job.c.walletAccountId)).toEqual(EMPTY);
    expect(await bal(t, job.h.walletAccountId!)).toEqual(EMPTY);
    expect(await platform(t, 'PROMO')).toBe(promo0);
    expect(await createRequest(t, job.c, { slug: 'plumbing' })).toMatchObject({ timing: 'NOW' });
    await expectLedgerSound(t);
  });

  it('a late provider cancel moves no money (the strike still counts)', async () => {
    const job = await soloJob(t, { proBalance: 0 });
    const revenue0 = await platform(t, 'REVENUE');
    await advance(t, 301_000);
    const out = await t.client(job.h.token).call(api.pro.cancel, { params: { id: job.assignmentId }, body: {} });
    expect(out.status).toBe('CANCELLED_BY_PROVIDER');
    expect(await bal(t, job.h.walletAccountId!)).toEqual(EMPTY);
    expect(await bal(t, job.c.walletAccountId)).toEqual(EMPTY);
    expect(await platform(t, 'REVENUE')).toBe(revenue0);
    expect(await t.prisma.strikeEvent.count({ where: { handymanId: job.h.handymanId } })).toBe(1);
    await expectLedgerSound(t);
  });
});
