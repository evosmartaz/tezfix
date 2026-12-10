import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { act } from '@testing-library/react-native';
import path from 'node:path';
import type { CustomerAssignment } from '@tezfiks/shared';
import { cancelFreeKey } from '../src/lib/orders';
import { IDS, PUBLIC_CONFIG, account, assignment, detail } from './fixtures';
import { completed, intent, priced, tx, wallet } from './fixtures-m3';
import { installFakeApi, route } from './helpers';
import { fail, ok, on, resetApp, signedInCustomer, type Handler } from './screen-helpers';
import { nb } from './text';

/*
 * Free launch: the server has no payment provider (GET /config/public `cardPayments: false`) and the admin fees are 0
 * (emergencyFeePerSlot, cancelPenalty). The apps then offer cash only and state no fee, hold or penalty of 0.
 * A server that does not send `cardPayments` (older builds) or sends `true` keeps today's screens: the other test
 * files cover that with the default PUBLIC_CONFIG.
 */

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
const BASE = `/assignment/${IDS.assignment}`;
const GEO = { lat: 40.4093, lng: 49.8671, formatted: 'Atatürk pr. 45, Bakı', placeId: null, district: 'Nərimanov', street: 'Atatürk pr.', building: '45', source: 'fallback' };

const CASH_ONLY = { ...PUBLIC_CONFIG, cardPayments: false };
const FREE = { ...CASH_ONLY, requestFee: 0, emergencyFeePerSlot: 0, cancelPenalty: 0, lowBalanceThreshold: 0 };
const config = (body: object): Handler => on('GET', '/config/public', () => ok(body));
const browser = () => (require('expo-web-browser') as { openAuthSessionAsync: jest.Mock }).openAuthSessionAsync;
const DEBT = { accountId: IDS.wallet, currency: 'AZN', posted: -1500, held: 0, available: -1500, isDebt: true, lowBalance: true } as const;

/** Keeps GET /config/public unanswered until the returned function is called with the config to send. */
function holdConfig(): (body: object) => Promise<void> {
  const inner = global.fetch;
  let release!: (body: object) => void;
  const gate = new Promise<object>((resolve) => (release = resolve));
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).split('?')[0].endsWith('/config/public')) {
      return new Response(JSON.stringify(await gate), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return inner(input, init);
  }) as unknown as typeof fetch;
  return async (body) => {
    await act(async () => {
      release(body);
      await gate;
    });
  };
}

function payScreen(initial: CustomerAssignment, extra: Handler[] = []) {
  const state = { a: initial, payment: intent() };
  const api = signedInCustomer({
    extra: [
      ...extra,
      on('GET', '/assignments/:id', () => ok(state.a)),
      on('GET', '/requests/:id', () => ok(detail({ status: 'IN_PROGRESS', isSearching: false, search: null, assignments: [state.a] }))),
      on('GET', '/payments/:id', () => ok(state.payment)),
      on('POST', '/assignments/:id/confirm-price', () => {
        state.a = completed({ paymentMethod: 'CASH', payment: null, guaranteeUntil: null, actions: { ...completed().actions, tip: false, guaranteeClaim: false } });
        return ok({ assignment: state.a, payment: null });
      }),
    ],
  });
  return { api, state };
}

