import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import { installFakeApi, me, route, secureStore, TOKENS } from './helpers';

const APP_DIR = path.join(__dirname, '..', 'src', 'app');

describe('customer login flow (router level)', () => {
  it('signed out → email → OTP → profile → account type → logout back to the login screen', async () => {
    // Spec change 2026-12-07: login by email; a new email account has no phone (optional, added in the profile).
    let current = me({ profileComplete: false, firstName: null, lastName: null, phone: null, email: 'aysel@gmail.com' });
    const calls = installFakeApi([
      route('POST', '/auth/email/request', () => ({
        status: 200,
        body: { challengeId: 'ch1', email: 'aysel@gmail.com', expiresAt: '2026-10-25T10:05:00.000Z', resendAfterSec: 60, channel: 'console', devCode: '123456' },
      })),
      route('POST', '/auth/otp/verify', () => ({ status: 200, body: { tokens: TOKENS, me: current, isNewUser: true } })),
      route('PATCH', '/me', (c) => {
        current = { ...current, ...(c.body as object), profileComplete: true };
        return { status: 200, body: current };
      }),
      route('POST', '/me/devices', () => ({ status: 200, body: { ok: true } })),
      route('POST', '/auth/logout', () => ({ status: 200, body: { ok: true } })),
    ]);

    const r = await renderRouter(APP_DIR, { initialUrl: '/' });
    // The first full router render is slow under parallel jest workers (BUG-001), so it gets a longer wait.
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy(), { timeout: 10_000 });
    expect(r.getPathname()).toBe('/login');
    // App UI.02 A1 layout; the field is "E-poçt" since the email login.
    expect(screen.getByText('E-poçt')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('email-input'), 'Aysel@Gmail.com');
    await fireEvent.press(screen.getByTestId('email-continue'));
    await waitFor(() => expect(calls.find((c) => c.path === '/auth/email/request')?.body).toEqual({ email: 'aysel@gmail.com', app: 'CUSTOMER', locale: 'az' }));
    await waitFor(() => expect(screen.getByTestId('otp-screen')).toBeTruthy());
    expect(r.getPathname()).toBe('/otp');
    expect(screen.getByText('Test rejimi: kodunuz 123456')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    await waitFor(() => expect(screen.getByTestId('profile-screen')).toBeTruthy());
    expect(r.getPathname()).toBe('/profile-setup');
    expect(secureStore().get('tf.refreshToken')).toBe('refresh-1');
    expect(calls.find((c) => c.path === '/auth/otp/verify')?.body).toMatchObject({ challengeId: 'ch1', code: '123456', app: 'CUSTOMER' });

    await fireEvent.changeText(screen.getByTestId('profile-first-name'), 'Aysel');
    await fireEvent.changeText(screen.getByTestId('profile-last-name'), 'Qasımova');
    await fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() => expect(screen.getByTestId('account-type-screen')).toBeTruthy());
    expect(r.getPathname()).toBe('/account-type');
    expect(screen.getByText('Hesab tipini seçin')).toBeTruthy();
    expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ firstName: 'Aysel', lastName: 'Qasımova' });

    await waitFor(() => expect(calls.some((c) => c.path === '/me/devices')).toBe(true));
    expect(calls.find((c) => c.path === '/me/devices')?.body).toMatchObject({ app: 'CUSTOMER', platform: 'android', pushToken: null });

    await fireEvent.press(screen.getByTestId('account-type-logout'));
    await waitFor(() => expect(screen.getByTestId('email-screen')).toBeTruthy());
    expect(secureStore().has('tf.refreshToken')).toBe(false);
    expect(calls.some((c) => c.path === '/auth/logout')).toBe(true);
  }, 30_000);
});
