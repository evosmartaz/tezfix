import { act } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import path from 'node:path';
import { StyleSheet } from 'react-native';
import { searchCategories } from '../src/lib/categories';
import { autoCashDelay } from '../src/lib/payments';
import { scheduleErrorKey } from '../src/lib/requestPayload';
import { validateScheduledAt } from '../src/lib/timing';
import { IDS, PUBLIC_CONFIG, assignment, categories, detail } from './fixtures';
import { enRoute, priced, wallet } from './fixtures-m3';
import { installFakeApi } from './helpers';
import { flush, ok, on, resetApp, signedInCustomer } from './screen-helpers';

// Fixes for the findings of the manual QA report of TezFiks 1.0.0 (2026-12-10) in the customer app. The findings that
// changed an existing expectation are marked "QA TZ-…" in the test file of their screen.

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
const GEO = { lat: 40.4093, lng: 49.8671, formatted: 'Atatürk pr. 45, Bakı', placeId: null, district: 'Nərimanov', street: 'Atatürk pr.', building: '45', source: 'fallback' };
const slugs = (list: { slug: string }[]) => list.map((c) => c.slug);

describe('QA TZ-027: service search', () => {
  const plumbing = categories().find((c) => c.slug === 'plumbing')!;
  const tv = { ...plumbing, id: '20000000-0000-4000-a000-0000000000f1', slug: 'tv-repair', name: 'Televizor təmiri', names: { az: 'Televizor təmiri', ru: 'Ремонт телевизоров', en: 'TV repair' }, keywords: ['ekran', 'televizor'], sortOrder: 0 };
  // The TV repair comes first in the catalogue, so only the matching rule can keep it out of the "kran" results.
  const items = [tv, ...categories()];

  it('"kran" finds the plumber and not the TV repair whose keyword "ekran" only contains it', () => {
    expect(slugs(searchCategories(items, 'kran'))).toEqual(['plumbing']);
    expect(slugs(searchCategories(items, 'КРАН'))).toEqual(['plumbing']);
  });

  it('a word that starts a keyword still finds its service, and a match inside a word is the fallback', () => {
    expect(slugs(searchCategories(items, 'ekran'))).toEqual(['tv-repair']);
    expect(slugs(searchCategories(items, 'tele'))).toEqual(['tv-repair']);
    // Nothing starts with "levizor": the inside-a-word match is still better than an empty list.
    expect(slugs(searchCategories(items, 'levizor'))).toEqual(['tv-repair']);
  });
});

describe('QA TZ-018: a planned time in the past', () => {
  const NOW = new Date('2026-12-10T08:00:00.000Z');
  const cfg = { scheduledMinLeadMin: 30, scheduledMaxLeadDays: 30 };

  it('is its own error, not "too soon"', () => {
    expect(validateScheduledAt(new Date(NOW.getTime() - 60_000), NOW, cfg)).toBe('SCHEDULE_IN_PAST');
    expect(validateScheduledAt(new Date(NOW.getTime() - 86_400_000), NOW, cfg)).toBe('SCHEDULE_IN_PAST');
    expect(validateScheduledAt(NOW, NOW, cfg)).toBe('SCHEDULE_IN_PAST');
    // Still ahead, but inside the minimum lead: "too soon" as before.
    expect(validateScheduledAt(new Date(NOW.getTime() + 60_000), NOW, cfg)).toBe('SCHEDULE_TOO_SOON');
  });

  it('maps every schedule problem to its text key', () => {
    expect(scheduleErrorKey(new Date(NOW.getTime() - 60_000), NOW, cfg)).toBe('request.errors.scheduleInPast');
    expect(scheduleErrorKey(new Date(NOW.getTime() + 60_000), NOW, cfg)).toBe('request.errors.scheduleTooSoon');
    expect(scheduleErrorKey(new Date(NOW.getTime() + 40 * 86_400_000), NOW, cfg)).toBe('request.errors.scheduleTooFar');
    expect(scheduleErrorKey(null, NOW, cfg)).toBe('request.errors.scheduleRequired');
    expect(scheduleErrorKey(new Date(NOW.getTime() + 2 * 3_600_000), NOW, cfg)).toBeUndefined();
  });
});

