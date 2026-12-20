import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import path from 'node:path';
import { colors } from '@tezfiks/mobile';
import { IDS, assignment, detail, summary } from './fixtures';
import { ok, on, resetApp, signedInCustomer } from './screen-helpers';
import { nb } from './text';

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
const A2 = '50000000-0000-4000-a000-000000000002';

describe('orders tab and request detail', () => {
  beforeEach(() => resetApp());

  it('lists active and history requests with status, slots and pagination', async () => {
    const api = signedInCustomer({
      extra: [
        on('GET', '/requests', (c) => {
          if (c.query.scope === 'history') {
            return c.query.cursor === 'c2'
              ? ok({ items: [summary({ id: 'h3', number: 990, status: 'EXPIRED', isSearching: false })], nextCursor: null })
              : ok({ items: [summary({ id: 'h1', number: 1001, status: 'COMPLETED', isSearching: false }), summary({ id: 'h2', number: 1000, status: 'CANCELLED', isSearching: false })], nextCursor: 'c2' });
          }
          return ok({ items: [summary({ slotsRequested: 3, slotsFilled: 1, status: 'ASSIGNED' })], nextCursor: null });
        }),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: '/orders' });
    await waitFor(() => expect(screen.getByTestId(`request-card-${IDS.request}`)).toBeTruthy());
    expect(within(screen.getByTestId(`request-status-${IDS.request}`)).getByText('Usta təyin edildi')).toBeTruthy();
    expect(screen.getByText('1 / 3 usta tapıldı')).toBeTruthy();
    expect(api.find('GET', '/requests').some((c) => c.query.scope === 'active' && c.query.limit === '20')).toBe(true);

    await fireEvent.press(screen.getByTestId('orders-scope-history'));
    await waitFor(() => expect(screen.getByTestId('request-card-h1')).toBeTruthy());
    expect(screen.getByTestId('request-card-h2')).toBeTruthy();
    await fireEvent(screen.getByTestId('orders-list'), 'endReached');
    await waitFor(() => expect(screen.getByTestId('request-card-h3')).toBeTruthy());
    expect(api.find('GET', '/requests').some((c) => c.query.scope === 'history' && c.query.cursor === 'c2')).toBe(true);
    expect(within(screen.getByTestId('request-status-h3')).getByText('Usta tapılmadı')).toBeTruthy();
  });

  it('empty lists invite to order', async () => {
    signedInCustomer();
    const r = await renderRouter(APP_DIR, { initialUrl: '/orders' });
    await waitFor(() => expect(screen.getByTestId('orders-empty')).toBeTruthy());
    // UX-C20: the pull-to-refresh spinner uses the brand colour on Android (colors) and iOS (tintColor).
    const refresh = screen.getByTestId('orders-list').props.refreshControl;
    expect(refresh.props.colors).toEqual([colors.primary]);
    expect(refresh.props.tintColor).toBe(colors.primary);
    expect(screen.getByText('Aktiv sifarişiniz yoxdur')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('orders-new'));
    await waitFor(() => expect(r.getPathname()).toBe('/'));
  });

  it('request detail shows slots with providers (no phone), address details and cancels with the penalty preview', async () => {
    let current = detail({
      status: 'ASSIGNED',
      isSearching: true,
      slotsRequested: 2,
      slotsFilled: 1,
      slots: [
        { index: 0, status: 'FILLED', assignmentId: IDS.assignment },
        { index: 1, status: 'OPEN', assignmentId: null },
      ],
      assignments: [assignment(), assignment({ id: A2, status: 'CANCELLED_BY_PROVIDER', provider: { ...assignment().provider, firstName: 'Rəşad', lastName: 'Quliyev' } })],
      cancelPenaltyPreview: 1500,
    });
    const api = signedInCustomer({
      extra: [
        on('GET', '/requests/:id', () => ok(current)),
        on('POST', '/requests/:id/cancel', () => {
          current = { ...current, status: 'CANCELLED', canCancel: false, isSearching: false, cancelledAt: '2026-10-25T10:20:00.000Z' };
          return ok(current);
        }),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('request-detail-screen')).toBeTruthy());
    expect(screen.getByText('#1042')).toBeTruthy();
    expect(screen.getByText('giriş 2, mərtəbə 5, mənzil 12')).toBeTruthy();
    expect(screen.getByText('Ustalar (1 / 2)')).toBeTruthy();
    expect(within(screen.getByTestId('detail-slot-0')).getByText('Elvin Məmmədov')).toBeTruthy();
    expect(within(screen.getByTestId('detail-slot-1')).getByText('Axtarılır')).toBeTruthy();
    // The provider who cancelled stays visible as history.
    expect(within(screen.getByTestId(`detail-past-${A2}`)).getByText('Usta ləğv etdi')).toBeTruthy();
    // Still searching for the second handyman: a link to the live search.
    expect(screen.getByTestId('detail-searching')).toBeTruthy();
    expect(screen.queryByText(/\+994/)).toBeNull();

    await fireEvent.press(screen.getByTestId('detail-cancel'));
    expect(screen.getByText('Ləğv etsəniz balansınızdan 15,00 ₼ cərimə tutulacaq.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('detail-cancel-confirm'));
    await waitFor(() => expect(within(screen.getByTestId('detail-status')).getByText('Ləğv edildi')).toBeTruthy());
    expect(api.find('POST', `/requests/${IDS.request}/cancel`)).toHaveLength(1);
    expect(screen.queryByTestId('detail-cancel')).toBeNull();
  });

  it('board B7: a late customer cancel shows who cancelled, one status pill, the penalty from the config and the next steps', async () => {
    const late = assignment({ status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:10:00.000Z' });
    signedInCustomer({
      extra: [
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
    const r = await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-cancel-summary')).toBeTruthy());
    expect(screen.getByText('Sifariş #1042')).toBeTruthy();
    expect(screen.getByTestId('detail-cancel-title').props.children).toBe('Siz sifarişi ləğv etdiniz');
    // UX-C04: exactly one status pill, no slot/assignment pills and no extra "Ləğv edilib" line.
    expect(screen.getAllByTestId('detail-status')).toHaveLength(1);
    expect(within(screen.getByTestId('detail-status')).getByText('Ləğv edildi')).toBeTruthy();
    expect(screen.queryByTestId('detail-slot-0')).toBeNull();
    expect(screen.queryByTestId(`detail-assignment-${IDS.assignment}`)).toBeNull();
    expect(screen.queryByTestId('detail-cancelled-at')).toBeNull();
    expect(within(screen.getByTestId('detail-cancel-time')).getByText(/qəbuldan 9 dəq sonra$/)).toBeTruthy();
    expect(within(screen.getByTestId('detail-cancel-kind')).getByText('Gec ləğv (ödənişli)')).toBeTruthy();
    // UX-C03: the amount is the public cancelPenalty (1500 qəpik), not a literal.
    await waitFor(() => expect(within(screen.getByTestId('detail-cancel-penalty')).getByText(nb('15,00 ₼'))).toBeTruthy());
    expect(within(screen.getByTestId('detail-cancel-charged')).getByText(nb('Balansınızdan 15,00 ₼ tutuldu'))).toBeTruthy();
    expect(screen.getByText('Pulsuz ləğv müddəti usta qəbul etdikdən sonra 5 dəqiqədir. Sifariş bağlanıb, usta artıq gəlməyəcək.')).toBeTruthy();
    // UX-C11: next steps.
    await fireEvent.press(screen.getByTestId('detail-find-new'));
    await waitFor(() => expect(r.getPathname()).toBe('/request/new'));
  });

  it('board B7: a free cancel shows no penalty, and a cancel by someone else keeps a neutral title', async () => {
    signedInCustomer({
      extra: [
        on('GET', '/requests/:id', () =>
          ok(detail({ status: 'CANCELLED', isSearching: false, canCancel: false, cancelledAt: '2026-10-25T10:02:00.000Z', cancelReason: 'Dublikat sifariş' })),
        ),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-cancel-summary')).toBeTruthy());
    expect(screen.getByTestId('detail-cancel-title').props.children).toBe('Sifariş ləğv edildi');
    expect(within(screen.getByTestId('detail-cancel-kind')).getByText('Pulsuz ləğv')).toBeTruthy();
    expect(within(screen.getByTestId('detail-cancel-reason')).getByText('Dublikat sifariş')).toBeTruthy();
    // TZ-021 (QA 1.0.0): no handyman was ever assigned, so the rule about the free window after acceptance is not shown.
    expect(screen.queryByTestId('detail-cancel-note')).toBeNull();
    expect(screen.queryByTestId('detail-cancel-penalty')).toBeNull();
    expect(screen.queryByTestId('detail-cancel-charged')).toBeNull();
    expect(screen.getByTestId('detail-home')).toBeTruthy();
  });

  it('a scheduled request explains that providers will accept it later', async () => {
    signedInCustomer({ extra: [on('GET', '/requests/:id', () => ok(detail({ timing: 'SCHEDULED', scheduledAt: '2026-10-26T08:30:00.000Z' })))] });
    await renderRouter(APP_DIR, { initialUrl: `/request/${IDS.request}` });
    await waitFor(() => expect(screen.getByTestId('detail-scheduled')).toBeTruthy());
    expect(screen.getByText('Planla · 26.10.2026, 12:30')).toBeTruthy();
    expect(screen.queryByTestId('detail-searching')).toBeNull();
  });
});
