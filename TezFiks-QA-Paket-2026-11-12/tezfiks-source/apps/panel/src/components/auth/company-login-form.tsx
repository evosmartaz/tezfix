'use client';

import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { formatPhone, formatPhoneAsYouType, normalizeAzMobile } from '@tezfiks/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormError, FormField } from '@/components/form-field';
import { cn } from '@/lib/utils';
import { companyOtpRequestAction, companyOtpVerifyAction, type OtpChallenge } from '@/lib/actions/auth';

function useCountdown(seconds: number, key: string | null): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    setLeft(seconds);
    if (!key || seconds <= 0) return;
    const started = Date.now();
    const id = setInterval(() => {
      const remaining = Math.max(0, seconds - Math.floor((Date.now() - started) / 1000));
      setLeft(remaining);
      if (remaining === 0) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [seconds, key]);
  return left;
}

/** Company panel login: phone (+994) -> 6-digit code (app PANEL) -> the managed company. */
export function CompanyLoginForm({ next, notice }: { next?: string; notice?: string }) {
  const t = useTranslations('panel.auth');
  const tc = useTranslations('common');
  const [pending, startTransition] = useTransition();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  // `notice` (e.g. "session expired") stays on top; phone problems sit under the phone field (UX-W16).
  const [error, setError] = useState<string | undefined>(notice);
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const resendLeft = useCountdown(challenge?.resendAfterSec ?? 0, challenge?.challengeId ?? null);

  function requestCode() {
    setError(undefined);
    setPhoneError(undefined);
    if (!normalizeAzMobile(phone)) {
      setPhoneError(tc('errors.PHONE_INVALID'));
      return;
    }
    startTransition(async () => {
      const result = await companyOtpRequestAction({ phone });
      if (!result.ok) {
        // On the code step a failed resend is shown with the code field; on the phone step under the phone.
        if (challenge) setError(result.message);
        else setPhoneError(result.message);
        return;
      }
      setCode('');
      setChallenge(result.data);
    });
  }

  function verify(value: string) {
    if (!challenge) return;
    if (!/^\d{6}$/.test(value)) {
      setError(t('codeFormat'));
      return;
    }
    setError(undefined);
    startTransition(async () => {
      const result = await companyOtpVerifyAction({ challengeId: challenge.challengeId, code: value, next });
      if (result && !result.ok) setError(result.message);
    });
  }

  if (!challenge) {
    return (
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          requestCode();
        }}
      >
        <FormError message={error} />
        <FormField label={tc('fields.phone')} htmlFor="phone" error={phoneError}>
          <div
            className={cn(
              'flex h-12 items-center gap-2 rounded-xl border bg-surface px-3.5 transition-colors',
              phoneError
                ? 'border-danger ring-2 ring-danger/15'
                : 'border-input focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10',
            )}
          >
            <span className="text-[15px] font-bold text-foreground" aria-hidden>
              +994
            </span>
            <span className="h-5 w-px bg-border" aria-hidden />
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder={t('phonePlaceholder')}
              value={phone}
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={phoneError ? 'phone-error' : undefined}
              onChange={(e) => {
                setPhone(formatPhoneAsYouType(e.target.value));
                if (phoneError) setPhoneError(undefined);
              }}
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
        </FormField>
        <Button type="submit" size="lg" loading={pending} className="w-full">
          {t('sendCode')}
        </Button>
      </form>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        verify(code);
      }}
    >
      <p className="text-sm text-muted-foreground">
        {t('codeSentTo', { phone: formatPhone(challenge.phone, 'international') })}
      </p>
      {challenge.devCode ? (
        <div className="rounded-xl border border-border bg-muted px-3 py-2 text-sm font-semibold text-foreground">
          {t('devCodeHint', { code: challenge.devCode })}
        </div>
      ) : null}
      <FormError message={error} />
      <FormField label={t('code')} htmlFor="otp">
        <Input
          id="otp"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          className="text-center text-xl font-semibold tracking-[0.5em]"
          value={code}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6) verify(digits);
          }}
          autoFocus
        />
      </FormField>
      <Button type="submit" size="lg" loading={pending} className="w-full">
        {t('verify')}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground"
          onClick={() => {
            setChallenge(null);
            setError(undefined);
            setPhoneError(undefined);
          }}
        >
          {t('changePhone')}
        </button>
        {resendLeft > 0 ? (
          <span className="text-muted-foreground tabular-nums">{t('resendIn', { seconds: resendLeft })}</span>
        ) : (
          <button
            type="button"
            className="font-semibold text-foreground underline underline-offset-4 hover:no-underline"
            onClick={requestCode}
            disabled={pending}
          >
            {t('resend')}
          </button>
        )}
      </div>
    </form>
  );
}
