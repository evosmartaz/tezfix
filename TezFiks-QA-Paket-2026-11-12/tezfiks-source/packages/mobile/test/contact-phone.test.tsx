import React, { type ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initI18n } from '../src/i18n';
import { createMobileRuntime, RuntimeProvider } from '../src/runtime';
import { createMemoryStorage } from '../src/storage';
import { ToastProvider } from '../src/ui/Toast';
import { AccountSummary } from '../src/screens/AccountSummary';
import { contactPhoneValue, phoneDigitsOf } from '../src/screens/ContactPhone';
import { makeMe } from './fixtures';

const BASE = 'http://10.0.2.2:3000/tezfix/api';
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const tokens = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  accessExpiresAt: '2026-10-25T10:15:00.000Z',
  refreshExpiresAt: '2026-11-24T10:00:00.000Z',
};

type Reply = { status: number; body?: unknown };

async function setup(meOver: Parameters<typeof makeMe>[0], handler: (body: unknown) => Reply) {
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  const fetchFn = jest.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const path = String(input).replace(BASE, '');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ path, method: String(init.method), body });
    const r = handler(body);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  const runtime = createMobileRuntime({ app: 'PRO', apiUrl: BASE, storage: createMemoryStorage(), fetch: fetchFn, getLocale: () => 'az' });
  await runtime.auth.getState().signIn(tokens, makeMe(meOver));
  const wrap = (node: ReactNode) => (
    <SafeAreaProvider initialMetrics={metrics}>
      <RuntimeProvider runtime={runtime}>
        <ToastProvider>{node}</ToastProvider>
      </RuntimeProvider>
    </SafeAreaProvider>
  );
  return { runtime, calls, wrap };
}

beforeAll(async () => {
  await initI18n({ appNamespace: 'pro', storage: createMemoryStorage(), language: 'az' });
});

describe('contact number helpers', () => {
  it('reads the field: empty = no number, a mobile = E.164, anything else is invalid', () => {
    expect(contactPhoneValue('')).toEqual({ ok: true, phone: null });
    expect(contactPhoneValue('551112233')).toEqual({ ok: true, phone: '+994551112233' });
    expect(contactPhoneValue('55111')).toEqual({ ok: false });
    expect(contactPhoneValue('121234567')).toEqual({ ok: false });
    expect(phoneDigitsOf('+994551112233')).toBe('551112233');
    expect(phoneDigitsOf(null)).toBe('');
  });
});

// Spec change 2026-12-07: login is by email; the phone is an optional contact number the user adds, changes or removes.
describe('AccountSummary contact number', () => {
  it('shows the login email and "chat only" when there is no number, then adds one', async () => {
    const updated = makeMe({ phone: '+994551112233', email: 'elvin@gmail.com' });
    const { calls, wrap, runtime } = await setup({ phone: null, email: 'elvin@gmail.com' }, () => ({ status: 200, body: updated }));
    await render(wrap(<AccountSummary />));
    expect(screen.getByTestId('account-email').props.children).toBe('elvin@gmail.com');
    expect(screen.getByTestId('account-phone').props.children).toBe('Əlavə edilməyib — yalnız çat');
    expect(screen.queryByTestId('phone-edit-remove')).toBeNull();

    await fireEvent.press(screen.getByTestId('account-phone-edit'));
    await fireEvent.changeText(screen.getByTestId('phone-edit-input'), '055 111 22 33');
    await fireEvent.press(screen.getByTestId('phone-edit-save'));
    await waitFor(() => expect(runtime.auth.getState().me?.phone).toBe('+994551112233'));
    expect(calls).toEqual([{ path: '/me', method: 'PATCH', body: { phone: '+994551112233' } }]);
    await waitFor(() => expect(screen.getByTestId('account-phone').props.children).toBe('+994 55 111 22 33'));
  });

  it('removes the number', async () => {
    const updated = makeMe({ phone: null, email: 'elvin@gmail.com' });
    const { calls, wrap, runtime } = await setup({ phone: '+994551112233', email: 'elvin@gmail.com' }, () => ({ status: 200, body: updated }));
    await render(wrap(<AccountSummary />));
    await fireEvent.press(screen.getByTestId('account-phone-edit'));
    expect(screen.getByTestId('phone-edit-input').props.value).toBe('55 111 22 33');
    await fireEvent.press(screen.getByTestId('phone-edit-remove'));
    await waitFor(() => expect(runtime.auth.getState().me?.phone).toBeNull());
    expect(calls).toEqual([{ path: '/me', method: 'PATCH', body: { phone: null } }]);
  });

  it('an incomplete number is not sent; a taken one is reported in the sheet', async () => {
    const { calls, wrap, runtime } = await setup({ phone: null, email: 'elvin@gmail.com' }, () => ({
      status: 409,
      body: { error: { code: 'PHONE_TAKEN', message: 'x' } },
    }));
    await render(wrap(<AccountSummary />));
    await fireEvent.press(screen.getByTestId('account-phone-edit'));
    await fireEvent.changeText(screen.getByTestId('phone-edit-input'), '55 111');
    await fireEvent.press(screen.getByTestId('phone-edit-save'));
    expect(screen.getByText('Düzgün mobil nömrə daxil edin')).toBeTruthy();
    expect(calls).toHaveLength(0);

    await fireEvent.changeText(screen.getByTestId('phone-edit-input'), '55 111 22 33');
    await fireEvent.press(screen.getByTestId('phone-edit-save'));
    await waitFor(() => expect(screen.getByText('Bu nömrə artıq başqa hesaba bağlıdır')).toBeTruthy());
    expect(runtime.auth.getState().me?.phone).toBeNull();
  });
});
