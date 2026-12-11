import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import path from 'node:path';
import type { OfferView, ProAssignment, ProviderProjectView } from '@tezfiks/shared';
import { installFakeApi, me, route } from './helpers';
import { resetApp, routeRe, signedIn, UUID } from './pro-helpers';
import { PUBLIC_CONFIG, assignment, candidate, companyView, offer, profileResponse, proProfile, providerProject, wallet } from './fixtures';
import { apiError, installPro, ok, on } from './m4-helpers';

/*
 * Free launch: the server has no payment provider (GET /config/public `cardPayments: false`) and the admin fees are 0
 * (requestFee, b2bFeePerWorkerDay). The app then offers no top-up and states no fee or reserve of 0.
 * A server that does not send `cardPayments` (older builds) or sends `true`, and any fee above 0, keeps today's
 * screens: the other test files cover that with the default PUBLIC_CONFIG.
 */

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
const CID = UUID(9);
const JOB = UUID(500);
const PID = UUID(3000);
const MANAGED = [{ id: CID, name: 'FixPro MMC', status: 'APPROVED' as const, role: 'MANAGER' as const }];
const MANAGER_ME = { handyman: null, companies: [{ companyId: CID, companyName: 'FixPro MMC', role: 'MANAGER', companyStatus: 'APPROVED' }] };
const HANDYMAN = { id: UUID(1), kind: 'SOLO', status: 'APPROVED', companyId: null, isOnline: false };

const CASH_ONLY = { ...PUBLIC_CONFIG, cardPayments: false };
const FREE = { ...CASH_ONLY, requestFee: 0, emergencyFeePerSlot: 0, cancelPenalty: 0, lowBalanceThreshold: 0 };
const WITH_CARDS = { ...PUBLIC_CONFIG, cardPayments: true };
const config = (body: object) => on('GET', '/config/public', () => ok(body));
const NO_FEE = { amount: 0, captured: false, refunded: false };

const FEE_WARNING = 'Qəbul etdikdə balansınızdan 10 ₼ platforma haqqı rezerv edilir';
const NO_BALANCE = 'Balansınız platforma haqqı üçün kifayət deyil';
const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

afterEach(() => resetApp());

function liveOffer(id: string, over: Partial<OfferView> = {}): OfferView {
  const now = Date.now();
  return offer({ id, sentAt: new Date(now).toISOString(), expiresAt: new Date(now + 30_000).toISOString(), ...over });
}

/** A solo handyman who can go online and receive `offers`; accepting answers INSUFFICIENT_BALANCE. */
function onlineHome(cfg: object, offers: OfferView[]) {
  const current = me({ firstName: 'Elvin', lastName: 'Məmmədov', handyman: HANDYMAN });
  let online = false;
  return installFakeApi([
    route('GET', '/config/public', () => ({ status: 200, body: cfg })),
    ...signedIn(() => current),
    route('GET', '/pro/profile', () => ({ status: 200, body: profileResponse({ profile: { ...proProfile(), isOnline: online } }) })),
    route('GET', '/pro/stats/today', () => ({ status: 200, body: { date: '2026-10-25', jobs: 5, earnings: 12000, fees: 5000 } })),
    route('POST', '/pro/online', (c) => {
      online = (c.body as { online: boolean }).online;
      return { status: 200, body: { isOnline: online, warnings: [] } };
    }),
    route('POST', '/pro/location', () => ({ status: 200, body: { ok: true } })),
    route('GET', '/pro/offers/current', () => ({ status: 200, body: { items: offers, serverNow: new Date().toISOString() } })),
    routeRe('POST', /^\/pro\/offers\/([^/]+)\/seen$/, () => ({ status: 200, body: { ok: true } })),
    routeRe('POST', /^\/pro\/offers\/([^/]+)\/accept$/, () => apiError(402, 'INSUFFICIENT_BALANCE')),
  ]);
}

