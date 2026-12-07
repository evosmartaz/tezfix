import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@tezfiks/shared';
import { createTestApp, type TestApp } from '../helpers/app';
import { createUser, tokenFor } from '../helpers/factories';
import { ENV, loadEnv, type Env } from '../../src/config/env';
import {
  ConsoleEmailOtpChannel,
  EMAIL_OTP_CHANNEL,
  SmtpEmailOtpChannel,
  createEmailOtpChannel,
  otpEmailHtml,
  type EmailOtpChannel,
  type EmailOtpMessage,
  type OutgoingMail,
} from '../../src/modules/auth/otp/email-channel';

type App = 'CUSTOMER' | 'PRO' | 'PANEL';

const sent: EmailOtpMessage[] = [];
const channel: EmailOtpChannel & { send: ReturnType<typeof vi.fn> } = {
  name: 'smtp',
  send: vi.fn(async (msg: EmailOtpMessage) => {
    sent.push(msg);
  }),
};

describe('A1 email login (the apps log in with a code sent by email)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp((b) => b.overrideProvider(EMAIL_OTP_CHANNEL).useValue(channel));
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    sent.length = 0;
    channel.send.mockReset();
    channel.send.mockImplementation(async (msg: EmailOtpMessage) => {
      sent.push(msg);
    });
  });

  const request = (email: string, app: App = 'CUSTOMER', headers?: Record<string, string>) =>
    t.client().call(api.auth.emailOtpRequest, { body: { email, app }, headers });
  const verify = (challengeId: string, code: string, app: App = 'CUSTOMER') =>
    t.client().call(api.auth.otpVerify, { body: { challengeId, code, deviceId: 'device-email-0001', app } });

  it('mails a 6-digit code to the normalized address and creates a user without a phone on verify', async () => {
    const res = await t.client('', 'ru').call(api.auth.emailOtpRequest, { body: { email: '  Nizami.Aliyev@Gmail.COM ', app: 'CUSTOMER' } });
    expect(res.email).toBe('nizami.aliyev@gmail.com');
    expect(res.channel).toBe('smtp');
    expect(res.resendAfterSec).toBe(60);
    expect(res.devCode).toMatch(/^\d{6}$/);
    expect(new Date(res.expiresAt).getTime() - t.clock.nowMs()).toBeGreaterThan(290_000);
    expect(new Date(res.expiresAt).getTime() - t.clock.nowMs()).toBeLessThanOrEqual(300_000);

    expect(channel.send).toHaveBeenCalledTimes(1);
    expect(sent[0]).toMatchObject({ email: 'nizami.aliyev@gmail.com', code: res.devCode, locale: 'ru', app: 'CUSTOMER', challengeId: res.challengeId });
    expect(sent[0]!.subject).toContain(res.devCode!);
    expect(sent[0]!.text).toContain(res.devCode!);
    expect(sent[0]!.text).toContain('5 мин');
    expect(sent[0]!.html).toContain(res.devCode!);

    const row = await t.prisma.otpChallenge.findUniqueOrThrow({ where: { id: res.challengeId } });
    expect(row).toMatchObject({ email: 'nizami.aliyev@gmail.com', phone: null, app: 'CUSTOMER', locale: 'ru', channel: 'smtp', attempts: 0 });
    expect(row.codeHash).not.toContain(res.devCode!);

    const out = await verify(res.challengeId, res.devCode!);
    expect(out.isNewUser).toBe(true);
    expect(out.me).toMatchObject({ email: 'nizami.aliyev@gmail.com', phone: null, firstName: null, locale: 'ru', status: 'ACTIVE', profileComplete: false });
    const me = await t.client(out.tokens.accessToken).call(api.me.get);
    expect(me).toMatchObject({ id: out.me.id, email: 'nizami.aliyev@gmail.com', phone: null });
  });

  it('logs a returning user in by email, whatever the letter case', async () => {
    const u = await t.prisma.user.create({ data: { email: 'usta@mail.ru', firstName: 'Rauf', lastName: 'Məmmədov' } });
    const res = await request('USTA@mail.ru', 'PRO');
    const out = await verify(res.challengeId, res.devCode!, 'PRO');
    expect(out.isNewUser).toBe(false);
    expect(out.me).toMatchObject({ id: u.id, email: 'usta@mail.ru', firstName: 'Rauf', profileComplete: true });
  });

  it('keeps an old phone-only account separate: the email login opens a new account', async () => {
    const old = await createUser(t, { phone: '+994505550001' });
    const res = await request('new@gmail.com');
    const out = await verify(res.challengeId, res.devCode!);
    expect(out.isNewUser).toBe(true);
    expect(out.me.id).not.toBe(old.userId);
  });

  it('rejects things that are not an email with EMAIL_INVALID and sends nothing', async () => {
    for (const bad of ['nizami', 'nizami@gmail', '@gmail.com', 'ni zami@gmail.com']) {
      await expect(request(bad)).rejects.toMatchObject({ code: 'EMAIL_INVALID', status: 400 });
    }
    expect(channel.send).not.toHaveBeenCalled();
  });

  it('applies the 60 s cooldown per address, the hourly limit per address, and the attempt limit', async () => {
    const first = await request('limit@gmail.com');
    await expect(request('Limit@Gmail.com')).rejects.toMatchObject({ code: 'OTP_COOLDOWN', status: 429 });
    await request('other@gmail.com');

    const wrong = first.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await expect(verify(first.challengeId, wrong)).rejects.toMatchObject({ code: expect.any(String) });
    await expect(verify(first.challengeId, first.devCode!)).rejects.toMatchObject({ code: 'OTP_TOO_MANY_ATTEMPTS' });

    for (let i = 0; i < 4; i++) {
      t.clock.advance(61_000);
      await request('limit@gmail.com');
    }
    t.clock.advance(61_000);
    await expect(request('limit@gmail.com')).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429, details: { scope: 'email' } });
  });

  it('a failed email delivery answers INTERNAL, leaves no challenge and does not count against the limits', async () => {
    channel.send.mockRejectedValueOnce(new Error('535 authentication failed'));
    await expect(request('fail@gmail.com')).rejects.toMatchObject({ code: 'INTERNAL', status: 500 });
    expect(await t.prisma.otpChallenge.count({ where: { email: 'fail@gmail.com' } })).toBe(0);
    const again = await request('fail@gmail.com');
    expect(again.challengeId).toBeTruthy();
  });

  it('a code mailed for one app does not log into another', async () => {
    const res = await request('cross@gmail.com', 'PRO');
    await expect(verify(res.challengeId, res.devCode!, 'CUSTOMER')).rejects.toMatchObject({ code: 'OTP_INVALID' });
  });

  it('account deletion frees the email for a new account', async () => {
    const res = await request('gone@gmail.com');
    const out = await verify(res.challengeId, res.devCode!);
    await t.client(out.tokens.accessToken).call(api.me.deleteAccount);
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: out.me.id } });
    expect(row).toMatchObject({ email: null, status: 'DELETED' });

    t.clock.advance(61_000);
    const again = await request('gone@gmail.com');
    const second = await verify(again.challengeId, again.devCode!);
    expect(second.isNewUser).toBe(true);
    expect(second.me.id).not.toBe(out.me.id);
  });

  describe('optional contact phone (PATCH /me)', () => {
    it('sets, normalizes and removes the phone', async () => {
      const u = await t.prisma.user.create({ data: { email: 'phone@gmail.com' } });
      const token = await tokenFor(t, u.id);
      const c = t.client(token);
      expect(await c.call(api.me.update, { body: { phone: '050 555 12 34' } })).toMatchObject({ phone: '+994505551234', email: 'phone@gmail.com' });
      expect(await c.call(api.me.update, { body: { firstName: 'Ayan' } })).toMatchObject({ phone: '+994505551234', firstName: 'Ayan' });
      expect(await c.call(api.me.update, { body: { phone: null } })).toMatchObject({ phone: null });
      expect(await c.call(api.me.update, { body: { phone: '0505551234' } })).toMatchObject({ phone: '+994505551234' });
      expect(await c.call(api.me.update, { body: { phone: ' ' } })).toMatchObject({ phone: null });
    });

    it('refuses a non-mobile number (PHONE_INVALID) and a number of another account (PHONE_TAKEN)', async () => {
      await createUser(t, { phone: '+994505550077' });
      const u = await t.prisma.user.create({ data: { email: 'taken@gmail.com' } });
      const c = t.client(await tokenFor(t, u.id));
      await expect(c.call(api.me.update, { body: { phone: '12345' } })).rejects.toMatchObject({ code: 'PHONE_INVALID', status: 400 });
      await expect(c.call(api.me.update, { body: { phone: '050 555 00 77' } })).rejects.toMatchObject({ code: 'PHONE_TAKEN', status: 409 });
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: u.id } })).phone).toBeNull();
    });
  });
});