describe('cash-only server: payment (board 02 C1)', () => {
  beforeEach(() => {
    resetApp();
    browser().mockReset();
    browser().mockResolvedValue({ type: 'cancel' });
  });

  it('offers cash alone: no card option, no guarantee card, the cash wording on the button, and confirms with CASH', async () => {
    const { api } = payScreen(priced(), [config(CASH_ONLY)]);
    const r = await renderRouter(APP_DIR, { initialUrl: `${BASE}/pay` });
    await waitFor(() => expect(screen.getByTestId('pay-summary')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('pay-method-CARD')).toBeNull());
    expect(screen.getByTestId('pay-method-CASH')).toBeTruthy();
    expect(screen.getByText('Nağd — ustaya')).toBeTruthy();
    expect(screen.queryByText('Kartla — TezFiks vasitəsilə')).toBeNull();
    expect(screen.queryByTestId('pay-guarantee')).toBeNull();
    expect(screen.queryByText('TezFiks Zəmanəti')).toBeNull();
    // Cash is the method without a tap on the option.
    expect(screen.getByText('45,00 ₼ nağd ödəyirəm')).toBeTruthy();
    expect(screen.queryByText('45,00 ₼ ödə')).toBeNull();

    await fireEvent.press(screen.getByTestId('pay-submit'));
    await waitFor(() => expect(r.getPathname()).toBe(`${BASE}/rate`));
    const calls = api.find('POST', `/assignments/${IDS.assignment}/confirm-price`);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ method: 'CASH' });
    expect(browser()).not.toHaveBeenCalled();
  });

  it('`cardPayments: true` keeps both methods and the guarantee card', async () => {
    payScreen(priced(), [config({ ...PUBLIC_CONFIG, cardPayments: true })]);
    await renderRouter(APP_DIR, { initialUrl: `${BASE}/pay` });
    await waitFor(() => expect(screen.getByTestId('pay-summary')).toBeTruthy());
    expect(screen.getByTestId('pay-method-CASH')).toBeTruthy();
    expect(screen.getByTestId('pay-method-CARD')).toBeTruthy();
    expect(screen.getByTestId('pay-guarantee')).toBeTruthy();
    expect(screen.getByText('45,00 ₼ ödə')).toBeTruthy();
  });

  it('a pay tap while the config is still loading waits for it: a cash-only answer sends nothing and switches the screen to cash, which the customer then confirms', async () => {
    const { api } = payScreen(priced());
    const answer = holdConfig();
    const r = await renderRouter(APP_DIR, { initialUrl: `${BASE}/pay` });
    await waitFor(() => expect(screen.getByTestId('pay-summary')).toBeTruthy());
    // Config unknown: the screen is as before (card preselected).
    expect(screen.getByTestId('pay-method-CARD')).toBeTruthy();
    expect(screen.getByText('45,00 ₼ ödə')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('pay-submit'));
    expect(api.find('POST', `/assignments/${IDS.assignment}/confirm-price`)).toHaveLength(0);
    await answer(CASH_ONLY);
    // No card attempt and no cash confirmation on the customer's behalf: the screen now offers cash alone and says why.
    await waitFor(() => expect(screen.queryByTestId('pay-method-CARD')).toBeNull());
    await waitFor(() => expect(within(screen.getByTestId('pay-notice')).getByText('Kartla ödəniş hazırda mümkün deyil')).toBeTruthy());
    expect(screen.getByText('45,00 ₼ nağd ödəyirəm')).toBeTruthy();
    expect(api.find('POST', `/assignments/${IDS.assignment}/confirm-price`)).toHaveLength(0);
    expect(r.getPathname()).toBe(`${BASE}/pay`);
    expect(browser()).not.toHaveBeenCalled();

    // The customer confirms the cash payment themselves.
    await fireEvent.press(screen.getByTestId('pay-submit'));
    await waitFor(() => expect(r.getPathname()).toBe(`${BASE}/rate`));
    const calls = api.find('POST', `/assignments/${IDS.assignment}/confirm-price`);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ method: 'CASH' });
    expect(browser()).not.toHaveBeenCalled();
  });
});