describe('welcome screen (free launch)', () => {
  it('does not promise a "flat 10 ₼ platform fee" and asks the server nothing; the other two promises stay', async () => {
    const calls = installFakeApi([]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy());
    expect(screen.queryByTestId('email-feature1')).toBeNull();
    expect(screen.queryByText('Hər sifariş üçün sabit 10 ₼ platforma haqqı')).toBeNull();
    expect(within(screen.getByTestId('email-feature2')).getByText('Qiyməti müştəri ilə yerində razılaşdırırsınız')).toBeTruthy();
    expect(within(screen.getByTestId('email-feature3')).getByText('Fərdi usta və ya usta şirkəti kimi işləyin')).toBeTruthy();
    // QA TZ-006: the icons fit the handyman's promises (not the customer app's clock and wallet).
    expect(within(screen.getByTestId('email-feature2')).getByText('icon:pricetag-outline')).toBeTruthy();
    expect(within(screen.getByTestId('email-feature3')).getByText('icon:people-outline')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});

describe('cash-only server: no top-up entry points', () => {
  it('home: the balance card has no "Balansı artır"; with card payments it stays', async () => {
    installPro({ routes: [config(CASH_ONLY)] });
    const first = await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('home-balance')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('home-topup')).toBeNull());
    expect(screen.getByTestId('home-balance-amount')).toBeTruthy();
    first.unmount();

    await resetApp();
    installPro({ routes: [config(WITH_CARDS)] });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('home-balance')).toBeTruthy());
    expect(screen.getByTestId('home-topup')).toBeTruthy();
  });

  it('balance tab: the wallet shows the balance and the history without "Balansı artır"', async () => {
    installPro({
      routes: [config(CASH_ONLY), on('GET', '/wallet', () => ok(wallet(3400))), on('GET', '/wallet/transactions', () => ok({ items: [], nextCursor: null }))],
    });
    await renderRouter(APP_DIR, { initialUrl: '/balance' });
    await waitFor(() => expect(screen.getByTestId('wallet-available')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('wallet-topup')).toBeNull());
    expect(screen.getByTestId('wallet-available').props.children).toMatch(/^34,00\s₼$/);
    expect(screen.getByTestId('wallet-earnings')).toBeTruthy();
    expect(screen.queryByText('Balansı artır')).toBeNull();
  });

  it('company balance (manager mode): no "Balansı artır" either', async () => {
    installPro({
      me: MANAGER_ME,
      profile: null,
      managedCompanies: MANAGED,
      routes: [
        config(CASH_ONLY),
        on('GET', `/company/${CID}`, () => ok(companyView())),
        on('GET', `/company/${CID}/wallet`, () => ok(companyView().wallet)),
        on('GET', `/company/${CID}/wallet/transactions`, () => ok({ items: [], nextCursor: null })),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: '/balance' });
    await waitFor(() => expect(screen.getByTestId('wallet-available')).toBeTruthy());
    expect(screen.getByText('FixPro MMC balansı')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('wallet-topup')).toBeNull());
  });

  it('offer: an insufficient balance error is shown without the top-up action', async () => {
    const o = liveOffer(UUID(93));
    onlineHome(CASH_ONLY, [o]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('online-toggle')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('online-toggle'));
    await waitFor(() => expect(screen.getByTestId('offer-modal')).toBeTruthy());
    // The fee is above 0 here, so its warning stays.
    expect(within(screen.getByTestId('offer-fee')).getByText(FEE_WARNING)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('offer-accept'));
    await waitFor(() => expect(within(screen.getByTestId('offer-modal')).getByTestId('offer-error')).toBeTruthy());
    expect(within(screen.getByTestId('offer-modal')).getByText(NO_BALANCE)).toBeTruthy();
    expect(screen.queryByTestId('offer-topup')).toBeNull();
  });

  it('scheduled offers: the insufficient balance toast has no top-up action', async () => {
    const o = liveOffer(UUID(81), { timing: 'SCHEDULED', scheduledAt: minutesFromNow(600) });
    installPro({
      routes: [
        config(CASH_ONLY),
        on('GET', '/pro/scheduled', () => ok({ items: [o], serverNow: new Date().toISOString() })),
        on('POST', `/pro/offers/${o.id}/accept`, () => apiError(402, 'INSUFFICIENT_BALANCE')),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: '/scheduled' });
    await waitFor(() => expect(screen.getByTestId(`scheduled-${o.id}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`scheduled-accept-${o.id}`));
    await waitFor(() => expect(within(screen.getByTestId('toast')).getByText(NO_BALANCE)).toBeTruthy());
    expect(within(screen.getByTestId('toast')).queryByText('Balansı artır')).toBeNull();
  });

  it('scheduled offers with card payments keep the top-up action on that toast', async () => {
    const o = liveOffer(UUID(82), { timing: 'SCHEDULED', scheduledAt: minutesFromNow(600) });
    installPro({
      routes: [
        config(WITH_CARDS),
        on('GET', '/pro/scheduled', () => ok({ items: [o], serverNow: new Date().toISOString() })),
        on('POST', `/pro/offers/${o.id}/accept`, () => apiError(402, 'INSUFFICIENT_BALANCE')),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: '/scheduled' });
    await waitFor(() => expect(screen.getByTestId(`scheduled-${o.id}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`scheduled-accept-${o.id}`));
    await waitFor(() => expect(within(screen.getByTestId('toast')).getByText(NO_BALANCE)).toBeTruthy());
    expect(within(screen.getByTestId('toast')).getByText('Balansı artır')).toBeTruthy();
  });
});

describe('zero platform fee: no fee warning, row or tile', () => {
  it('incoming offer with fee 0 has no fee warning box', async () => {
    onlineHome(FREE, [liveOffer(UUID(77), { fee: 0 })]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('online-toggle')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('online-toggle'));
    await waitFor(() => expect(screen.getByTestId('offer-modal')).toBeTruthy());
    expect(screen.getByTestId('offer-service').props.children).toBe('Santexnik — kran təmiri');
    expect(screen.getByText('Qiymət yerində razılaşdırılır')).toBeTruthy();
    expect(screen.queryByTestId('offer-fee')).toBeNull();
    expect(screen.queryByText(/platforma haqqı rezerv edilir/)).toBeNull();
    expect(screen.getByTestId('offer-accept')).toBeTruthy();
  });

  it('scheduled offers: the fee line is shown only for a fee above 0', async () => {
    const free = liveOffer(UUID(83), { timing: 'SCHEDULED', scheduledAt: minutesFromNow(600), fee: 0 });
    const paid = liveOffer(UUID(84), { timing: 'SCHEDULED', scheduledAt: minutesFromNow(700), requestNumber: 2848 });
    installPro({ routes: [on('GET', '/pro/scheduled', () => ok({ items: [free, paid], serverNow: new Date().toISOString() }))] });
    await renderRouter(APP_DIR, { initialUrl: '/scheduled' });
    await waitFor(() => expect(screen.getByTestId(`scheduled-${free.id}`)).toBeTruthy());
    expect(screen.queryByTestId(`scheduled-fee-${free.id}`)).toBeNull();
    expect(screen.getByTestId(`scheduled-fee-${paid.id}`).props.children).toBe(FEE_WARNING);
    expect(screen.getAllByText(/platforma haqqı rezerv edilir/)).toHaveLength(1);
  });

  it('company offer with fee 0 has no fee note; the today card has no fees tile', async () => {
    const o = liveOffer(UUID(4001), {
      requestNumber: 2851,
      target: 'COMPANY',
      companyId: CID,
      fee: 0,
      candidateWorkers: [candidate(1, { firstName: 'Rauf', lastName: 'Hüseynov' }), candidate(2, { firstName: 'Tural', lastName: 'Əliyev' })],
    });
    installPro({
      me: MANAGER_ME,
      profile: null,
      managedCompanies: MANAGED,
      routes: [
        config(FREE),
        on('GET', `/company/${CID}`, () => ok(companyView())),
        on('GET', `/company/${CID}/dashboard`, () =>
          ok({ jobsToday: 4, activeJobs: 2, onlineWorkers: 2, membersCount: 3, wallet: companyView().wallet, earningsBalance: 50000, feesToday: 0, revenueToday: 18000 }),
        ),
        on('GET', `/company/${CID}/offers/current`, () => ok({ items: [o], serverNow: new Date().toISOString() })),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('home-company-mode')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId(`company-offer-${o.id}`)).toBeTruthy());
    expect(screen.getByText('Yeni sifariş #2851')).toBeTruthy();
    expect(screen.queryByTestId(`company-offer-fee-${o.id}`)).toBeNull();
    expect(screen.queryByText(/şirkət balansından/)).toBeNull();
    await waitFor(() => expect(screen.getByTestId('company-stat-jobs')).toBeTruthy());
    expect(screen.getByTestId('company-stat-revenue')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('company-stat-fees')).toBeNull());
    expect(screen.queryByText('Haqq')).toBeNull();
  });

  it('home "Bu gün": no fees tile once the fee is 0 and nothing was charged today; fees charged today are still shown', async () => {
    installPro({ routes: [config(FREE), on('GET', '/pro/stats/today', () => ok({ date: '2026-10-25', jobs: 2, earnings: 9000, fees: 0 }))] });
    const first = await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('stat-jobs')).toBeTruthy());
    expect(screen.getByTestId('stat-earnings')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('stat-fees')).toBeNull());
    first.unmount();

    // The fee was switched off today, after one job paid it: the tile still reports it.
    await resetApp();
    installPro({ routes: [config(FREE)] });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('stat-fees')).toBeTruthy());
    expect(screen.getByText(/^50\s₼$/)).toBeTruthy();
  });

  it('with the usual fee a day without fees still shows the "0 ₼" tile (unchanged)', async () => {
    installPro({ routes: [on('GET', '/pro/stats/today', () => ok({ date: '2026-10-25', jobs: 0, earnings: 0, fees: 0 }))] });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('stat-fees')).toBeTruthy());
  });

  it('balance: with a zero fee and nothing reserved there is no "Rezerv: 0,00 ₼" line and no low balance warning', async () => {
    installPro({
      routes: [config(FREE), on('GET', '/wallet', () => ok(wallet(0))), on('GET', '/wallet/transactions', () => ok({ items: [], nextCursor: null }))],
    });
    await renderRouter(APP_DIR, { initialUrl: '/balance' });
    await waitFor(() => expect(screen.getByTestId('wallet-balance')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('wallet-held')).toBeNull());
    expect(screen.getByTestId('wallet-balance').props.children).toMatch(/^0,00\s₼$/);
    expect(screen.queryByText(/Rezerv/)).toBeNull();
    expect(screen.queryByTestId('wallet-low')).toBeNull();
  });

  it('balance: an amount that is still reserved is shown under a zero fee too', async () => {
    installPro({
      routes: [
        config(FREE),
        on('GET', '/wallet', () => ok(wallet(2400, { posted: 3400, held: 1000 }))),
        on('GET', '/wallet/transactions', () => ok({ items: [], nextCursor: null })),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: '/balance' });
    await waitFor(() => expect(screen.getByTestId('wallet-held')).toBeTruthy());
    expect(screen.getByTestId('wallet-available').props.children).toMatch(/^24,00\s₼$/);
    expect(screen.getByText(/^Rezerv: 10,00\s₼/)).toBeTruthy();
  });
});