describe('QA fixes on the order form', () => {
  beforeEach(() => resetApp());

  async function openForm(categoryId: string) {
    await renderRouter(APP_DIR, { initialUrl: `/request/new?categoryId=${categoryId}` });
    await waitFor(() => expect(screen.getByTestId('create-request-screen')).toBeTruthy());
  }

  it('TZ-018: a past date is refused as soon as it is picked, before "Sifariş et"', async () => {
    const { DateTimePickerAndroid } = require('@react-native-community/datetimepicker') as { DateTimePickerAndroid: { open: jest.Mock } };
    const api = signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm(IDS.plumbing);
    await fireEvent.press(screen.getByTestId('request-timing-SCHEDULED'));
    expect(screen.getByTestId('scheduled-hint').props.children).toBe('Vaxt Bakı vaxtı ilə göstərilir');

    await fireEvent.press(screen.getByTestId('scheduled-date'));
    const dateArgs = DateTimePickerAndroid.open.mock.calls.at(-1)[0];
    const yesterday = new Date(Date.now() - 86_400_000);
    await act(async () => dateArgs.onChange({ type: 'set', nativeEvent: { timestamp: yesterday.getTime(), utcOffset: 240 } }, yesterday));
    expect(screen.getByTestId('scheduled-hint').props.children).toBe('Keçmiş vaxt seçilə bilməz');
    expect(api.find('POST', '/requests')).toHaveLength(0);

    // A date that is fine again clears the message.
    await fireEvent.press(screen.getByTestId('scheduled-date'));
    const again = DateTimePickerAndroid.open.mock.calls.at(-1)[0];
    const inTwoDays = new Date(Date.now() + 2 * 86_400_000);
    await act(async () => again.onChange({ type: 'set', nativeEvent: { timestamp: inTwoDays.getTime(), utcOffset: 240 } }, inTwoDays));
    expect(screen.getByTestId('scheduled-hint').props.children).toBe('Vaxt Bakı vaxtı ilə göstərilir');
  });

  it('TZ-026: a car service shows a car example in the description field, a home service the home one', async () => {
    signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm(IDS.battery);
    expect(screen.getByTestId('request-description').props.placeholder).toBe('Məsələn: maşın işə düşmür, akkumulyator oturub');
  });

  it('TZ-026: a home service keeps the home example', async () => {
    signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await openForm(IDS.plumbing);
    expect(screen.getByTestId('request-description').props.placeholder).toBe('Məsələn: mətbəxdə kran damcılayır, sifon da yoxlanmalıdır');
  });
});

