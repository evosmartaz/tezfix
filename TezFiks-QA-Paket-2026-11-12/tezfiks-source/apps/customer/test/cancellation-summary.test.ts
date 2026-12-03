import { cancellationSummary, cancelledByCustomer, chargedCancelCount } from '../src/lib/orders';
import { assignment, detail } from './fixtures';

// Fixture assignment: accepted 10:01, free cancel until 10:06.
describe('cancellationSummary (UX-C04: one cancelled state + a free/late line)', () => {
  it('is null for a request that is not cancelled', () => {
    expect(cancellationSummary(detail({ status: 'SEARCHING' }))).toBeNull();
    expect(cancellationSummary(detail({ status: 'CANCELLED', cancelledAt: null }))).toBeNull();
  });

  it('a cancel before anyone accepted is free and has no "after acceptance" minutes', () => {
    const s = cancellationSummary(detail({ status: 'CANCELLED', cancelledAt: '2026-10-25T10:00:30.000Z', assignments: [] }));
    expect(s).toEqual({ cancelledAt: '2026-10-25T10:00:30.000Z', minutesAfterAccept: null, kind: 'free' });
  });

  it('a cancel inside the free window (CANCELLED_FREE) is free', () => {
    const a = assignment({ status: 'CANCELLED_FREE', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:04:00.000Z' });
    const s = cancellationSummary(detail({ status: 'CANCELLED', cancelledAt: '2026-10-25T10:04:00.000Z', assignments: [a] }));
    expect(s).toMatchObject({ minutesAfterAccept: 3, kind: 'free' });
  });

  it('a late customer cancel (CANCELLED_BY_CUSTOMER) is a charged cancel', () => {
    const a = assignment({ status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:10:00.000Z' });
    const s = cancellationSummary(detail({ status: 'CANCELLED', cancelledAt: '2026-10-25T10:10:00.000Z', assignments: [a] }));
    expect(s).toMatchObject({ minutesAfterAccept: 9, kind: 'late' });
  });

  it('a late cancel by the handyman is not charged to the customer', () => {
    const a = assignment({ status: 'CANCELLED_BY_PROVIDER', cancelledBy: 'PROVIDER', cancelledAt: '2026-10-25T10:10:00.000Z' });
    const s = cancellationSummary(detail({ status: 'CANCELLED', cancelledAt: '2026-10-25T10:10:00.000Z', assignments: [a] }));
    expect(s?.kind).toBe('free');
  });

  it('a decline on arrival also costs the penalty (spec 4.4)', () => {
    const a = assignment({ status: 'DECLINED_ON_ARRIVAL', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:30:00.000Z' });
    const r = detail({ status: 'CANCELLED', cancelledAt: '2026-10-25T10:30:00.000Z', assignments: [a] });
    expect(cancellationSummary(r)?.kind).toBe('late');
    expect(chargedCancelCount(r)).toBe(1);
  });

  it('a guarantee re-fix carries no fees, so even a late cancel is free', () => {
    const a = assignment({ status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER', cancelledAt: '2026-10-25T10:10:00.000Z' });
    const r = detail({ status: 'CANCELLED', cancelledAt: '2026-10-25T10:10:00.000Z', assignments: [a], isGuaranteeFix: true });
    expect(cancellationSummary(r)?.kind).toBe('free');
    expect(chargedCancelCount(r)).toBe(0);
  });
});

describe('chargedCancelCount (UX-C03: the penalty shown is per handyman cancelled late)', () => {
  it('counts every late-cancelled handyman and ignores free and provider cancels', () => {
    const late1 = assignment({ id: 'a1', status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER' });
    const late2 = assignment({ id: 'a2', status: 'CANCELLED_BY_CUSTOMER', cancelledBy: 'CUSTOMER' });
    const free = assignment({ id: 'a3', status: 'CANCELLED_FREE', cancelledBy: 'CUSTOMER' });
    const provider = assignment({ id: 'a4', status: 'CANCELLED_BY_PROVIDER', cancelledBy: 'PROVIDER' });
    expect(chargedCancelCount(detail({ status: 'CANCELLED', assignments: [late1, late2, free, provider] }))).toBe(2);
    expect(chargedCancelCount(detail({ status: 'CANCELLED', assignments: [free, provider] }))).toBe(0);
  });
});

describe('cancelledByCustomer ("Siz sifarişi ləğv etdiniz" only when the customer cancelled)', () => {
  it('yes when the customer cancelled a handyman', () => {
    const a = assignment({ status: 'CANCELLED_FREE', cancelledBy: 'CUSTOMER' });
    expect(cancelledByCustomer(detail({ status: 'CANCELLED', assignments: [a] }))).toBe(true);
  });

  it('yes for a search the customer stopped (no handyman, no admin reason)', () => {
    expect(cancelledByCustomer(detail({ status: 'CANCELLED', assignments: [], cancelReason: null }))).toBe(true);
  });

  it('no for an admin cancel (admins always give a reason) or an admin/system cancel of the handyman', () => {
    expect(cancelledByCustomer(detail({ status: 'CANCELLED', assignments: [], cancelReason: 'Dublikat sifariş' }))).toBe(false);
    const byAdmin = assignment({ status: 'CANCELLED_FREE', cancelledBy: 'ADMIN' });
    expect(cancelledByCustomer(detail({ status: 'CANCELLED', assignments: [byAdmin], cancelReason: null }))).toBe(false);
    const bySystem = assignment({ status: 'CANCELLED_FREE', cancelledBy: 'SYSTEM' });
    expect(cancelledByCustomer(detail({ status: 'CANCELLED', assignments: [bySystem], cancelReason: null }))).toBe(false);
  });
});