describe('cash-only server: no top-up entry points', () => {
  beforeEach(() => resetApp());

  function walletScreen(opts: { w?: ReturnType<typeof wallet>; acc?: ReturnType<typeof account>; cfg?: object; extra?: Handler[] } = {}) {
    return signedInCustomer({
      account: opts.acc,
      extra: [
        ...(opts.extra ?? []),
        config(opts.cfg ?? CASH_ONLY),
        on('GET', '/wallet', () => ok(opts.w ?? wallet())),
        on('GET', '/wallet/transactions', () => ok({ items: [tx()], nextCursor: null })),
      ],
    });
  }

  it('the wallet shows the balance and history without "Balansı artır" and without the note about paying by card', async () => {
    walletScreen();
    await renderRouter(APP_DIR, { initialUrl: '/wallet' });
    await waitFor(() => expect(screen.getByTestId('wallet-balance')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('wallet-topup')).toBeNull());
    expect(screen.getByTestId('wallet-posted').props.children).toBe(nb('20,00 ₼'));
    expect(screen.queryByTestId('wallet-fee-note')).toBeNull();
    expect(screen.queryByText(/kartla TezFiks vasitəsilə/)).toBeNull();
  });

  it('a /wallet?topup= link does not open the top-up sheet', async () => {
    walletScreen();
    await renderRouter(APP_DIR, { initialUrl: '/wallet?topup=15' });
    await waitFor(() => expect(screen.getByTestId('wallet-balance')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('wallet-topup')).toBeNull());
    expect(screen.queryByTestId('topup-sheet')).toBeNull();
  });

  it('with card payments the same link still opens the sheet and the note stays', async () => {
    walletScreen({ cfg: { ...PUBLIC_CONFIG, cardPayments: true } });
    await renderRouter(APP_DIR, { initialUrl: '/wallet?topup=15' });
    await waitFor(() => expect(screen.getByTestId('topup-sheet')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('wallet-topup')).toBeTruthy());
    expect(screen.getByTestId('wallet-fee-note')).toBeTruthy();
  });

  it('the home debt banner stays, without its top-up button', async () => {
    signedInCustomer({ account: account({ wallet: { ...DEBT } }), extra: [config(CASH_ONLY)] });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('home-debt')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('home-debt-topup')).toBeNull());
    expect(screen.getByText('Borc: 15,00 ₼. Yeni sifariş üçün balansı artırın')).toBeTruthy();
  });

  it('request form: an emergency shortfall and a CUSTOMER_IN_DEBT error show their text without a top-up button', async () => {
    const api = signedInCustomer({
      account: account({ wallet: { accountId: IDS.wallet, currency: 'AZN', posted: 700, held: 0, available: 700, isDebt: false, lowBalance: true } }),
      extra: [config(CASH_ONLY), on('GET', '/geo/reverse', () => ok(GEO)), on('POST', '/requests', () => fail(409, 'CUSTOMER_IN_DEBT'))],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${IDS.plumbing}` });
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Atatürk pr. 45, Bakı'));
    await fireEvent.changeText(screen.getByTestId('request-description'), 'Kran damcılayır');

    // The server refuses the request because of a debt: the message, no "Balansı artır".
    await fireEvent.press(screen.getByTestId('request-submit'));
    await waitFor(() => expect(api.find('POST', '/requests')).toHaveLength(1));
    await waitFor(() => expect(within(screen.getByTestId('request-form-error')).getByText('Balansınızda borc var. Yeni sifariş üçün balansı artırın')).toBeTruthy());
    expect(screen.queryByTestId('request-error-topup')).toBeNull();
    // The toast repeats the message, also without the top-up action.
    expect(within(screen.getByTestId('toast')).queryByText('Balansı artır')).toBeNull();

    // Emergency with a 5 ₼ fee and 7 ₼ available for two handymen: the shortfall line, no "Balansı artır".
    await fireEvent.press(screen.getByTestId('request-timing-EMERGENCY'));
    await fireEvent.press(screen.getByTestId('request-slots-inc'));
    await waitFor(() => expect(screen.getByTestId('request-emergency-shortfall')).toBeTruthy());
    expect(screen.getByText('Balans kifayət etmir, 3,00 ₼ çatmır')).toBeTruthy();
    expect(screen.queryByTestId('request-topup')).toBeNull();
  });
});

describe('free launch: request form (board 02 B3)', () => {
  beforeEach(() => resetApp());

  it('zero emergency fee and zero cancel penalty: no surcharge or hold text, no cancel rule, the cash price note', async () => {
    const api = signedInCustomer({
      account: account({ wallet: { accountId: IDS.wallet, currency: 'AZN', posted: 0, held: 0, available: 0, isDebt: false, lowBalance: false } }),
      extra: [
        config(FREE),
        on('GET', '/geo/reverse', () => ok(GEO)),
        on('POST', '/requests', () => ok(detail({ timing: 'EMERGENCY', emergencyFee: { perSlot: 0, total: 0, captured: 0 } }))),
        on('GET', '/requests/:id', () => ok(detail({ timing: 'EMERGENCY', emergencyFee: { perSlot: 0, total: 0, captured: 0 } }))),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${IDS.plumbing}` });
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Atatürk pr. 45, Bakı'));
    // The config has arrived once the cash note replaces the usual one.
    await waitFor(() => expect(within(screen.getByTestId('request-price-note')).getByText('Qiyməti usta yerində razılaşdırır. Ödəniş: iş bitəndə nağd, birbaşa ustaya.')).toBeTruthy());
    expect(screen.queryByText(/kartla/)).toBeNull();
    expect(screen.queryByText(/zəmanətli/)).toBeNull();
    expect(screen.queryByTestId('request-cancel-rule')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('request-description'), 'Su axır, təcili lazımdır');
    await fireEvent.press(screen.getByTestId('request-timing-EMERGENCY'));
    await fireEvent.press(screen.getByTestId('request-slots-inc'));
    expect(screen.queryByTestId('request-emergency')).toBeNull();
    expect(screen.queryByText(/Təcili çağırış: hər usta üçün/)).toBeNull();
    expect(screen.queryByTestId('request-wallet')).toBeNull();
    expect(screen.queryByTestId('request-emergency-shortfall')).toBeNull();
    expect(screen.queryByText(/0\s₼/)).toBeNull();
    expect(screen.queryByText(/0,00\s₼/)).toBeNull();

    // An empty balance does not block a free emergency request.
    await fireEvent.press(screen.getByTestId('request-submit'));
    await waitFor(() => expect(api.find('POST', '/requests')).toHaveLength(1));
    expect((api.find('POST', '/requests')[0].body as { timing: string; slots: number }).timing).toBe('EMERGENCY');
    expect(screen.queryByTestId('error-timing')).toBeNull();
  });

  it('cash-only with the usual fees keeps the emergency text and the cancel rule', async () => {
    signedInCustomer({ extra: [config(CASH_ONLY), on('GET', '/geo/reverse', () => ok(GEO))] });
    await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${IDS.plumbing}` });
    await waitFor(() => expect(screen.getByTestId('request-address-text').props.children).toBe('Atatürk pr. 45, Bakı'));
    await waitFor(() => expect(screen.getByText('Qiyməti usta yerində razılaşdırır. Ödəniş: iş bitəndə nağd, birbaşa ustaya.')).toBeTruthy());
    expect(within(screen.getByTestId('request-cancel-rule')).getByText(/^Qəbuldan sonra 5 dəq pulsuz ləğv, sonra 15\s₼$/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('request-timing-EMERGENCY'));
    expect(within(screen.getByTestId('request-emergency')).getByText(/^Təcili çağırış: hər usta üçün \+5\s₼, cəmi 5\s₼\./)).toBeTruthy();
  });
});

describe('free launch: search, order and tracking screens', () => {
  beforeEach(() => resetApp());

  const zeroEmergency = () => detail({ timing: 'EMERGENCY', emergencyFee: { perSlot: 0, total: 0, captured: 0 } });

  it('searching: a zero emergency fee shows no hold line, and the cancel sheet does not mention a held fee', async () => {
    signedInCustomer({ extra: [config(FREE), on('GET', '/requests/:id', () => ok(zeroEmergency()))] });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}/searching` });
    await waitFor(() => expect(screen.getByTestId('searching-cancel')).toBeTruthy());
    expect(screen.queryByTestId('searching-emergency-held')).toBeNull();
    expect(screen.queryByText(/balansınızda bloklanıb/)).toBeNull();
    await fireEvent.press(screen.getByTestId('searching-cancel'));
    await waitFor(() => expect(screen.getByText('Ləğv pulsuzdur.')).toBeTruthy());
    expect(screen.queryByText(/Bloklanmış təcili haqq/)).toBeNull();
  });

  it('request detail: no emergency fee section for a zero fee, and the cancel preview is the plain free line', async () => {
    signedInCustomer({ extra: [config(FREE), on('GET', '/requests/:id', () => ok(zeroEmergency()))] });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('request-detail-screen')).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId('detail-cancel')).toBeTruthy());
    expect(screen.queryByTestId('detail-emergency')).toBeNull();
    expect(screen.queryByText('Təcili sifariş haqqı')).toBeNull();
    await fireEvent.press(screen.getByTestId('detail-cancel'));
    await waitFor(() => expect(screen.getByTestId('detail-cancel-preview').props.children).toBe('Ləğv pulsuzdur.'));
  });

  it('request detail: a held emergency fee is still shown, and its cancel preview keeps the refund sentence', async () => {
    signedInCustomer({
      extra: [config(FREE), on('GET', '/requests/:id', () => ok(detail({ timing: 'EMERGENCY', emergencyFee: { perSlot: 500, total: 500, captured: 0 } })))],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-emergency')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('detail-cancel'));
    await waitFor(() => expect(screen.getByTestId('detail-cancel-preview').props.children).toBe('Ləğv pulsuzdur. Bloklanmış təcili haqq balansınıza qaytarılacaq.'));
  });

  it('cancelled order: a late cancel under a zero penalty shows no penalty lines and is not called "ödənişli"', async () => {
    const late = assignment({ status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:10:00.000Z' });
    signedInCustomer({
      extra: [
        config(FREE),
        on('GET', '/requests/:id', () =>
          ok(
            detail({
              status: 'CANCELLED',
              isSearching: false,
              canCancel: false,
              cancelledAt: '2026-10-25T10:10:00.000Z',
              slots: [{ index: 0, status: 'CANCELLED', assignmentId: IDS.assignment }],
              assignments: [late],
            }),
          ),
        ),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-cancel-summary')).toBeTruthy());
    // The note under the card appears once the config is known.
    await waitFor(() => expect(screen.getByTestId('detail-cancel-note')).toBeTruthy());
    expect(within(screen.getByTestId('detail-cancel-kind')).getByText('Pulsuz ləğv')).toBeTruthy();
    expect(screen.queryByText('Gec ləğv (ödənişli)')).toBeNull();
    expect(screen.queryByTestId('detail-cancel-penalty')).toBeNull();
    expect(screen.queryByTestId('detail-cancel-charged')).toBeNull();
    expect(screen.queryByText(/0,00\s₼/)).toBeNull();
  });

  function tracking(initial: ReturnType<typeof assignment>, cfg: object) {
    return signedInCustomer({
      extra: [
        config(cfg),
        on('GET', '/assignments/:id', () => ok(initial)),
        on('GET', '/requests/:id', () =>
          ok(detail({ status: 'IN_PROGRESS', isSearching: false, search: null, slotsFilled: 1, slots: [{ index: 0, status: 'FILLED', assignmentId: initial.id }], assignments: [initial] })),
        ),
      ],
    });
  }

  it('tracking: with a zero cancel penalty there is no free-cancel countdown, and cancelling is free', async () => {
    const until = new Date(Date.now() + 120_000).toISOString();
    tracking(assignment({ freeCancelUntil: until, acceptedAt: new Date(Date.now() - 180_000).toISOString() }), FREE);
    await renderRouter(APP_DIR, { initialUrl: BASE });
    await waitFor(() => expect(screen.getByTestId('tracking-cancel')).toBeTruthy());
    await waitFor(() => expect(screen.queryByTestId('tracking-free-cancel')).toBeNull());
    expect(screen.queryByTestId('tracking-free-after')).toBeNull();
    expect(screen.queryByText(/tutulur/)).toBeNull();
    await fireEvent.press(screen.getByTestId('tracking-cancel'));
    expect(screen.getByTestId('tracking-cancel-sheet-message').props.children).toBe('Ləğv pulsuzdur.');
  });

  const arrivedWith = (declinePenalty: number) =>
    assignment({
      status: 'ARRIVED',
      arrivedAt: new Date().toISOString(),
      contactUnlocked: true,
      providerPhone: '+994501112233',
      chatEnabled: true,
      actions: { ...assignment().actions, cancel: false, declineOnArrival: true, declinePenalty },
    });

  it('decline on arrival with a zero penalty asks for a plain confirmation: no amounts, no debt sentence', async () => {
    const api = tracking(arrivedWith(0), FREE);
    api.use(on('POST', '/assignments/:id/decline-on-arrival', () => ok({ ...arrivedWith(0), status: 'DECLINED_ON_ARRIVAL', actions: { ...arrivedWith(0).actions, declineOnArrival: false } })));
    await renderRouter(APP_DIR, { initialUrl: BASE });
    await waitFor(() => expect(screen.getByTestId('tracking-decline')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('tracking-decline'));
    expect(screen.getByTestId('tracking-decline-sheet-message').props.children).toBe('Usta artıq ünvandadır. İmtina etmək istədiyinizə əminsiniz?');
    expect(screen.queryByText(/tutulacaq/)).toBeNull();
    expect(screen.queryByText(/borc/)).toBeNull();
    await fireEvent.press(screen.getByTestId('tracking-decline-sheet-confirm'));
    await waitFor(() => expect(api.find('POST', `/assignments/${IDS.assignment}/decline-on-arrival`)).toHaveLength(1));
  });

  it('decline on arrival in Russian (zero penalty)', async () => {
    const { secureStore } = require('./helpers') as typeof import('./helpers');
    tracking(arrivedWith(0), FREE);
    secureStore().set('tf.language', 'ru');
    await renderRouter(APP_DIR, { initialUrl: BASE });
    await waitFor(() => expect(screen.getByTestId('tracking-decline')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('tracking-decline'));
    expect(screen.getByTestId('tracking-decline-sheet-message').props.children).toBe('Мастер уже на месте. Вы уверены, что хотите отказаться?');
  });
});

describe('cancelFreeKey', () => {
  const held = { emergencyFee: { perSlot: 500, total: 500, captured: 0 } };
  const zero = { emergencyFee: { perSlot: 0, total: 0, captured: 0 } };

  it('keeps the usual line unless the emergency fee is switched off and nothing is held', () => {
    expect(cancelFreeKey({ emergencyFee: null }, 500)).toBe('searching.cancelFree');
    expect(cancelFreeKey(held, 500)).toBe('searching.cancelFree');
    // Config not loaded yet: as before.
    expect(cancelFreeKey({ emergencyFee: null }, undefined)).toBe('searching.cancelFree');
    expect(cancelFreeKey(zero, undefined)).toBe('searching.cancelFree');
    // A request created before the fee was switched off still holds its fee.
    expect(cancelFreeKey(held, 0)).toBe('searching.cancelFree');
    expect(cancelFreeKey({ emergencyFee: null }, 0)).toBe('tracking.cancelFree');
    expect(cancelFreeKey(zero, 0)).toBe('tracking.cancelFree');
  });
});

describe('login screen promises (board 02 A1)', () => {
  beforeEach(() => resetApp());

  const CARD_PROMISE = 'Nağd və ya kartla — kartda TezFiks Zəmanəti';
  const CASH_PROMISE = 'Nağd ödəniş — iş bitəndə birbaşa ustaya';

  it('a cash-only server gets the cash promise instead of "cash or card with the guarantee"', async () => {
    installFakeApi([route('GET', '/config/public', () => ({ status: 200, body: CASH_ONLY }))]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy(), { timeout: 10_000 });
    await waitFor(() => expect(within(screen.getByTestId('email-feature3')).getByText(CASH_PROMISE)).toBeTruthy());
    expect(screen.queryByText(CARD_PROMISE)).toBeNull();
    expect(screen.getByText('Sənədləri yoxlanılmış ustalar')).toBeTruthy();
    expect(screen.getByText('Orta gözləmə 1–3 dəqiqə')).toBeTruthy();
  }, 30_000);

  it('the payment promise waits for the config, so the card text never flashes on a cash-only server', async () => {
    installFakeApi([]);
    const answer = holdConfig();
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy(), { timeout: 10_000 });
    expect(screen.getByTestId('email-feature1')).toBeTruthy();
    expect(screen.getByTestId('email-feature2')).toBeTruthy();
    expect(screen.queryByTestId('email-feature3')).toBeNull();
    expect(screen.queryByText(CARD_PROMISE)).toBeNull();
    await answer(CASH_ONLY);
    await waitFor(() => expect(within(screen.getByTestId('email-feature3')).getByText(CASH_PROMISE)).toBeTruthy());
    expect(screen.queryByText(CARD_PROMISE)).toBeNull();
  }, 30_000);

  it('a server that does not send `cardPayments`, or cannot be reached for the config, keeps the usual promise', async () => {
    installFakeApi([route('GET', '/config/public', () => ({ status: 200, body: PUBLIC_CONFIG }))]);
    const first = await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy(), { timeout: 10_000 });
    await waitFor(() => expect(within(screen.getByTestId('email-feature3')).getByText(CARD_PROMISE)).toBeTruthy());
    first.unmount();

    resetApp();
    installFakeApi([]); // GET /config/public → 404
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy(), { timeout: 10_000 });
    await waitFor(() => expect(within(screen.getByTestId('email-feature3')).getByText(CARD_PROMISE)).toBeTruthy());
    expect(screen.queryByText(CASH_PROMISE)).toBeNull();
  }, 30_000);
});
