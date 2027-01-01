import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import path from 'node:path';
import type { ChatMessage } from '@tezfiks/shared';
import { emitServerEvent, resetApp, UUID } from './pro-helpers';
import { assignment, companyView } from './fixtures';
import { apiError, installPro, ok, on } from './m4-helpers';
import { mergeMessages } from '../src/lib/chat';
import { notificationHref } from '../src/lib/notifications';

const APP_DIR = path.join(__dirname, '..', 'src', 'app');
const JOB = UUID(530);

afterEach(() => resetApp());

function msg(n: number, over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: UUID(9100 + n),
    assignmentId: JOB,
    senderSide: 'CUSTOMER',
    senderUserId: UUID(77),
    senderName: 'Nizami T.',
    body: `Salam ${n}`,
    createdAt: new Date(Date.parse('2026-10-25T10:00:00.000Z') + n * 60_000).toISOString(),
    readAt: null,
    ...over,
  };
}

describe('chat helpers', () => {
  it('merges new messages newest first, once', () => {
    const list = [msg(2), msg(1)];
    expect(mergeMessages(list, msg(3)).map((m) => m.id)).toEqual([UUID(9103), UUID(9102), UUID(9101)]);
    expect(mergeMessages(list, msg(2)).map((m) => m.id)).toEqual([UUID(9102), UUID(9101)]);
  });

  it('notification targets use ids only', () => {
    expect(notificationHref({ data: { assignmentId: 'a1' } })).toBe('/job/a1');
    expect(notificationHref({ data: { assignmentId: 'a1', companyId: 'c1' } })).toBe('/company/c1/jobs/a1');
    expect(notificationHref({ data: { projectId: 'p1' } })).toBe('/projects/p1');
    expect(notificationHref({ data: {} })).toBeNull();
  });
});