describe('QA TZ-021: what a cancel says about money', () => {
  beforeEach(() => resetApp());

  it('an order cancelled before any handyman accepted does not talk about a window "after the handyman accepted"', async () => {
    signedInCustomer({
      extra: [on('GET', '/requests/:id', () => ok(detail({ status: 'CANCELLED', isSearching: false, search: null, canCancel: false, cancelledAt: '2026-10-25T10:02:00.000Z' })))],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-cancel-note')).toBeTruthy());
    expect(screen.getByTestId('detail-cancel-note').props.children).toBe('Sifariş usta tapılmadan ləğv edilib. Sizdən heç nə tutulmayıb.');
  });

  it('an order cancelled after a handyman accepted keeps the free-window explanation', async () => {
    const cancelled = assignment({ status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:02:00.000Z' });
    signedInCustomer({
      extra: [
        on('GET', '/requests/:id', () =>
          ok(detail({ status: 'CANCELLED', isSearching: false, search: null, canCancel: false, cancelledAt: '2026-10-25T10:02:00.000Z', slots: [{ index: 0, status: 'CANCELLED', assignmentId: cancelled.id }], assignments: [cancelled] })),
        ),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-cancel-note')).toBeTruthy());
    expect(screen.getByTestId('detail-cancel-note').props.children).toBe('Pulsuz ləğv müddəti usta qəbul etdikdən sonra 5 dəqiqədir. Sifariş bağlanıb, usta artıq gəlməyəcək.');
  });

  it('cancelling an ordinary search promises no refund of an emergency fee that was never held', async () => {
    signedInCustomer({ extra: [on('GET', '/requests/:id', () => ok(detail()))] });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}/searching` });
    await waitFor(() => expect(screen.getByTestId('searching-cancel')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('searching-cancel'));
    expect(screen.getByText('Ləğv pulsuzdur.')).toBeTruthy();
    expect(screen.queryByText('Ləğv pulsuzdur. Bloklanmış təcili haqq balansınıza qaytarılacaq.')).toBeNull();
  });

  it('cancelling an emergency search still says the held fee comes back', async () => {
    signedInCustomer({ extra: [on('GET', '/requests/:id', () => ok(detail({ timing: 'EMERGENCY', emergencyFee: { perSlot: 500, total: 500, captured: 0 } })))] });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}/searching` });
    await waitFor(() => expect(screen.getByTestId('searching-cancel')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('searching-cancel'));
    expect(screen.getByText('Ləğv pulsuzdur. Bloklanmış təcili haqq balansınıza qaytarılacaq.')).toBeTruthy();
  });
});

describe('QA TZ-028: a cancelled handyman', () => {
  beforeEach(() => resetApp());

  it('has no call or chat buttons on the tracking screen', async () => {
    const unlocked = { contactUnlocked: true, chatEnabled: true, providerPhone: '+994501112233' };
    const state = { a: enRoute(unlocked) };
    const api = signedInCustomer({
      extra: [
        on('GET', '/assignments/:id', () => ok(state.a)),
        on('GET', '/requests/:id', () =>
          ok(detail({ status: 'IN_PROGRESS', isSearching: false, search: null, slotsFilled: 1, slots: [{ index: 0, status: 'FILLED', assignmentId: state.a.id }], assignments: [assignment({ id: state.a.id })] })),
        ),
        on('POST', '/assignments/:id/cancel', () => {
          state.a = enRoute({ ...unlocked, status: 'CANCELLED_BY_CUSTOMER', cancelledAt: new Date().toISOString(), cancelledBy: 'CUSTOMER', actions: { ...enRoute().actions, cancel: false } });
          return ok(state.a);
        }),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/assignment/${IDS.assignment}` });
    // While the handyman is on the way and the contact is unlocked, both buttons are there.
    await waitFor(() => expect(screen.getByTestId('tracking-call')).toBeTruthy());
    expect(screen.getByTestId('tracking-chat')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('tracking-cancel'));
    await fireEvent.changeText(screen.getByTestId('tracking-cancel-sheet-reason'), 'Planlarım dəyişdi');
    await fireEvent.press(screen.getByTestId('tracking-cancel-sheet-confirm'));
    await waitFor(() => expect(api.find('POST', `/assignments/${IDS.assignment}/cancel`)).toHaveLength(1));
    await waitFor(() => expect(screen.getByText('Usta ləğv edildi')).toBeTruthy());
    // The server still reports the contact as unlocked; a cancelled handyman is not to be called or written to.
    expect(screen.queryByTestId('tracking-call')).toBeNull();
    expect(screen.queryByTestId('tracking-chat')).toBeNull();
    expect(screen.queryByTestId('tracking-cancel')).toBeNull();
  });
});

describe('QA TZ-015: empty chat', () => {
  beforeEach(() => resetApp());

  it('"Hələ mesaj yoxdur" is turned back by the list alone (no own flip that would leave it mirrored on Android)', async () => {
    signedInCustomer({
      extra: [
        on('GET', '/assignments/:id', () => ok(enRoute({ etaSec: 200, contactUnlocked: true, providerPhone: '+994501112233', chatEnabled: true }))),
        on('GET', '/assignments/:id/messages', () => ok({ items: [], nextCursor: null })),
        on('POST', '/assignments/:id/messages/read', () => ok({ ok: true })),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/assignment/${IDS.assignment}/chat` });
    await waitFor(() => expect(screen.getByTestId('chat-empty')).toBeTruthy());
    expect(screen.getByTestId('chat-empty').props.children).toBe('Hələ mesaj yoxdur');
    // Android turns an inverted list with scale -1 (both axes); the empty text gets exactly that from the list.
    expect(StyleSheet.flatten(screen.getByTestId('chat-empty').props.style).transform).toEqual([{ scale: -1 }]);
  });
});

describe('QA TZ-019: a money sheet forgets the message about the previous amount', () => {
  beforeEach(() => resetApp());

  it('top-up: the "maximum" message goes away when the amount changes', async () => {
    const api = signedInCustomer({
      extra: [on('GET', '/wallet', () => ok(wallet())), on('GET', '/wallet/transactions', () => ok({ items: [], nextCursor: null }))],
    });
    await renderRouter(APP_DIR, { initialUrl: '/wallet' });
    await waitFor(() => expect(screen.getByTestId('wallet-topup')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('wallet-topup'));
    await fireEvent.changeText(screen.getByTestId('topup-amount-custom'), '1500');
    await fireEvent.press(screen.getByTestId('topup-pay'));
    expect(screen.getByText('Maksimum məbləğ 1000 ₼-dir')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('topup-amount-custom'), '50');
    expect(screen.queryByText('Maksimum məbləğ 1000 ₼-dir')).toBeNull();
    expect(api.find('POST', '/wallet/topup')).toHaveLength(0);
  });
});

describe('QA TZ-014: an unanswered price closes as cash, and the payment screen says so', () => {
  beforeEach(() => resetApp());

  it('reads the delay as whole hours when it is, minutes otherwise, and nothing when the server does not report it', () => {
    expect(autoCashDelay(1440)).toEqual({ unit: 'hours', n: 24 });
    expect(autoCashDelay(60)).toEqual({ unit: 'hours', n: 1 });
    expect(autoCashDelay(10)).toEqual({ unit: 'minutes', n: 10 });
    expect(autoCashDelay(90)).toEqual({ unit: 'minutes', n: 90 });
    expect(autoCashDelay(undefined)).toBeNull();
    expect(autoCashDelay(null)).toBeNull();
    expect(autoCashDelay(0)).toBeNull();
  });

  const openPay = async (config: Record<string, unknown>) => {
    const a = priced();
    signedInCustomer({
      extra: [
        on('GET', '/config/public', () => ok(config)),
        on('GET', '/assignments/:id', () => ok(a)),
        on('GET', '/requests/:id', () => ok(detail({ status: 'IN_PROGRESS', isSearching: false, search: null, assignments: [a] }))),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/assignment/${IDS.assignment}/pay` });
    await waitFor(() => expect(screen.getByTestId('pay-summary')).toBeTruthy());
  };

  it('production delay (24 hours)', async () => {
    await openPay({ ...PUBLIC_CONFIG, autoCompleteAfterMin: 1440 });
    await waitFor(() => expect(screen.getByTestId('pay-auto-cash')).toBeTruthy());
    expect(within(screen.getByTestId('pay-auto-cash')).getByText('24 saat ərzində cavab verməsəniz, sifariş nağd ödənilmiş kimi bağlanacaq.')).toBeTruthy();
  });

  it('demo delay (10 minutes)', async () => {
    await openPay({ ...PUBLIC_CONFIG, autoCompleteAfterMin: 10 });
    await waitFor(() => expect(screen.getByTestId('pay-auto-cash')).toBeTruthy());
    expect(within(screen.getByTestId('pay-auto-cash')).getByText('10 dəqiqə ərzində cavab verməsəniz, sifariş nağd ödənilmiş kimi bağlanacaq.')).toBeTruthy();
  });

  it('an older server that does not report the delay: no promise is made', async () => {
    await openPay(PUBLIC_CONFIG);
    await flush(20);
    expect(screen.queryByTestId('pay-auto-cash')).toBeNull();
  });
});

describe('QA TZ-004: the location permission is not asked on the login screen', () => {
  beforeEach(() => resetApp());

  it('a signed-out start shows the login screen without asking for the location', async () => {
    const Location = require('expo-location') as { requestForegroundPermissionsAsync: jest.Mock; getCurrentPositionAsync: jest.Mock };
    Location.requestForegroundPermissionsAsync.mockClear();
    Location.getCurrentPositionAsync.mockClear();
    installFakeApi([]);
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy(), { timeout: 10_000 });
    await flush(50);
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  it('the home screen of a signed-in customer still asks, to show the services near them', async () => {
    const Location = require('expo-location') as { requestForegroundPermissionsAsync: jest.Mock };
    Location.requestForegroundPermissionsAsync.mockClear();
    signedInCustomer({ extra: [on('GET', '/geo/reverse', () => ok(GEO))] });
    await renderRouter(APP_DIR, { initialUrl: '/' });
    await waitFor(() => expect(screen.getByTestId('home-screen')).toBeTruthy(), { timeout: 10_000 });
    await waitFor(() => expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalled());
  });
});