function reviewEnv(): Env {
  return {
    ...loadEnv(),
    OTP_DEV_ECHO: false,
    OTP_BYPASS_EMAILS: ['demo.nizami@tezfiks.az'],
    OTP_BYPASS_CODE: '424242',
    OTP_REVIEW_EMAIL: 'play-review@tezfiks.az',
    OTP_REVIEW_CODE: '730514',
  };
}

describe('A1 email login: store review address and demo bypass emails', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp((b) => b.overrideProvider(ENV).useValue(reviewEnv()).overrideProvider(EMAIL_OTP_CHANNEL).useValue(channel));
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    channel.send.mockReset();
  });

  const request = (email: string) => t.client().call(api.auth.emailOtpRequest, { body: { email, app: 'PRO' } });
  const verify = (challengeId: string, code: string) =>
    t.client().call(api.auth.otpVerify, { body: { challengeId, code, deviceId: 'device-email-0002', app: 'PRO' } });

  it('the review address takes the fixed code, gets no email, and keeps the normal cooldown', async () => {
    const res = await request('Play-Review@tezfiks.az');
    expect(res.devCode).toBeUndefined();
    expect(res.channel).toBe('smtp');
    expect(channel.send).not.toHaveBeenCalled();
    expect((await t.prisma.otpChallenge.findUniqueOrThrow({ where: { id: res.challengeId } })).channel).toBe('review');
    await expect(request('play-review@tezfiks.az')).rejects.toMatchObject({ code: 'OTP_COOLDOWN' });
    const out = await verify(res.challengeId, '730514');
    expect(out.me.email).toBe('play-review@tezfiks.az');
  });

  it('a bypass email takes the demo code without a cooldown; other emails still get a real code', async () => {
    const a = await request('demo.nizami@tezfiks.az');
    const b = await request('demo.nizami@tezfiks.az');
    expect(channel.send).not.toHaveBeenCalled();
    expect((await verify(b.challengeId, '424242')).me.email).toBe('demo.nizami@tezfiks.az');
    expect(a.challengeId).not.toBe(b.challengeId);

    await request('someone@gmail.com');
    expect(channel.send).toHaveBeenCalledTimes(1);
  });
});

