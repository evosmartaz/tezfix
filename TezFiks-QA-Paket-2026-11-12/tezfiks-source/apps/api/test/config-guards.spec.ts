import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';

/** The apps/api/.env.example value: copied into many .env files, never acceptable in production. */
const EXAMPLE_SECRET = 'dev-only-secret-change-me-dev-only-secret-change-me';
const STRONG = randomBytes(32).toString('hex');

function src(over: Record<string, string>): NodeJS.ProcessEnv {
  return { DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/db', JWT_SECRET: STRONG, ...over };
}

/**
 * Hardening of config/env.ts: the API refuses to start with demo-only login bypasses outside the demo, with a placeholder or
 * low-entropy JWT secret in production, and with test payments in production outside the demo.
 */
describe('loadEnv startup guards', () => {
  it('refuses OTP_BYPASS_CODE / OTP_BYPASS_PHONES while DEMO_MODE is false', () => {
    expect(() => loadEnv(src({ DEMO_MODE: 'false', OTP_BYPASS_CODE: '424242' }))).toThrow(/OTP_BYPASS/);
    expect(() => loadEnv(src({ DEMO_MODE: 'false', OTP_BYPASS_PHONES: '+994501112233' }))).toThrow(/OTP_BYPASS/);
    // Unset DEMO_MODE means false.
    expect(() => loadEnv(src({ OTP_BYPASS_PHONES: '+994501112233', OTP_BYPASS_CODE: '424242' }))).toThrow(/OTP_BYPASS/);
    // Set but malformed still counts as set: a typo must not slip through silently.
    expect(() => loadEnv(src({ OTP_BYPASS_CODE: '4242' }))).toThrow(/OTP_BYPASS/);
  });

  it('accepts the bypass in the demo and empty values anywhere', () => {
    const demo = loadEnv(src({ DEMO_MODE: 'true', OTP_BYPASS_PHONES: '+994501112233', OTP_BYPASS_CODE: '424242' }));
    expect(demo.OTP_BYPASS_CODE).toBe('424242');
    expect(demo.OTP_BYPASS_PHONES).toEqual(['+994501112233']);
    expect(() => loadEnv(src({ DEMO_MODE: 'false', OTP_BYPASS_PHONES: '', OTP_BYPASS_CODE: '  ' }))).not.toThrow();
  });

  it('store review login: one AZ mobile + a non-trivial code, allowed outside the demo and in production', () => {
    const prod = loadEnv(src({ NODE_ENV: 'production', DEMO_MODE: 'false', OTP_REVIEW_PHONE: '050 555 77 66', OTP_REVIEW_CODE: '730514' }));
    expect(prod.OTP_REVIEW_PHONE).toBe('+994505557766');
    expect(prod.OTP_REVIEW_CODE).toBe('730514');
    // both or neither
    expect(() => loadEnv(src({ OTP_REVIEW_PHONE: '+994505557766' }))).toThrow(/OTP_REVIEW_PHONE and OTP_REVIEW_CODE/);
    expect(() => loadEnv(src({ OTP_REVIEW_CODE: '730514' }))).toThrow(/OTP_REVIEW_PHONE and OTP_REVIEW_CODE/);
    // not a mobile number
    expect(() => loadEnv(src({ OTP_REVIEW_PHONE: '12345', OTP_REVIEW_CODE: '730514' }))).toThrow(/Azerbaijani mobile/);
    // trivial or malformed codes
    for (const code of ['111111', '123456', '654321', '890123', '121212', '123123', '73051', '73051a']) {
      expect(() => loadEnv(src({ OTP_REVIEW_PHONE: '+994505557766', OTP_REVIEW_CODE: code })), code).toThrow(/OTP_REVIEW_CODE/);
    }
    expect(loadEnv(src({ OTP_REVIEW_PHONE: ' ', OTP_REVIEW_CODE: '' })).OTP_REVIEW_PHONE).toBeUndefined();
  });

  it('refuses NODE_ENV=production with the .env.example JWT secret or an obviously weak one', () => {
    for (const weak of [
      EXAMPLE_SECRET,
      'test-secret-test-secret-test-secret-test-secret',
      'a'.repeat(48),
      '0123456789abcdef0123456789abcdef',
      'change-me-change-me-change-me-change-me-12',
      'abababababababababababababababababababab',
    ]) {
      expect(() => loadEnv(src({ NODE_ENV: 'production', JWT_SECRET: weak })), weak).toThrow(/JWT_SECRET/);
    }
  });

  it('accepts a random production secret (hex or base64) and any secret outside production', () => {
    expect(loadEnv(src({ NODE_ENV: 'production', JWT_SECRET: STRONG })).NODE_ENV).toBe('production');
    expect(() => loadEnv(src({ NODE_ENV: 'production', JWT_SECRET: randomBytes(48).toString('base64') }))).not.toThrow();
    expect(() => loadEnv(src({ NODE_ENV: 'development', JWT_SECRET: EXAMPLE_SECRET }))).not.toThrow();
    expect(() => loadEnv(src({ NODE_ENV: 'test', JWT_SECRET: 'test-secret-test-secret-test-secret-test-secret' }))).not.toThrow();
  });

  it('SUPPORT_HOURS: "HH:MM-HH:MM" or empty; anything else stops the start', () => {
    expect(loadEnv(src({ SUPPORT_HOURS: '09:00-21:00' })).SUPPORT_HOURS).toBe('09:00-21:00');
    expect(loadEnv(src({ SUPPORT_HOURS: ' ' })).SUPPORT_HOURS).toBeUndefined();
    expect(loadEnv(src({})).SUPPORT_HOURS).toBeUndefined();
    for (const bad of ['9-21', '09:00', '09:00–21:00', '25:00-26:00']) {
      expect(() => loadEnv(src({ SUPPORT_HOURS: bad })), bad).toThrow(/SUPPORT_HOURS/);
    }
  });

  it('test payments: on in the demo, opt-in elsewhere, never in production without the demo', () => {
    expect(loadEnv(src({ DEMO_MODE: 'true' })).PAYMENTS_TEST_MODE).toBe(false);
    expect(loadEnv(src({ PAYMENTS_TEST_MODE: 'true' })).PAYMENTS_TEST_MODE).toBe(true);
    expect(() => loadEnv(src({ NODE_ENV: 'production', PAYMENTS_TEST_MODE: 'true' }))).toThrow(/PAYMENTS_TEST_MODE/);
    expect(() => loadEnv(src({ NODE_ENV: 'production', DEMO_MODE: 'true', PAYMENTS_TEST_MODE: 'true' }))).not.toThrow();
  });

  it('email login: bypass emails are demo-only; the review email is normalized and needs the code', () => {
    expect(() => loadEnv(src({ DEMO_MODE: 'false', OTP_BYPASS_EMAILS: 'demo@tezfiks.az' }))).toThrow(/OTP_BYPASS/);
    const demo = loadEnv(src({ DEMO_MODE: 'true', OTP_BYPASS_EMAILS: 'demo@tezfiks.az, b@tezfiks.az', OTP_BYPASS_CODE: '424242' }));
    expect(demo.OTP_BYPASS_EMAILS).toEqual(['demo@tezfiks.az', 'b@tezfiks.az']);

    const prod = loadEnv(src({ NODE_ENV: 'production', OTP_REVIEW_EMAIL: ' Play-Review@TezFiks.az ', OTP_REVIEW_CODE: '730514' }));
    expect(prod.OTP_REVIEW_EMAIL).toBe('play-review@tezfiks.az');
    expect(() => loadEnv(src({ OTP_REVIEW_EMAIL: 'play-review@tezfiks.az' }))).toThrow(/OTP_REVIEW_EMAIL and OTP_REVIEW_CODE/);
    expect(() => loadEnv(src({ OTP_REVIEW_EMAIL: 'not-an-email', OTP_REVIEW_CODE: '730514' }))).toThrow(/OTP_REVIEW_EMAIL must be an email/);
    expect(() => loadEnv(src({ OTP_REVIEW_EMAIL: 'play-review@tezfiks.az', OTP_REVIEW_CODE: '123456' }))).toThrow(/OTP_REVIEW_CODE/);
    // Email and phone review accounts can share the one code.
    const both = loadEnv(src({ OTP_REVIEW_EMAIL: 'r@tezfiks.az', OTP_REVIEW_PHONE: '050 555 77 66', OTP_REVIEW_CODE: '730514' }));
    expect([both.OTP_REVIEW_EMAIL, both.OTP_REVIEW_PHONE]).toEqual(['r@tezfiks.az', '+994505557766']);
  });

  it('email login: EMAIL_OTP_CHANNEL=smtp needs a host and a sender, and user/password together', () => {
    expect(loadEnv(src({})).EMAIL_OTP_CHANNEL).toBe('console');
    const ok = loadEnv(
      src({ EMAIL_OTP_CHANNEL: 'smtp', SMTP_HOST: 'smtp.gmail.com', SMTP_USER: 'u@gmail.com', SMTP_PASS: 'app-pass', MAIL_FROM: 'TezFiks <u@gmail.com>' }),
    );
    expect(ok).toMatchObject({ SMTP_PORT: 587, SMTP_SECURE: false, MAIL_FROM: 'TezFiks <u@gmail.com>' });
    expect(loadEnv(src({ EMAIL_OTP_CHANNEL: 'smtp', SMTP_HOST: 'h', MAIL_FROM: 'a@b.az', SMTP_PORT: '465', SMTP_SECURE: 'true' }))).toMatchObject({
      SMTP_PORT: 465,
      SMTP_SECURE: true,
    });
    expect(() => loadEnv(src({ EMAIL_OTP_CHANNEL: 'smtp', MAIL_FROM: 'a@b.az' }))).toThrow(/SMTP_HOST and MAIL_FROM/);
    expect(() => loadEnv(src({ EMAIL_OTP_CHANNEL: 'smtp', SMTP_HOST: 'h' }))).toThrow(/SMTP_HOST and MAIL_FROM/);
    expect(() => loadEnv(src({ EMAIL_OTP_CHANNEL: 'smtp', SMTP_HOST: 'h', MAIL_FROM: 'a@b.az', SMTP_USER: 'u' }))).toThrow(/SMTP_USER and SMTP_PASS/);
    expect(() => loadEnv(src({ EMAIL_OTP_CHANNEL: 'sendgrid' }))).toThrow(/EMAIL_OTP_CHANNEL/);
  });
});
