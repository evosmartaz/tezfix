'use client';

import { useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { normalizeEmail } from '@tezfiks/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormError, FormField } from '@/components/form-field';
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

/** Company panel login: email -> 6-digit code sent by email (app PANEL) -> the managed company. */
export function CompanyLoginForm({ next, notice }: { next?: string; notice?: string }) {
  const t = useTranslations('panel.auth');
  const tc = useTranslations('common');
  const [pending, startTransition] = useTransition();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<OtpChallenge | null>(null);
  // `notice` (e.g. "session expired") stays on top; email problems sit under the email field (UX-W16).
  const [error, setError] = useState<string | undefined>(notice);
  const [emailError, setEmailError] = useState<string | undefined>();
  const resendLeft = useCountdown(challenge?.resendAfterSec ?? 0, challenge?.challengeId ?? null);

  function requestCode() {
    setError(undefined);
    setEmailError(undefined);
    const address = challenge?.email ?? normalizeEmail(email);
    if (!address) {
      setEmailError(tc('errors.EMAIL_INVALID'));
      return;
    }
    startTransition(async () => {
      const result = await companyOtpRequestAction({ email: address });
      if (!result.ok) {
        // On the code step a failed resend is shown with the code field; on the email step under the email.
        if (challenge) setError(result.message);
        else setEmailError(result.message);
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
        <FormField label={tc('fields.email')} htmlFor="email" error={emailError}>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            placeholder={t('emailPlaceholder')}
            value={email}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? 'email-error' : undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError) setEmailError(undefined);
            }}
          />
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
        {t('codeSentToEmail', { email: challenge.email })}
        <br />
        {t('checkSpam')}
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
            setEmailError(undefined);
          }}
        >
          {t('changeEmail')}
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