describe('a job without a platform fee (fee amount 0)', () => {
  const freeJob = (over: Partial<ProAssignment> = {}) => assignment({ id: JOB, acceptedAt: minutesFromNow(-1), freeCancelUntil: minutesFromNow(4), fee: NO_FEE, ...over });

  it('shows no fee row (and no empty money card); the free-window cancel text has no fee part', async () => {
    installPro({ assignments: [freeJob()] });
    await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
    await waitFor(() => expect(screen.getByTestId('job-full')).toBeTruthy());
    expect(screen.queryByTestId('job-fee')).toBeNull();
    expect(screen.queryByTestId('job-money')).toBeNull();
    expect(screen.queryByText(/Platforma haqqı/)).toBeNull();
    expect(screen.getByTestId('job-cancel-info').props.children).toMatch(/^Pulsuz ləğv: 0[34]:\d\d qalıb$/);
    await fireEvent.press(screen.getByTestId('job-cancel'));
    await waitFor(() => expect(screen.getByTestId('job-cancel-body')).toBeTruthy());
    expect(screen.getByTestId('job-cancel-body').props.children).toBe('Hələ pulsuz ləğv müddətindəsiniz.');
  });

  it('after the free window the cancel texts state the strike and the hand-over, not a kept fee', async () => {
    installPro({ assignments: [freeJob({ acceptedAt: minutesFromNow(-10), freeCancelUntil: minutesFromNow(-5) })] });
    await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
    await waitFor(() => expect(screen.getByTestId('job-cancel-info')).toBeTruthy());
    expect(screen.getByTestId('job-cancel-info').props.children).toBe('Pulsuz ləğv müddəti bitib: xəbərdarlıq (strike) yazılır');
    await fireEvent.press(screen.getByTestId('job-cancel'));
    await waitFor(() => expect(screen.getByTestId('job-cancel-body')).toBeTruthy());
    expect(screen.getByTestId('job-cancel-body').props.children).toBe(
      'Pulsuz ləğv müddəti bitib: profilinizə xəbərdarlıq (strike) yazılacaq. Sifariş başqa ustaya göndəriləcək.',
    );
    expect(screen.queryByText(/platforma haqqı/)).toBeNull();
  });

  it('a finished job keeps its price card, without the fee row', async () => {
    installPro({
      assignments: [
        freeJob({
          status: 'COMPLETED',
          completedAt: minutesFromNow(-30),
          price: { labor: 3500, materials: 1000, total: 4500 },
          paymentMethod: 'CASH',
          paymentStatus: null,
        }),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
    await waitFor(() => expect(screen.getByTestId('job-money')).toBeTruthy());
    expect(screen.getByTestId('job-price-total').props.children).toMatch(/^45,00\s₼$/);
    expect(screen.queryByTestId('job-fee')).toBeNull();
  });

  it('a cancelled job without a fee states no fee and no returned reserve (TZ-022 must not add a line here)', async () => {
    installPro({ assignments: [freeJob({ status: 'CANCELLED_FREE', cancelledAt: minutesFromNow(-1), cancelledBy: 'CUSTOMER' })] });
    await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
    await waitFor(() => expect(screen.getByTestId('job-state-cancelled')).toBeTruthy());
    expect(screen.queryByTestId('job-fee')).toBeNull();
    expect(screen.queryByTestId('job-money')).toBeNull();
    expect(screen.queryByText(/Platforma haqqı/)).toBeNull();
    expect(screen.queryByText(/rezerv/i)).toBeNull();
  });
});

describe('B2B projects with a zero fee per worker-day', () => {
  function quote(over: Record<string, unknown> = {}) {
    return {
      id: UUID(5000),
      projectId: PID,
      status: 'SUBMITTED' as const,
      provider: { type: 'SOLO' as const, handymanId: UUID(1), companyId: null, name: 'Elvin M.', photo: null, ratingAvg: null, ratingCount: 0, completedCount: 0, isVatPayer: false },
      totalAmount: 450000,
      workers: 4,
      days: 3,
      note: null,
      createdAt: new Date().toISOString(),
      feeHeld: 0,
      feeCaptured: false,
      ...over,
    };
  }

  const routes = (project: () => ProviderProjectView) => [
    on('GET', '/provider/projects/open', () => ok({ items: [project()] })),
    on('GET', '/provider/projects/mine', () => ok({ items: project().myQuote ? [project()] : [] })),
    on('GET', `/provider/projects/${PID}`, () => ok(project())),
  ];

  it('the open request states no fee rate and the quote form no hold preview', async () => {
    installPro({ routes: routes(() => providerProject({ feePerWorkerDay: 0 })) });
    await renderRouter(APP_DIR, { initialUrl: `/projects/${PID}` });
    await waitFor(() => expect(screen.getByTestId('quote-form')).toBeTruthy());
    expect(screen.queryByTestId('project-fee-rate')).toBeNull();
    expect(screen.queryByTestId('quote-fee')).toBeNull();
    expect(screen.queryByText(/Platforma haqqı/)).toBeNull();
    expect(screen.queryByText(/bloklanacaq/)).toBeNull();
    expect(screen.getByTestId('quote-submit')).toBeTruthy();
  });

  it('a sent quote that holds nothing has no fee line', async () => {
    installPro({ routes: routes(() => providerProject({ feePerWorkerDay: 0, myQuote: quote() as ProviderProjectView['myQuote'] })) });
    await renderRouter(APP_DIR, { initialUrl: `/projects/${PID}` });
    await waitFor(() => expect(screen.getByTestId('my-quote')).toBeTruthy());
    expect(screen.queryByTestId('my-quote-fee')).toBeNull();
    expect(screen.queryByText(/Platforma haqqı/)).toBeNull();
  });

  it('a quote sent while the fee was charged keeps its fee line after the fee is switched off', async () => {
    installPro({ routes: routes(() => providerProject({ feePerWorkerDay: 0, myQuote: quote({ feeHeld: 12000 }) as ProviderProjectView['myQuote'] })) });
    await renderRouter(APP_DIR, { initialUrl: `/projects/${PID}` });
    await waitFor(() => expect(screen.getByTestId('my-quote-fee')).toBeTruthy());
    expect(screen.getByTestId('my-quote-fee').props.children).toMatch(/^Platforma haqqı: 120\s₼ \(rezerv edilib\)$/);
  });

  it('with the usual rate the fee rate and the hold preview stay', async () => {
    installPro({ routes: routes(() => providerProject()) });
    await renderRouter(APP_DIR, { initialUrl: `/projects/${PID}` });
    await waitFor(() => expect(screen.getByTestId('quote-form')).toBeTruthy());
    expect(screen.getByTestId('project-fee-rate').props.children).toMatch(/^Platforma haqqı: 10\s₼ \/ usta \/ gün$/);
    expect(within(screen.getByTestId('quote-fee')).getByText(/^Təklif göndərildikdə balansınızdan 120\s₼ bloklanacaq/)).toBeTruthy();
  });
});