describe('A1 email channels (unit)', () => {
  const msg: EmailOtpMessage = {
    challengeId: '0199f0f0-0000-7000-8000-000000000009',
    email: 'nizami@gmail.com',
    code: '482913',
    locale: 'az',
    expiresAt: new Date('2026-12-07T10:05:00Z'),
    app: 'CUSTOMER',
    subject: 'TezFiks giriş kodu: 482913',
    text: 'TezFiks-ə giriş kodunuz: 482913',
    html: '<p>482913</p>',
  };

  it('SMTP channel sends one mail from MAIL_FROM to the user', async () => {
    const mails: OutgoingMail[] = [];
    const ch = new SmtpEmailOtpChannel('TezFiks <no-reply@evosmart.az>', async (m) => {
      mails.push(m);
    });
    await ch.send(msg);
    expect(mails).toEqual([
      { from: 'TezFiks <no-reply@evosmart.az>', to: 'nizami@gmail.com', subject: msg.subject, text: msg.text, html: msg.html },
    ]);
  });

  it('SMTP errors reach the caller (so OtpService answers OTP_DELIVERY_FAILED)', async () => {
    const ch = new SmtpEmailOtpChannel('no-reply@evosmart.az', async () => {
      throw new Error('ECONNREFUSED');
    });
    await expect(ch.send(msg)).rejects.toThrow('ECONNREFUSED');
  });

  it('selects the channel from EMAIL_OTP_CHANNEL', () => {
    const env = loadEnv();
    const send = vi.fn();
    expect(createEmailOtpChannel({ ...env, EMAIL_OTP_CHANNEL: 'console' }, send)).toBeInstanceOf(ConsoleEmailOtpChannel);
    expect(createEmailOtpChannel({ ...env, EMAIL_OTP_CHANNEL: 'smtp', MAIL_FROM: 'no-reply@evosmart.az' }, send)).toBeInstanceOf(
      SmtpEmailOtpChannel,
    );
  });

  it('the HTML escapes its texts', () => {
    const html = otpEmailHtml({ intro: '<b>x</b> & "y"', code: '123456', note: "it's" });
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;');
    expect(html).toContain('it&#39;s');
    expect(html).not.toContain('<b>x</b>');
  });
});
