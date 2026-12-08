import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '@tezfiks/shared';
import { createTestApp, type TestApp } from '../helpers/app';
import { BAKU, adminToken, createCompany, createCustomer, fund, type CreatedCustomer } from '../helpers/factories';
import { advance, companyJob, createRequest, goOnline, setSettings } from './helpers';

/** 12:00 Baku on 2026-11-20; the Baku day started at 2026-11-19T20:00Z. */
const NOON = '2026-11-20T08:00:00.000Z';
const TODAY_START = '2026-11-19T20:00:00.000Z';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Company = Awaited<ReturnType<typeof createCompany>>;
interface Job {
  id: string;
  number: number;
  customer: CreatedCustomer;
}

/**
 * One company with `n` online plumbing workers and `n` accepted jobs; job i is done by worker i (workers are named
 * Rauf Hüseynov, Tural Əliyev, Kamran Səfərov, Orxan Vəliyev, ...).
 */
async function companyWithJobs(t: TestApp, n: number, customerNames: string[] = []): Promise<{ co: Company; jobs: Job[] }> {
  const co = await createCompany(t, { trades: ['plumbing'], workers: n, balance: 1000 * n + 5000 });
  for (const w of co.workers) await goOnline(t, w.handymanId, BAKU.center);
  const M = t.client(co.manager.token);
  const jobs: Job[] = [];
  for (let i = 0; i < n; i++) {
    const customer = await createCustomer(t, { firstName: customerNames[i] ?? `Müştəri${i}`, lastName: 'Quliyeva' });
    const req = await createRequest(t, customer, { slug: 'plumbing' });
    const offer = await t.prisma.offer.findFirstOrThrow({ where: { requestId: req.id, companyId: co.companyId } });
    const res = await M.call(api.company.acceptOffer, {
      params: { companyId: co.companyId, offerId: offer.id },
      body: { workerIds: [co.workers[i]!.handymanId] },
    });
    jobs.push({ id: res.assignments[0]!.id, number: req.number, customer });
  }
  return { co, jobs };
}

