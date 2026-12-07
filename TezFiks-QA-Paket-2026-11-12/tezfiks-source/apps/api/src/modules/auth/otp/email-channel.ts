import { Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { maskEmail, type AppKind, type Locale } from '@tezfiks/shared';
import type { Env } from '../../../config/env';

/** Injection token of the EmailOtpChannel used by OtpService (tests replace it with a mock). */
export const EMAIL_OTP_CHANNEL = Symbol('EMAIL_OTP_CHANNEL');
/** Injection token of the SMTP send function (tests replace it with a mock). */
export const SMTP_SEND = Symbol('SMTP_SEND');

export interface EmailOtpMessage {
  challengeId: string;
  /** Normalized (lower-cased) address. */
  email: string;
  code: string;
  locale: Locale;
  expiresAt: Date;
  app: AppKind;
  subject: string;
  text: string;
  html: string;
}

/** Delivers email login codes. Implementations throw when delivery fails. */
export interface EmailOtpChannel {
  readonly name: string;
  send(msg: EmailOtpMessage): Promise<void>;
}

export interface OutgoingMail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}
export type SendMailFn = (mail: OutgoingMail) => Promise<unknown>;

/** Development channel: logs the masked address and the code. */
export class ConsoleEmailOtpChannel implements EmailOtpChannel {
  readonly name = 'console';
  private readonly log = new Logger('OTP');

  async send(msg: EmailOtpMessage): Promise<void> {
    this.log.log(`email login code for ${maskEmail(msg.email)} (${msg.app}): ${msg.code}`);
  }
}

/** Any SMTP server (Gmail with an app password, Brevo, Resend, Amazon SES, the domain's own mail server). */
export class SmtpEmailOtpChannel implements EmailOtpChannel {
  readonly name = 'smtp';

  constructor(
    private readonly from: string,
    private readonly sendMail: SendMailFn,
  ) {}

  async send(msg: EmailOtpMessage): Promise<void> {
    await this.sendMail({ from: this.from, to: msg.email, subject: msg.subject, text: msg.text, html: msg.html });
  }
}

/** nodemailer transport from SMTP_*: STARTTLS is required unless SMTP_SECURE (implicit TLS), so codes never travel in clear. */
export function smtpSender(env: Pick<Env, 'SMTP_HOST' | 'SMTP_PORT' | 'SMTP_SECURE' | 'SMTP_USER' | 'SMTP_PASS'>): SendMailFn {
  const transport = createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    requireTLS: !env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return (mail) => transport.sendMail(mail);
}

/** Picks the channel configured by EMAIL_OTP_CHANNEL. */
export function createEmailOtpChannel(env: Env, sendMail: SendMailFn): EmailOtpChannel {
  if (env.EMAIL_OTP_CHANNEL === 'smtp') return new SmtpEmailOtpChannel(env.MAIL_FROM!, sendMail);
  if (env.NODE_ENV === 'production') {
    new Logger('OTP').warn('EMAIL_OTP_CHANNEL=console: email login codes are only written to this log, users get no email');
  }
  return new ConsoleEmailOtpChannel();
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Plain HTML (inline styles only, no images or links) so mail clients show the code without loading anything. */
export function otpEmailHtml(parts: { intro: string; code: string; note: string }): string {
  return [
    '<!doctype html><html><body style="margin:0;padding:24px;background:#F5F5F5;font-family:Inter,Arial,sans-serif;color:#111111">',
    '<div style="max-width:420px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E2E2;border-radius:12px;padding:24px">',
    '<p style="margin:0 0 16px;font-size:18px;font-weight:700">TezFiks</p>',
    `<p style="margin:0 0 12px;font-size:15px">${escapeHtml(parts.intro)}</p>`,
    `<p style="margin:0 0 16px;font-size:32px;font-weight:700;letter-spacing:6px">${escapeHtml(parts.code)}</p>`,
    `<p style="margin:0;font-size:13px;color:#6B6B6B">${escapeHtml(parts.note)}</p>`,
    '</div></body></html>',
  ].join('');
}
