import { Module } from '@nestjs/common';
import { ENV, type Env } from '../../config/env';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller';
import { OtpService } from './otp.service';
import { AdminAuthService } from './admin-auth.service';
import { OTP_CHANNEL, OTP_FETCH, createOtpChannel, type FetchFn } from './otp/otp-channel';
import { EMAIL_OTP_CHANNEL, SMTP_SEND, createEmailOtpChannel, smtpSender, type SendMailFn } from './otp/email-channel';

const smtpNotConfigured: SendMailFn = async () => {
  throw new Error('SMTP is not configured (EMAIL_OTP_CHANNEL is not smtp)');
};

/**
 * Lane A1: OTP login (email codes for the apps; WhatsApp/console/webhook phone codes kept for old clients), refresh, logout,
 * admin login, realtime ticket, WhatsApp webhook.
 */
@Module({
  imports: [UsersModule],
  controllers: [AuthController, WhatsAppWebhookController],
  providers: [
    OtpService,
    AdminAuthService,
    { provide: OTP_FETCH, useValue: ((input: string, init?: RequestInit) => fetch(input, init)) satisfies FetchFn },
    { provide: OTP_CHANNEL, inject: [ENV, OTP_FETCH], useFactory: (env: Env, fetchFn: FetchFn) => createOtpChannel(env, fetchFn) },
    {
      provide: SMTP_SEND,
      inject: [ENV],
      useFactory: (env: Env): SendMailFn => (env.EMAIL_OTP_CHANNEL === 'smtp' ? smtpSender(env) : smtpNotConfigured),
    },
    {
      provide: EMAIL_OTP_CHANNEL,
      inject: [ENV, SMTP_SEND],
      useFactory: (env: Env, send: SendMailFn) => createEmailOtpChannel(env, send),
    },
  ],
  exports: [OtpService, AdminAuthService],
})
export class AuthModule {}