describe('chat with the customer', () => {
  it('shows the conversation, sends a message, merges socket messages and marks as read', async () => {
    const world = installPro({
      assignments: [assignment({ id: JOB, status: 'EN_ROUTE', contactUnlocked: true, chatEnabled: true, customerPhone: '+994501234567' })],
      routes: [
        on('GET', `/assignments/${JOB}/messages`, () => ok({ items: [msg(1)], nextCursor: null })),
        on('POST', `/assignments/${JOB}/messages/read`, () => ok({ ok: true })),
        on('POST', `/assignments/${JOB}/messages`, (c) =>
          ok(msg(2, { senderSide: 'PROVIDER', senderUserId: UUID(2), senderName: 'Elvin M.', body: (c.body as { body: string }).body })),
        ),
      ],
    });
    const r = await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
    await waitFor(() => expect(screen.getByTestId('job-chat')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('job-chat'));
    await waitFor(() => expect(r.getPathname()).toBe(`/job/${JOB}/chat`));
    await waitFor(() => expect(screen.getByText('Salam 1')).toBeTruthy());
    await waitFor(() => expect(world.calls.some((c) => c.path === `/assignments/${JOB}/messages/read`)).toBe(true));

    await fireEvent.changeText(screen.getByTestId('chat-input'), '  5 dəqiqəyə çatıram  ');
    await fireEvent.press(screen.getByTestId('chat-send'));
    await waitFor(() => expect(screen.getByText('5 dəqiqəyə çatıram')).toBeTruthy());
    expect(world.calls.find((c) => c.method === 'POST' && c.path === `/assignments/${JOB}/messages`)!.body).toEqual({ body: '5 dəqiqəyə çatıram' });
    expect(screen.getByTestId('chat-input').props.value).toBe('');

    await act(async () => {
      emitServerEvent('chat:message', msg(3, { body: 'Gözləyirəm' }));
      emitServerEvent('chat:message', msg(4, { assignmentId: UUID(999), body: 'Başqa sifariş' }));
    });
    await waitFor(() => expect(screen.getByText('Gözləyirəm')).toBeTruthy());
    expect(screen.queryByText('Başqa sifariş')).toBeNull();
  });

  it('CHAT_LOCKED hides the composer and explains when the chat opens', async () => {
    installPro({
      assignments: [assignment({ id: JOB })],
      routes: [on('GET', `/assignments/${JOB}/messages`, () => apiError(403, 'CHAT_LOCKED'))],
    });
    await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}/chat` });
    await waitFor(() => expect(screen.getByTestId('chat-locked')).toBeTruthy());
    expect(screen.getByText('Söhbət müştəriyə təxminən 5 dəqiqə qalmış açılacaq')).toBeTruthy();
    expect(screen.queryByTestId('chat-input')).toBeNull();
  });

  describe('header (TZ-030): whom the handyman writes to', () => {
    const chatRoutes = (items: ChatMessage[] = [msg(1)]) => [
      on('GET', `/assignments/${JOB}/messages`, () => ok({ items, nextCursor: null })),
      on('POST', `/assignments/${JOB}/messages/read`, () => ok({ ok: true })),
      on('POST', `/assignments/${JOB}/messages`, (c) =>
        ok(msg(2, { senderSide: 'PROVIDER', senderUserId: UUID(2), senderName: 'Elvin M.', body: (c.body as { body: string }).body })),
      ),
    ];
    /** The one heading of the screen (the Header title). */
    const title = () => screen.getByRole('header').props.children;

    it("shows the customer's name as the title and \"Mesajlar\" under it", async () => {
      const job = assignment({ id: JOB, status: 'EN_ROUTE', contactUnlocked: true, chatEnabled: true });
      // the API sends the initial with its period ("T."): the title still reads "Nizami T."
      installPro({ assignments: [{ ...job, customer: { ...job.customer, lastInitial: 'T.' } }], routes: chatRoutes() });
      await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}/chat` });
      await waitFor(() => expect(title()).toBe('Nizami T.'));
      expect(screen.getByText('Mesajlar')).toBeTruthy(); // the screen name stays, as the subtitle
      expect(screen.getByText('Salam 1')).toBeTruthy();
      expect(screen.getByTestId('chat-input')).toBeTruthy();
    });

    it('opened from the job screen it names the customer at once (the job is already loaded)', async () => {
      installPro({ assignments: [assignment({ id: JOB, status: 'EN_ROUTE', contactUnlocked: true, chatEnabled: true })], routes: chatRoutes([]) });
      const r = await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
      await waitFor(() => expect(screen.getByTestId('job-chat')).toBeTruthy());
      await fireEvent.press(screen.getByTestId('job-chat'));
      await waitFor(() => expect(r.getPathname()).toBe(`/job/${JOB}/chat`));
      await waitFor(() => expect(screen.getByTestId('chat-screen')).toBeTruthy());
      expect(within(screen.getByTestId('chat-screen')).getByRole('header').props.children).toBe('Nizami T.');
    });

    it('while the name cannot be loaded the title stays "Mesajlar" and the chat keeps working', async () => {
      const world = installPro({
        assignments: [],
        routes: [on('GET', `/pro/assignments/${JOB}`, () => apiError(503, 'INTERNAL')), ...chatRoutes()],
      });
      await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}/chat` });
      await waitFor(() => expect(screen.getByText('Salam 1')).toBeTruthy());
      expect(title()).toBe('Mesajlar');
      expect(screen.getAllByText('Mesajlar')).toHaveLength(1); // not repeated as a subtitle
      expect(screen.queryByTestId('chat-locked')).toBeNull();

      await fireEvent.changeText(screen.getByTestId('chat-input'), 'Salam, yoldayam');
      await fireEvent.press(screen.getByTestId('chat-send'));
      await waitFor(() => expect(screen.getByText('Salam, yoldayam')).toBeTruthy());
      expect(world.calls.find((c) => c.method === 'POST' && c.path === `/assignments/${JOB}/messages`)!.body).toEqual({ body: 'Salam, yoldayam' });
      expect(title()).toBe('Mesajlar');
    });

    it("a manager's chat names the customer too, read through the company endpoint", async () => {
      const CID = UUID(9);
      const job = assignment({
        id: JOB,
        providerType: 'COMPANY',
        status: 'EN_ROUTE',
        contactUnlocked: true,
        chatEnabled: true,
        company: { id: CID, name: 'FixPro MMC' },
        customer: { ...assignment().customer, firstName: 'Aysel', lastInitial: 'Q' },
      });
      const world = installPro({
        me: { handyman: null, companies: [{ companyId: CID, companyName: 'FixPro MMC', role: 'MANAGER', companyStatus: 'APPROVED' }] },
        profile: null,
        managedCompanies: [{ id: CID, name: 'FixPro MMC', status: 'APPROVED', role: 'MANAGER' }],
        routes: [on('GET', `/company/${CID}`, () => ok(companyView())), on('GET', `/company/${CID}/assignments/${JOB}`, () => ok(job)), ...chatRoutes([])],
      });
      await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}/chat?companyId=${CID}` });
      await waitFor(() => expect(title()).toBe('Aysel Q.'));
      expect(screen.getByText('Mesajlar')).toBeTruthy();
      // a manager is not the assigned worker: the personal endpoint would answer NOT_FOUND
      expect(world.calls.some((c) => c.method === 'GET' && c.path.startsWith(`/pro/assignments/${JOB}`))).toBe(false);
    });
  });

  it('a proposed price paid by card shows the pending payment state', async () => {
    installPro({
      assignments: [
        assignment({ id: JOB, status: 'PRICE_PROPOSED', price: { labor: 3500, materials: 1000, total: 4500 }, paymentMethod: 'CARD', paymentStatus: 'CREATED' }),
      ],
    });
    await renderRouter(APP_DIR, { initialUrl: `/job/${JOB}` });
    await waitFor(() => expect(screen.getByTestId('job-state-awaiting-customer')).toBeTruthy());
    expect(screen.getByTestId('job-payment-status').props.children).toBe('Gözləyir');
    expect(screen.getByText('Ödəniş: Kartla ödəmə')).toBeTruthy();
  });
});
