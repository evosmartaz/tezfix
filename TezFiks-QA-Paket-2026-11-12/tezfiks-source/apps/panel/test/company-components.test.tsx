// @vitest-environment jsdom
/**
 * Company panel client components (lane P2): the dispatch board's live offers (socket offer:new / offer:closed),
 * the worker picker and accept/decline with idempotency keys, manager price entry, top-up in a new tab, settings,
 * quote fee preview, invites and live refresh filtering.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderPanel } from './render';
import { CID, OTHER_CID, PID, assignment, candidate, companyView, invite, offer, providerProject, wallet } from './company-fixtures';

const actions = vi.hoisted(() => ({
  acceptOfferAction: vi.fn(),
  declineOfferAction: vi.fn(),
  companyOffersAction: vi.fn(),
  activeAssignmentsAction: vi.fn(),
  workersLiveAction: vi.fn(),
  listAssignmentsAction: vi.fn(),
  enterPriceAction: vi.fn(),
  reassignAction: vi.fn(),
  cancelAssignmentAction: vi.fn(),
  updateMemberAction: vi.fn(),
  removeMemberAction: vi.fn(),
  createInviteAction: vi.fn(),
  revokeInviteAction: vi.fn(),
  listTransactionsAction: vi.fn(),
  topupAction: vi.fn(),
  setPayoutMethodAction: vi.fn(),
  updateSettingsAction: vi.fn(),
  submitQuoteAction: vi.fn(),
  withdrawQuoteAction: vi.fn(),
  addReportAction: vi.fn(),
  completeProjectAction: vi.fn(),
}));
vi.mock('@/features/company/actions', () => actions);

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/company' }));

const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('@/components/toaster', () => ({ toast: toastMock, Toaster: () => null }));

// Fake realtime: components subscribe through useSocketEvent; tests emit server events.
const socket = vi.hoisted(() => {
  const handlers = new Map<string, Set<(p: unknown) => void>>();
  return {
    handlers,
    connected: true,
    epoch: 1,
    emit(event: string, payload: unknown) {
      for (const h of handlers.get(event) ?? []) h(payload);
    },
  };
});
vi.mock('@/lib/realtime/realtime-provider', async () => {
  const React = await import('react');
  return {
    useRealtime: () => ({ socket: null, connected: socket.connected, connectionEpoch: socket.epoch }),
    useSocketEvent: (event: string, handler: (p: unknown) => void) => {
      const ref = React.useRef(handler);
      ref.current = handler;
      React.useEffect(() => {
        const fn = (p: unknown) => ref.current(p);
        if (!socket.handlers.has(event)) socket.handlers.set(event, new Set());
        socket.handlers.get(event)!.add(fn);
        return () => {
          socket.handlers.get(event)!.delete(fn);
        };
      }, [event]);
    },
  };
});

vi.mock('@/components/map/panel-map', () => ({
  BAKU_CENTER: { lat: 40.4093, lng: 49.8671 },
  PanelMap: (props: { markers?: Array<{ id: string }>; onMapClick?: (p: { lat: number; lng: number }) => void }) => (
    <div data-testid="map" data-markers={props.markers?.length ?? 0}>
      {props.onMapClick ? (
        <button type="button" onClick={() => props.onMapClick?.({ lat: 40.38, lng: 49.84 })}>
          map click
        </button>
      ) : null}
    </div>
  ),
}));

import { DispatchBoard, OfferCard } from '@/features/company/components/dispatch-board';
import { PriceDialog } from '@/features/company/components/assignment-actions';
import { LedgerMonthFilter, TopupForm } from '@/features/company/components/balance-forms';
import { RecentOrdersTable, SEARCH_DEBOUNCE_MS } from '@/features/company/components/recent-orders-table';
import { CompanySettingsForm } from '@/features/company/components/settings-form';
import { QuoteFormView } from '@/features/company/components/project-forms';
import { InvitesManager } from '@/features/company/components/workers-manager';
import { CompanyLiveRefresh } from '@/features/company/components/live-refresh';

const NBSP = ' ';

function liveOffer(over: Parameters<typeof offer>[0] = {}) {
  const now = Date.now();
  return offer({ sentAt: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 29_000).toISOString(), ...over });
}

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
  router.refresh.mockReset();
  toastMock.mockReset();
  toastMock.success.mockReset();
  toastMock.error.mockReset();
  socket.handlers.clear();
  socket.connected = true;
  socket.epoch = 1;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('OfferCard: worker picker and accept', () => {
  function renderCard(o = liveOffer(), extra: Partial<Parameters<typeof OfferCard>[0]> = {}) {
    const props = {
      companyId: CID,
      offer: o,
      state: { clockOffsetMs: 0 },
      now: Date.now(),
      walletAvailable: 23000,
      onAccepted: vi.fn(),
      onDeclined: vi.fn(),
      onGone: vi.fn(),
      onRefresh: vi.fn(),
      ...extra,
    };
    renderPanel(<OfferCard {...props} />);
    return props;
  }

  it('one open slot: picking another worker replaces the pick; busy workers are disabled', () => {
    renderCard();
    const opts = screen.getAllByRole('option');
    expect(opts[0]!.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(opts[1]!);
    expect(opts[0]!.getAttribute('aria-selected')).toBe('false');
    expect(opts[1]!.getAttribute('aria-selected')).toBe('true');
    expect((opts[2] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(opts[2]!);
    expect(opts[2]!.getAttribute('aria-selected')).toBe('false');
  });

  it('several open slots: up to slotsOpen workers, the fee note follows the selection', () => {
    renderCard(
      liveOffer({
        slotsOpen: 2,
        slotsRequested: 2,
        candidateWorkers: [candidate(), candidate({ handymanId: PID.tural, firstName: 'Tural', lastName: 'Əliyev' }), candidate({ handymanId: PID.nijat, firstName: 'Nicat', lastName: 'Quliyev', distanceM: 9000 })],
      }),
    );
    const opts = screen.getAllByRole('option');
    fireEvent.click(opts[1]!);
    expect(document.body.textContent).toContain(`Qəbulda şirkət balansından 20${NBSP}₼ tutulacaq`);
    fireEvent.click(opts[2]!);
    expect(screen.getByRole('alert').textContent).toBe('Bu sifariş üçün ən çox 2 usta seçmək olar');
    expect(opts.filter((o) => o.getAttribute('aria-selected') === 'true')).toHaveLength(2);
  });

  it('accepts with the picked workers; a network failure keeps the idempotency key for the retry', async () => {
    const props = renderCard();
    fireEvent.click(screen.getAllByRole('option')[1]!);
    actions.acceptOfferAction.mockResolvedValueOnce({ ok: false, code: 'NETWORK', message: 'İnternet yoxdur' });
    fireEvent.click(screen.getByRole('button', { name: /Qəbul et və göndər/ }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('İnternet yoxdur'));
    actions.acceptOfferAction.mockResolvedValueOnce({ ok: true, data: { assignments: [assignment()] } });
    fireEvent.click(screen.getByRole('button', { name: /Qəbul et və göndər/ }));
    await waitFor(() => expect(props.onAccepted).toHaveBeenCalledWith(props.offer, 1));
    const [first, second] = actions.acceptOfferAction.mock.calls;
    expect(first!.slice(0, 3)).toEqual([CID, PID.offer1, [PID.tural]]);
    expect(second![3]).toBe(first![3]);
    expect(String(first![3]).length).toBeGreaterThanOrEqual(8);
  });

  it('a different selection is a different operation (new key); a refused accept is not retried with the same key', async () => {
    renderCard(liveOffer({ slotsOpen: 2, slotsRequested: 2 }));
    actions.acceptOfferAction.mockResolvedValue({ ok: false, code: 'WORKER_UNAVAILABLE', message: 'Usta məşğuldur' });
    fireEvent.click(screen.getByRole('button', { name: /Qəbul et və göndər/ }));
    await waitFor(() => expect(actions.acceptOfferAction).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getAllByRole('option')[1]!);
    fireEvent.click(screen.getByRole('button', { name: /Qəbul et və göndər/ }));
    await waitFor(() => expect(actions.acceptOfferAction).toHaveBeenCalledTimes(2));
    const keys = actions.acceptOfferAction.mock.calls.map((c) => c[3]);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('an offer taken meanwhile is removed from the board', async () => {
    const props = renderCard();
    actions.acceptOfferAction.mockResolvedValue({ ok: false, code: 'OFFER_UNAVAILABLE', message: 'Artıq götürülüb' });
    fireEvent.click(screen.getByRole('button', { name: /Qəbul et və göndər/ }));
    await waitFor(() => expect(props.onGone).toHaveBeenCalled());
    expect(toastMock.error).toHaveBeenCalledWith('Artıq götürülüb');
  });

  // UX-W07: "İmtina et" can be undone for 5 seconds; the decline is sent only after that.
  it('declines after the 5-second undo window', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const props = renderCard();
    actions.declineOfferAction.mockResolvedValue({ ok: true, data: { ok: true } });
    expect(document.body.textContent).toContain('İmtina etdikdən sonra 5 saniyə ərzində geri qaytarmaq olar');
    fireEvent.click(screen.getByRole('button', { name: /İmtina et/ }));
    expect(screen.getByTestId('decline-undo').textContent).toContain('İmtina edilir: 5 san');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(screen.getByTestId('decline-undo').textContent).toContain('İmtina edilir: 1 san');
    expect(actions.declineOfferAction).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(actions.declineOfferAction).toHaveBeenCalledWith(CID, PID.offer1);
    expect(props.onDeclined).toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalledWith('Sifariş #2851 rədd edildi');
  });

  it('"Geri qaytar" within 5 seconds keeps the offer and sends nothing', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    const props = renderCard();
    fireEvent.click(screen.getByRole('button', { name: /İmtina et/ }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    fireEvent.click(screen.getByRole('button', { name: /Geri qaytar/ }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(actions.declineOfferAction).not.toHaveBeenCalled();
    expect(props.onDeclined).not.toHaveBeenCalled();
    expect(screen.queryByTestId('decline-undo')).toBeNull();
    expect(screen.getByRole('button', { name: /Qəbul et və göndər/ })).toBeTruthy();
  });

  it('accept is disabled when nobody can be sent and warns about a low balance', () => {
    renderCard(liveOffer({ candidateWorkers: [candidate({ busy: true })] }), { walletAvailable: 500 });
    expect((screen.getByRole('button', { name: /Qəbul et və göndər/ }) as HTMLButtonElement).disabled).toBe(true);
    renderCard(liveOffer({ id: PID.offer2 }), { walletAvailable: 500 });
    expect(document.body.textContent).toContain('Şirkət balansı bu sifariş üçün kifayət etmir.');
  });
});

describe('DispatchBoard: live updates', () => {
  function board(initialOffers = { items: [] as ReturnType<typeof offer>[], serverNow: new Date().toISOString() }) {
    return renderPanel(
      <DispatchBoard
        companyId={CID}
        initialOffers={initialOffers}
        initialAssignments={[]}
        initialWorkers={[]}
        wallet={wallet}
      />,
    );
  }

  it('offer:new for this company appears; other companies are ignored; offer:closed removes it with a notice', async () => {
    board();
    expect(screen.queryByTestId('offer-card')).toBeNull();
    act(() => socket.emit('offer:new', liveOffer({ id: PID.offer2, companyId: OTHER_CID })));
    expect(screen.queryByTestId('offer-card')).toBeNull();
    act(() => socket.emit('offer:new', liveOffer()));
    expect(screen.getByTestId('offer-card').getAttribute('data-offer-id')).toBe(PID.offer1);
    act(() => socket.emit('offer:closed', { offerId: PID.offer1, requestId: PID.request1, reason: 'TAKEN' }));
    expect(screen.queryByTestId('offer-card')).toBeNull();
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith('Sifariş #2851 artıq başqası tərəfindən götürüldü'));
  });

  it('expires an offer when its countdown reaches zero', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    const now = Date.now();
    board({
      items: [offer({ sentAt: new Date(now).toISOString(), expiresAt: new Date(now + 3000).toISOString() })],
      serverNow: new Date(now).toISOString(),
    });
    expect(screen.getByTestId('offer-card')).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(3500);
    });
    expect(screen.queryByTestId('offer-card')).toBeNull();
    expect(toastMock).toHaveBeenCalledWith('Sifariş #2851 üçün vaxt bitdi');
  });

  it('wallet:updated for this company updates the balance chip', () => {
    board();
    expect(screen.getByTestId('wallet-chip').textContent).toBe(`Balans: 230${NBSP}₼`);
    act(() => socket.emit('wallet:updated', { owner: 'company', companyId: OTHER_CID, available: 100, posted: 100 }));
    expect(screen.getByTestId('wallet-chip').textContent).toBe(`Balans: 230${NBSP}₼`);
    act(() => socket.emit('wallet:updated', { owner: 'company', companyId: CID, available: 22000, posted: 23000 }));
    expect(screen.getByTestId('wallet-chip').textContent).toBe(`Balans: 220${NBSP}₼`);
  });

  it('assignment:updated and company:workers refetch the jobs and the worker positions', async () => {
    actions.activeAssignmentsAction.mockResolvedValue({ ok: true, data: { items: [assignment({ status: 'EN_ROUTE', etaSec: 300 })], nextCursor: null } });
    actions.workersLiveAction.mockResolvedValue({ ok: true, data: { items: [] } });
    board();
    act(() => socket.emit('assignment:updated', { assignmentId: PID.asg1, requestId: PID.request1, status: 'EN_ROUTE' }));
    await waitFor(() => expect(document.querySelector('[data-column="EN_ROUTE"]')?.textContent).toContain('#2851'));
    expect(actions.activeAssignmentsAction).toHaveBeenCalledWith(CID);
    actions.workersLiveAction.mockClear();
    act(() => socket.emit('company:workers', { companyId: OTHER_CID }));
    act(() => socket.emit('company:workers', { companyId: CID }));
    await waitFor(() => expect(actions.workersLiveAction).toHaveBeenCalledTimes(1));
  });

  it('shows the polling state without a live connection', () => {
    socket.connected = false;
    board();
    expect(document.body.textContent).toContain('Yenilənir (bağlantı yoxdur)');
  });
});

describe('PriceDialog', () => {
  it('shows the total and posts labor + materials in qəpik', async () => {
    actions.enterPriceAction.mockResolvedValue({ ok: true, data: assignment({ status: 'PRICE_PROPOSED' }) });
    renderPanel(<PriceDialog companyId={CID} assignmentId={PID.asg1} />);
    fireEvent.click(screen.getByRole('button', { name: /Qiyməti daxil et/ }));
    fireEvent.change(await screen.findByLabelText('İş haqqı (₼)'), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText('Material xərci (₼)'), { target: { value: '15,50' } });
    expect(screen.getByTestId('price-total').textContent).toBe(`55,50${NBSP}₼`);
    fireEvent.click(screen.getByRole('button', { name: /Qiyməti təsdiqlə və işi bitir/ }));
    await waitFor(() => expect(actions.enterPriceAction).toHaveBeenCalled());
    const [cid, aid, body, key] = actions.enterPriceAction.mock.calls[0]!;
    expect([cid, aid, body]).toEqual([CID, PID.asg1, { labor: 4000, materials: 1550 }]);
    expect(typeof key).toBe('string');
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it('refuses an empty labour amount without calling the API', async () => {
    renderPanel(<PriceDialog companyId={CID} assignmentId={PID.asg1} />);
    fireEvent.click(screen.getByRole('button', { name: /Qiyməti daxil et/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Qiyməti təsdiqlə və işi bitir/ }));
    expect(await screen.findByText('İş haqqını düzgün daxil edin')).toBeTruthy();
    expect(actions.enterPriceAction).not.toHaveBeenCalled();
  });
});

describe('TopupForm', () => {
  it('opens the checkout in a new tab', async () => {
    const tab = { location: { href: '' }, opener: {} as unknown, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    actions.topupAction.mockResolvedValue({ ok: true, data: { paymentIntentId: PID.tx, checkoutUrl: 'https://pay.test/checkout/1' } });
    renderPanel(<TopupForm companyId={CID} />);
    fireEvent.click(screen.getByRole('button', { name: `50${NBSP}₼` }));
    fireEvent.click(screen.getByRole('button', { name: /Ödənişə keç/ }));
    await waitFor(() => expect(tab.location.href).toBe('https://pay.test/checkout/1'));
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    expect(actions.topupAction.mock.calls[0]!.slice(0, 2)).toEqual([CID, 5000]);
    expect(screen.getByRole('link', { name: /Ödəniş səhifəsini aç/ }).getAttribute('href')).toBe('https://pay.test/checkout/1');
  });

  it('validates the amount and closes the blank tab on an API error', async () => {
    const tab = { location: { href: '' }, opener: null, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    renderPanel(<TopupForm companyId={CID} />);
    fireEvent.change(screen.getByLabelText('Məbləğ (₼)'), { target: { value: '0,5' } });
    fireEvent.click(screen.getByRole('button', { name: /Ödənişə keç/ }));
    expect(await screen.findByText('1 ilə 1000 ₼ arasında məbləğ daxil edin')).toBeTruthy();
    expect(actions.topupAction).not.toHaveBeenCalled();
    actions.topupAction.mockResolvedValue({ ok: false, code: 'RATE_LIMITED', message: 'Çox sayda cəhd' });
    fireEvent.change(screen.getByLabelText('Məbləğ (₼)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: /Ödənişə keç/ }));
    expect(await screen.findByText('Çox sayda cəhd')).toBeTruthy();
    expect(tab.close).toHaveBeenCalled();
  });
});

describe('CompanySettingsForm', () => {
  const options = [{ id: PID.category, name: 'Elektrik', group: 'Ev ustaları' }, { id: PID.category2, name: 'Santexnik', group: 'Ev ustaları' }];

  it('an unchanged form does not call the API', async () => {
    renderPanel(<CompanySettingsForm company={companyView()} tradeOptions={options} />);
    fireEvent.click(screen.getByRole('button', { name: /Yadda saxla/ }));
    await waitFor(() => expect(toastMock).toHaveBeenCalledWith('Dəyişiklik yoxdur'));
    expect(actions.updateSettingsAction).not.toHaveBeenCalled();
  });

  it('switching to "Usta özü daxil edir", adding a trade and moving the base sends only those fields', async () => {
    actions.updateSettingsAction.mockResolvedValue({ ok: true, data: companyView({ finalPriceEntry: 'WORKER' }) });
    renderPanel(<CompanySettingsForm company={companyView()} tradeOptions={options} />);
    fireEvent.click(screen.getByRole('radio', { name: /Usta özü daxil edir/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Santexnik' }));
    fireEvent.click(screen.getByRole('button', { name: 'map click' }));
    fireEvent.click(screen.getByRole('button', { name: /Yadda saxla/ }));
    await waitFor(() => expect(actions.updateSettingsAction).toHaveBeenCalled());
    expect(actions.updateSettingsAction.mock.calls[0]).toEqual([
      CID,
      { finalPriceEntry: 'WORKER', tradeIds: [PID.category, PID.category2], base: { lat: 40.38, lng: 49.84 } },
    ]);
  });

  it('marks invalid fields', async () => {
    renderPanel(<CompanySettingsForm company={companyView()} tradeOptions={options} />);
    fireEvent.change(screen.getByLabelText('Xidmət radiusu (km)'), { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: /Yadda saxla/ }));
    expect(await screen.findByText('Radius 2–50 km olmalıdır')).toBeTruthy();
    expect(actions.updateSettingsAction).not.toHaveBeenCalled();
  });
});

describe('QuoteFormView', () => {
  it('previews the held fee from workers × days and submits as the company', async () => {
    actions.submitQuoteAction.mockResolvedValue({ ok: true, data: {} });
    renderPanel(<QuoteFormView companyId={CID} project={providerProject()} walletAvailable={wallet.available} />);
    const fee = () => screen.getByTestId('quote-fee').textContent ?? '';
    expect(fee()).toContain(`150${NBSP}₼`);
    fireEvent.change(screen.getByLabelText('Usta sayı'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Gün'), { target: { value: '10' } });
    expect(fee()).toContain(`200${NBSP}₼`);
    fireEvent.change(screen.getByLabelText('Ümumi qiymət (₼)'), { target: { value: '4800' } });
    fireEvent.click(screen.getByRole('button', { name: /Təklif göndər/ }));
    await waitFor(() => expect(actions.submitQuoteAction).toHaveBeenCalled());
    expect(actions.submitQuoteAction.mock.calls[0]!.slice(0, 3)).toEqual([
      CID,
      PID.project,
      { companyId: CID, totalAmount: 480000, workers: 2, days: 10 },
    ]);
  });

  it('warns when the wallet cannot cover the fee', () => {
    renderPanel(<QuoteFormView companyId={CID} project={providerProject()} walletAvailable={1000} />);
    expect(document.body.textContent).toContain('Şirkət balansı bu təklifin haqqı üçün kifayət etmir.');
  });
});

describe('InvitesManager', () => {
  it('creates an invite and shows its link', async () => {
    actions.createInviteAction.mockResolvedValue({ ok: true, data: invite });
    renderPanel(<InvitesManager companyId={CID} invites={[]} nowMs={Date.parse('2026-10-26T00:00:00.000Z')} />);
    fireEvent.click(screen.getByRole('button', { name: /Dəvət linki yarat/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Yarat' }));
    await waitFor(() => expect(actions.createInviteAction).toHaveBeenCalledWith(CID, { role: 'WORKER', maxUses: 10, expiresInDays: 7 }));
    expect(((await screen.findByLabelText('Link')) as HTMLInputElement).value).toBe(invite.url);
  });

  it('lists invites with their state and copy / revoke actions', () => {
    renderPanel(
      <InvitesManager
        companyId={CID}
        invites={[invite, { ...invite, id: PID.tx, revokedAt: '2026-10-25T12:00:00.000Z' }]}
        nowMs={Date.parse('2026-10-26T00:00:00.000Z')}
      />,
    );
    const active = document.querySelector(`[data-invite-id="${PID.invite}"]`) as HTMLElement;
    expect(active.textContent).toContain('Aktiv');
    expect(within(active).getByRole('button', { name: /Kopyala/ })).toBeTruthy();
    expect(within(active).getByText(invite.url)).toBeTruthy(); // UX-W15: the full link is shown
    // UX-W06 "Aktiv | Hamısı": only active links by default, the revoked one under "Hamısı".
    expect(document.querySelector(`[data-invite-id="${PID.tx}"]`)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hamısı' }));
    const revoked = document.querySelector(`[data-invite-id="${PID.tx}"]`) as HTMLElement;
    expect(revoked.textContent).toContain('Ləğv edilib');
    expect(within(revoked).queryByRole('button', { name: /Kopyala/ })).toBeNull();
  });
});

describe('RecentOrdersTable: server-side search, filters and sort (W1, UX-W13)', () => {
  // 2026-10-25 14:00 in Baku.
  const NOW = Date.parse('2026-10-25T10:00:00.000Z');
  const loaded = [assignment({ acceptedAt: '2026-10-25T08:00:00.000Z' })];
  const older = assignment({ id: PID.asg2, requestNumber: 1999, status: 'COMPLETED', acceptedAt: '2026-09-02T08:00:00.000Z' });

  it('the default view (today, newest first) is the loaded jobs: no request', async () => {
    renderPanel(<RecentOrdersTable companyId={CID} items={loaded} nowMs={NOW} />);
    expect(document.querySelector(`[data-assignment-id="${PID.asg1}"]`)).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, SEARCH_DEBOUNCE_MS + 50));
    });
    expect(actions.listAssignmentsAction).not.toHaveBeenCalled();
  });

  it('typing searches every job of the company on the server (debounced) and shows its rows', async () => {
    actions.listAssignmentsAction.mockResolvedValue({ ok: true, data: { items: [older], nextCursor: null } });
    renderPanel(<RecentOrdersTable companyId={CID} items={loaded} nowMs={NOW} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '#1999' } });
    // Until the server answers, the loaded jobs are filtered locally (nothing matches here).
    expect(document.querySelector(`[data-assignment-id="${PID.asg1}"]`)).toBeNull();
    await waitFor(() => expect(document.querySelector(`[data-assignment-id="${PID.asg2}"]`)).toBeTruthy());
    expect(actions.listAssignmentsAction).toHaveBeenCalledTimes(1);
    expect(actions.listAssignmentsAction).toHaveBeenCalledWith(CID, {
      limit: 50,
      sort: 'time',
      order: 'desc',
      q: '#1999',
      from: '2026-10-24T20:00:00.000Z',
    });
    expect(screen.getByText('#1999')).toBeTruthy();
  });

  it('period, status and a column sort go to the server too', async () => {
    actions.listAssignmentsAction.mockResolvedValue({ ok: true, data: { items: [older], nextCursor: null } });
    renderPanel(<RecentOrdersTable companyId={CID} items={loaded} nowMs={NOW} />);
    const [period, status] = screen.getAllByRole('combobox') as HTMLSelectElement[];
    fireEvent.change(period!, { target: { value: 'all' } });
    fireEvent.change(status!, { target: { value: 'completed' } });
    await waitFor(() => expect(document.querySelector(`[data-assignment-id="${PID.asg2}"]`)).toBeTruthy());
    expect(actions.listAssignmentsAction).toHaveBeenLastCalledWith(CID, { limit: 50, sort: 'time', order: 'desc', status: 'completed' });
    fireEvent.click(screen.getByRole('button', { name: /Haqq/ }));
    await waitFor(() =>
      expect(actions.listAssignmentsAction).toHaveBeenLastCalledWith(CID, { limit: 50, sort: 'fee', order: 'desc', status: 'completed' }),
    );
  });

  it('a failed server search keeps the loaded jobs and says so', async () => {
    actions.listAssignmentsAction.mockResolvedValue({ ok: false, code: 'INTERNAL', message: 'Server xətası' });
    renderPanel(<RecentOrdersTable companyId={CID} items={loaded} nowMs={NOW} />);
    const [period] = screen.getAllByRole('combobox') as HTMLSelectElement[];
    fireEvent.change(period!, { target: { value: 'week' } });
    await waitFor(() => expect(screen.getByText(/Serverdə axtarış alınmadı/)).toBeTruthy());
    expect(document.querySelector(`[data-assignment-id="${PID.asg1}"]`)).toBeTruthy();
  });
});

describe('LedgerMonthFilter (W5)', () => {
  it('picking a month puts it in the URL; "Bütün aylar" removes it', () => {
    const options = [
      { value: '2026-11', label: 'Noyabr 2026' },
      { value: '2026-10', label: 'Oktyabr 2026' },
    ];
    const { rerender } = renderPanel(<LedgerMonthFilter options={options} />);
    const select = screen.getByTestId('ledger-month') as HTMLSelectElement;
    expect(select.value).toBe('');
    fireEvent.change(select, { target: { value: '2026-10' } });
    expect(router.replace).toHaveBeenLastCalledWith('/company?month=2026-10', { scroll: false });
    rerender(<LedgerMonthFilter month="2026-10" options={options} />);
    fireEvent.change(screen.getByTestId('ledger-month'), { target: { value: '' } });
    expect(router.replace).toHaveBeenLastCalledWith('/company', { scroll: false });
  });
});

describe('CompanyLiveRefresh', () => {
  it('refreshes for this company events only (debounced)', async () => {
    vi.useFakeTimers();
    renderPanel(<CompanyLiveRefresh companyId={CID} topics={['workers', 'wallet']} debounceMs={100} />);
    act(() => socket.emit('company:workers', { companyId: OTHER_CID }));
    act(() => socket.emit('wallet:updated', { owner: 'company', companyId: OTHER_CID, available: 1, posted: 1 }));
    act(() => socket.emit('assignment:updated', { assignmentId: PID.asg1, requestId: PID.request1, status: 'EN_ROUTE' }));
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(router.refresh).not.toHaveBeenCalled();
    act(() => socket.emit('company:workers', { companyId: CID }));
    act(() => socket.emit('wallet:updated', { owner: 'company', companyId: CID, available: 1, posted: 1 }));
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