describe('App UI.02 company data: dashboard trends, order filters, blocked members, ledger month, dispatch rows', () => {
  let t: TestApp;
  beforeAll(async () => {
    // The support desk hours come from the deploy env (read when the app module is built).
    process.env.SUPPORT_HOURS = '09:00-21:00';
    t = await createTestApp();
  });
  afterAll(async () => {
    delete process.env.SUPPORT_HOURS;
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    await setSettings(t, { minCandidates: 0 });
  });

  it('W1 dashboard: jobs vs the same time yesterday, fee jobs × the fee, 7-day cancellations against the week before', async () => {
    t.clock.set(NOON);
    const { co, jobs } = await companyWithJobs(t, 6);
    // The free-cancel windows close: every fee is captured today (12:05 Baku).
    await advance(t, 301_000);
    const todayStart = Date.parse(TODAY_START);
    const move = (i: number, acceptedAtMs: number, status?: 'CANCELLED_BY_CUSTOMER' | 'COMPLETED' | 'NO_SHOW') =>
      t.prisma.assignment.update({
        where: { id: jobs[i]!.id },
        data: { acceptedAt: new Date(acceptedAtMs), freeCancelUntil: new Date(acceptedAtMs + 300_000), ...(status ? { status } : {}) },
      });
    // Jobs 0 and 1 stay today; 2 = yesterday 10:00 (before the same time), 3 = yesterday 13:00 (after it, cancelled),
    // 4 = three days ago (completed), 5 = ten days ago (the week before, no-show).
    await move(2, todayStart - DAY + 10 * HOUR);
    await move(3, todayStart - DAY + 13 * HOUR, 'CANCELLED_BY_CUSTOMER');
    await move(4, todayStart - 3 * DAY + 9 * HOUR, 'COMPLETED');
    await move(5, todayStart - 10 * DAY + 9 * HOUR, 'NO_SHOW');

    const d = await t.client(co.manager.token).call(api.company.dashboard, { params: { companyId: co.companyId } });
    expect(d).toMatchObject({
      jobsToday: 2,
      jobsYesterdaySameTime: 1,
      feesToday: 2000,
      feeJobsToday: 2,
      feePerJob: 1000,
      cancellations: { week: { jobs: 5, cancelled: 1 }, prevWeek: { jobs: 1, cancelled: 1 } },
    });

    // The fee follows the platform setting.
    await setSettings(t, { requestFee: 1200 });
    expect((await t.client(co.manager.token).call(api.company.dashboard, { params: { companyId: co.companyId } })).feePerJob).toBe(1200);
  });

  it('W1 / UX-W13 orders: search by number, customer, worker or service; status, date window, sort and paged sorted lists', async () => {
    t.clock.set(NOON);
    const { co, jobs } = await companyWithJobs(t, 4, ['Aysel', 'Nizami', 'Leyla', 'Orxan']);
    const M = t.client(co.manager.token);
    const list = (query: Record<string, unknown>) => M.call(api.company.assignments, { params: { companyId: co.companyId }, query: query as never });
    const ids = (r: { items: Array<{ id: string }> }) => r.items.map((a) => a.id);
    const [j0, j1, j2, j3] = jobs as [Job, Job, Job, Job];

    // Order number with or without "#".
    expect(ids(await list({ q: String(j1.number) }))).toEqual([j1.id]);
    expect(ids(await list({ q: `#${j2.number}` }))).toEqual([j2.id]);
    // Customer first name in any case; worker name (job 2's worker is Kamran Səfərov).
    expect(ids(await list({ q: 'aysel' }))).toEqual([j0.id]);
    expect(ids(await list({ q: 'Kamran' }))).toEqual([j2.id]);
    // Every word must match: customer AND worker.
    expect(ids(await list({ q: 'Leyla Kamran' }))).toEqual([j2.id]);
    expect(ids(await list({ q: 'Aysel Kamran' }))).toEqual([]);
    expect(ids(await list({ q: 'Nizami Tural' }))).toEqual([j1.id]);
    // The service name in any language.
    expect((await list({ q: 'santexnik' })).items).toHaveLength(4);
    expect((await list({ q: 'Plumber' })).items).toHaveLength(4);
    expect((await list({ q: 'Elektrik' })).items).toHaveLength(0);

    // Status groups.
    await t.prisma.assignment.update({ where: { id: j1.id }, data: { status: 'COMPLETED' } });
    await t.prisma.assignment.update({ where: { id: j2.id }, data: { status: 'CANCELLED_FREE' } });
    await t.prisma.assignment.update({ where: { id: j3.id }, data: { status: 'DECLINED_ON_ARRIVAL' } });
    expect(ids(await list({ status: 'active' }))).toEqual([j0.id]);
    expect(ids(await list({ status: 'completed' }))).toEqual([j1.id]);
    expect(new Set(ids(await list({ status: 'cancelled' })))).toEqual(new Set([j2.id, j3.id]));

    // Date window on acceptedAt: job 3 moves to yesterday evening.
    await t.prisma.assignment.update({ where: { id: j3.id }, data: { acceptedAt: new Date(Date.parse(TODAY_START) - 2 * HOUR) } });
    const today = ids(await list({ from: TODAY_START }));
    expect(today).toHaveLength(3);
    expect(today).not.toContain(j3.id);
    expect(ids(await list({ to: TODAY_START }))).toEqual([j3.id]);

    // Sorting: number both ways, time, fee (a guarantee re-fix has no fee).
    const byNumber = [...jobs].sort((a, b) => a.number - b.number).map((j) => j.id);
    expect(ids(await list({ sort: 'number', order: 'asc' }))).toEqual(byNumber);
    expect(ids(await list({ sort: 'number', order: 'desc' }))).toEqual([...byNumber].reverse());
    expect(ids(await list({ sort: 'time', order: 'asc' }))[0]).toBe(j3.id);
    await t.prisma.assignment.update({ where: { id: j0.id }, data: { feeAmount: 0n } });
    expect(ids(await list({ sort: 'fee', order: 'asc' }))[0]).toBe(j0.id);
    expect(ids(await list({ sort: 'fee', order: 'desc' })).at(-1)).toBe(j0.id);

    // A sorted list pages with an offset cursor; filters and sort combine.
    const p1 = await list({ sort: 'number', order: 'asc', limit: 3 });
    expect(ids(p1)).toEqual(byNumber.slice(0, 3));
    expect(p1.nextCursor).toBe('3');
    const p2 = await list({ sort: 'number', order: 'asc', limit: 3, cursor: p1.nextCursor });
    expect(ids(p2)).toEqual(byNumber.slice(3));
    expect(p2.nextCursor).toBeNull();
    expect(ids(await list({ status: 'cancelled', sort: 'number', order: 'asc' }))).toEqual(byNumber.filter((id) => id === j2.id || id === j3.id));
    // Cursor kinds do not mix; bad dates are refused.
    await expect(list({ sort: 'number', cursor: j0.id })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(list({ cursor: '3' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(list({ from: 'yesterday' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    // Unchanged without filters: newest first with a keyset cursor.
    const plain = await list({ limit: 2 });
    expect(plain.items).toHaveLength(2);
    expect(plain.nextCursor).toBe(plain.items[1]!.id);
  });

  it('W2 members: a worker blocked by an admin (profile or account) is flagged with the reason', async () => {
    const co = await createCompany(t, { trades: ['plumbing'], workers: 3 });
    const [w0, w1, w2] = co.workers;
    const A = t.client((await adminToken(t)).token);
    await A.call(api.admin.blockHandyman, { params: { id: w0!.handymanId }, body: { reason: 'Saxta sənəd' } });
    await A.call(api.admin.blockUser, { params: { id: w1!.userId }, body: { reason: 'Saxta zənglər' } });
    const M = t.client(co.manager.token);
    const { items } = await M.call(api.company.members, { params: { companyId: co.companyId } });
    const byUser = new Map(items.map((m) => [m.userId, m]));
    expect(byUser.get(w0!.userId)).toMatchObject({ blocked: true, blockedReason: 'Saxta sənəd' });
    expect(byUser.get(w1!.userId)).toMatchObject({ blocked: true, blockedReason: 'Saxta zənglər' });
    expect(byUser.get(w2!.userId)).toMatchObject({ blocked: false, blockedReason: null });
    expect(byUser.get(co.manager.userId)).toMatchObject({ blocked: false, blockedReason: null });
    // Unblocked again: the flag clears.
    await A.call(api.admin.unblockHandyman, { params: { id: w0!.handymanId } });
    const again = await M.call(api.company.members, { params: { companyId: co.companyId } });
    expect(again.items.find((m) => m.userId === w0!.userId)).toMatchObject({ blocked: false, blockedReason: null });
  });

  it('W5 balance: the ledger filtered by a Baku calendar month', async () => {
    const co = await createCompany(t, { trades: ['plumbing'], workers: 1 });
    t.clock.set('2026-10-15T08:00:00.000Z');
    await fund(t, co.walletAccountId, 1000);
    t.clock.set('2026-11-10T08:00:00.000Z');
    await fund(t, co.walletAccountId, 2000);
    // 01:00 Baku on 1 December (still 30 November in UTC).
    t.clock.set('2026-11-30T21:00:00.000Z');
    await fund(t, co.walletAccountId, 3000);
    const M = t.client(co.manager.token);
    const tx = (query: { month?: string; limit?: number; cursor?: string } = {}) =>
      M.call(api.company.walletTransactions, { params: { companyId: co.companyId }, query });
    const amounts = (r: { items: Array<{ amount: number }> }) => r.items.map((e) => e.amount);
    expect(amounts(await tx({ month: '2026-10' }))).toEqual([1000]);
    expect(amounts(await tx({ month: '2026-11' }))).toEqual([2000]);
    expect(amounts(await tx({ month: '2026-12' }))).toEqual([3000]);
    expect(amounts(await tx({ month: '2026-09' }))).toEqual([]);
    expect(amounts(await tx())).toEqual([3000, 2000, 1000]);
    // Paging inside a month.
    t.clock.set('2026-11-12T08:00:00.000Z');
    await fund(t, co.walletAccountId, 500);
    const page = await tx({ month: '2026-11', limit: 1 });
    expect(amounts(page)).toEqual([500]);
    const rest = await tx({ month: '2026-11', limit: 1, cursor: page.nextCursor! });
    expect(amounts(rest)).toEqual([2000]);
    expect(rest.nextCursor).toBeNull();
    await expect(tx({ month: '2026-13' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('board 04 P1 "Ustanı seçin": each worker row carries the trade name and when the worker was last seen', async () => {
    // The wallet must cover the fee, or the company gets no offer.
    const co = await createCompany(t, { trades: ['plumbing'], workers: 3, balance: 5000 });
    const [w0, w1, w2] = co.workers;
    await goOnline(t, w0!.handymanId, BAKU.center);
    const twoHoursAgo = new Date(t.clock.nowMs() - 2 * HOUR);
    await t.prisma.handymanProfile.update({ where: { id: w1!.handymanId }, data: { lastSeenAt: twoHoursAgo } });
    // w2 does electrical work only.
    const electrical = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'electrical' } });
    await t.prisma.handymanTrade.deleteMany({ where: { handymanId: w2!.handymanId } });
    await t.prisma.handymanTrade.create({ data: { handymanId: w2!.handymanId, categoryId: electrical.id } });
    const c = await createCustomer(t);
    await createRequest(t, c, { slug: 'plumbing' });

    const offers = await t.client(co.manager.token).call(api.company.offers, { params: { companyId: co.companyId } });
    const rows = new Map(offers.items[0]!.candidateWorkers.map((w) => [w.handymanId, w]));
    expect(rows.get(w0!.handymanId)).toMatchObject({ online: true, hasTrade: true, tradeName: 'Santexnik' });
    expect(Date.parse(rows.get(w0!.handymanId)!.lastSeenAt!)).toBeGreaterThan(twoHoursAgo.getTime());
    expect(rows.get(w1!.handymanId)).toMatchObject({ online: false, hasTrade: true, tradeName: 'Santexnik', lastSeenAt: twoHoursAgo.toISOString() });
    expect(rows.get(w2!.handymanId)).toMatchObject({ hasTrade: false, tradeName: electrical.nameAz, lastSeenAt: null });
    // In the manager's language.
    const ru = await t.client(co.manager.token, 'ru').call(api.company.offers, { params: { companyId: co.companyId } });
    expect(ru.items[0]!.candidateWorkers.find((w) => w.handymanId === w1!.handymanId)?.tradeName).toBe('Сантехник');
  });

  it('board 04 P2 push: "<company> sizi #<number> sifarişinə yönləndirdi", on accept and on reassign', async () => {
    const job = await companyJob(t, { workers: 2 });
    const n = await t.prisma.notification.findFirstOrThrow({ where: { userId: job.worker.userId, type: 'WORKER_ASSIGNED' } });
    expect(n.title).toBe('Sizə yeni iş təyin olundu');
    expect(n.body).toBe(`FixPro MMC sizi #${job.requestNumber} sifarişinə yönləndirdi. Məkanı görmək üçün toxunun.`);
    const w1 = job.co.workers[1]!;
    await t.prisma.user.update({ where: { id: w1.userId }, data: { locale: 'ru' } });
    await t.client(job.co.manager.token).call(api.company.reassign, {
      params: { companyId: job.co.companyId, id: job.assignmentId },
      body: { workerId: w1.handymanId },
    });
    const r = await t.prisma.notification.findFirstOrThrow({ where: { userId: w1.userId, type: 'WORKER_ASSIGNED' } });
    expect(r.title).toBe('Вам назначена новая работа');
    expect(r.body).toBe(`Компания FixPro MMC направила вас на заказ #${job.requestNumber}. Нажмите, чтобы увидеть адрес.`);
  });

  it('public config: support hours from SUPPORT_HOURS and the B2B quote window from settings', async () => {
    const cfg = await t.client().call(api.health.config);
    expect(cfg.supportHours).toEqual({ from: '09:00', to: '21:00' });
    expect(cfg.quoteWindowHours).toBe(24);
    await setSettings(t, { quoteWindowHours: 48 });
    expect((await t.client().call(api.health.config)).quoteWindowHours).toBe(48);
  });
});
