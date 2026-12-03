'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { AlertTriangle, ChevronDown, CreditCard, ExternalLink, Receipt, Wallet } from 'lucide-react';
import type { LedgerTxView, PayoutMethodType, PayoutMethodView } from '@tezfiks/shared';
import type { CursorPage } from '@/components/data-table';
import { DateTime } from '@/components/date-time';
import { FormError, FormField } from '@/components/form-field';
import { Money } from '@/components/money';
import { EmptyState } from '@/components/states';
import { toast } from '@/components/toaster';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/features/admin/components/ui';
import { dateTimeText, moneyText } from '@/lib/format';
import { useSocketEvent } from '@/lib/realtime/realtime-provider';
import { cn } from '@/lib/utils';
import { listTransactionsAction, setPayoutMethodAction, topupAction } from '../actions';
import { isCompanyWalletEvent } from '../dispatch';
import { TOPUP_PRESETS, pageVersion, payoutMethodBody, requestNo, topupBody, type PayoutMethodForm } from '../mappers';
import { newKey } from './ui';

// ---------------------------------------------------------------------------------------------- top-up ---

/**
 * Top-up on the black "Şirkət balansı" card (App UI.02 W5): preset chips 20 ₼ / 50 ₼ / 100 ₼ / Digər (UX-W10), the amount
 * field, then a test-mode checkout in a new tab. The tab is opened synchronously on click (popup blockers), then pointed
 * at the checkout URL; when the browser blocked it, a link is shown.
 */
export function TopupForm({ companyId }: { companyId: string }) {
  const t = useTranslations('panel.company.balance.topup');
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const [amount, setAmount] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<string | null>(null);
  const [key, setKey] = useState(() => newKey('topup'));

  // The wallet changes when the checkout completes: refresh the page data.
  useSocketEvent('wallet:updated', (p) => {
    if (isCompanyWalletEvent(p, companyId)) router.refresh();
  });

  const preset = TOPUP_PRESETS.find((p) => amount === String(p / 100)) ?? null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const built = topupBody(amount);
    if (!built.ok) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setError(null);
    setBusy(true);
    let tab: Window | null = null;
    try {
      tab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
      if (tab) tab.opener = null;
    } catch {
      tab = null;
    }
    try {
      const r = await topupAction(companyId, built.body.amount, key);
      if (r.ok) {
        setCheckout(r.data.checkoutUrl);
        setKey(newKey('topup'));
        if (tab) {
          tab.location.href = r.data.checkoutUrl;
          toast.success(t('opened'));
        } else {
          toast(t('popupBlocked'));
        }
      } else {
        tab?.close();
        setError(r.message);
      }
    } finally {
      setBusy(false);
    }
  }

  const chip = 'h-11 rounded-xl text-sm font-semibold transition-colors';
  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      {error ? (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-4 gap-2">
        {TOPUP_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={preset === p}
            onClick={() => {
              setAmount(String(p / 100));
              setInvalid(false);
            }}
            className={cn(chip, preset === p ? 'bg-white text-black' : 'bg-ink-soft text-white hover:bg-white/15')}
          >
            {moneyText(p, locale, { compact: true })}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={amount !== '' && preset === null}
          onClick={() => {
            if (preset !== null) setAmount('');
            amountRef.current?.focus();
          }}
          className={cn(chip, amount !== '' && preset === null ? 'bg-white text-black' : 'bg-ink-soft text-white hover:bg-white/15')}
        >
          {t('other')}
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-amount`} className="text-xs font-medium text-white/70">
          {t('amount')}
        </label>
        <input
          ref={amountRef}
          id={`${id}-amount`}
          inputMode="decimal"
          placeholder="0,00"
          value={amount}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-amount-error` : `${id}-amount-hint`}
          onChange={(e) => setAmount(e.target.value)}
          className={cn(
            'h-11 w-full rounded-xl border bg-ink-soft px-3 text-sm text-white placeholder:text-white/40 focus-visible:outline-none',
            invalid ? 'border-danger ring-2 ring-danger/30' : 'border-white/10 focus-visible:border-white/60',
          )}
        />
        {invalid ? (
          <p id={`${id}-amount-error`} role="alert" className="flex items-start gap-1.5 text-xs font-medium text-[#ff6b63]">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('amountError')}
          </p>
        ) : (
          <p id={`${id}-amount-hint`} className="text-xs text-white/55">
            {t('amountHint')}
          </p>
        )}
      </div>
      <Button type="submit" size="lg" loading={busy} className="w-full bg-white text-black hover:bg-white/85">
        <Wallet />
        {t('submit')}
      </Button>
      {checkout ? (
        <a
          href={checkout}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm font-semibold text-white underline underline-offset-4 hover:no-underline"
        >
          <ExternalLink className="size-4" aria-hidden />
          {t('openCheckout')}
        </a>
      ) : null}
    </form>
  );
}

// ------------------------------------------------------------------------------------------ transactions ---

/** "12.11" chip of a history row (Baku date). */
function dayChip(iso: string): string {
  return dateTimeText(iso, 'date').slice(0, 5);
}

function TransactionRow({ tx }: { tx: LedgerTxView }) {
  const t = useTranslations('panel.company.balance.transactions');
  const tc = useTranslations('common');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const kind = tc.has(`ledgerTxKind.${tx.kind}`) ? tc(`ledgerTxKind.${tx.kind}`) : tx.kind;
  const title =
    tx.requestNumber !== null
      ? t('orderTitle', { number: requestNo(tx.requestNumber), value: kind })
      : tx.projectNumber !== null
        ? t('projectTitle', { number: tx.projectNumber, value: kind })
        : kind;
  const detailsId = `tx-${tx.id}`;
  return (
    <li className="border-b border-border last:border-0" data-tx-id={tx.id}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={detailsId}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/60 md:px-5"
      >
        <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
          {dayChip(tx.createdAt)}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block font-semibold', open ? 'break-words' : 'truncate')}>{title}</span>
          <span className="block text-xs text-muted-foreground">
            {t('balanceAfter', { amount: moneyText(tx.balanceAfter, locale) })}
          </span>
        </span>
        {/* UX-W02: the amount is never cut; the title gives way instead. */}
        <Money minor={tx.amount} colored sign className="shrink-0 text-sm font-bold" />
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <dl id={detailsId} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 px-4 pb-3 pl-[4.25rem] text-sm md:px-5 md:pl-[4.75rem]">
          <dt className="text-muted-foreground">{t('columns.date')}</dt>
          <dd>
            <DateTime value={tx.createdAt} />
          </dd>
          <dt className="text-muted-foreground">{t('columns.kind')}</dt>
          <dd className="break-words">{kind}</dd>
          {tx.memo ? (
            <>
              <dt className="text-muted-foreground">{t('memo')}</dt>
              <dd className="break-words whitespace-pre-line">{tx.memo}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
    </li>
  );
}

/**
 * Əməliyyat tarixçəsi (App UI.02 W5, UX-W02/W11): newest first; each row is date chip · title · "Qalıq" · amount, and
 * opens to the full date, the translated operation and the note. Older pages load with "Daha çox göstər".
 */
export function TransactionsList({
  companyId,
  initialPage,
  month,
}: {
  companyId: string;
  initialPage: CursorPage<LedgerTxView>;
  /** "2026-11": the page shows that Baku month only (W5 month filter); older pages keep the filter. */
  month?: string;
}) {
  const t = useTranslations('panel.company.balance.transactions');
  const [items, setItems] = useState<LedgerTxView[]>(initialPage.items);
  const [cursor, setCursor] = useState<string | null>(initialPage.nextCursor);
  const [busy, setBusy] = useState(false);
  // A live refresh (wallet:updated) brings a new first page: start over from it.
  const version = pageVersion(initialPage, (tx) => tx.id);
  const [shown, setShown] = useState(version);
  if (shown !== version) {
    setShown(version);
    setItems(initialPage.items);
    setCursor(initialPage.nextCursor);
  }

  async function more() {
    if (!cursor) return;
    setBusy(true);
    try {
      const r = await listTransactionsAction(companyId, { limit: 20, cursor, ...(month ? { month } : {}) });
      if (r.ok) {
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...r.data.items.filter((x) => !seen.has(x.id))];
        });
        setCursor(r.data.nextCursor);
      } else {
        toast.error(r.message);
      }
    } finally {
      setBusy(false);
    }
  }

  if (items.length === 0) return <EmptyState icon={<Receipt />} title={month ? t('emptyMonth') : t('empty')} />;
  return (
    <div className="flex flex-col">
      <ul data-testid="transactions">
        {items.map((tx) => (
          <TransactionRow key={tx.id} tx={tx} />
        ))}
      </ul>
      {cursor ? (
        <div className="border-t border-border p-3 text-center">
          <Button variant="ghost" size="sm" onClick={more} loading={busy}>
            {t('more')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** "Bütün aylar ⌄" next to the history title (W5): picks `?month=` so the server loads that month. */
export function LedgerMonthFilter({ month, options }: { month?: string; options: ReadonlyArray<{ value: string; label: string }> }) {
  const t = useTranslations('panel.company.balance.transactions');
  const router = useRouter();
  const pathname = usePathname();
  const known = !month || options.some((o) => o.value === month);
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="sr-only">{t('monthLabel')}</span>
      <Select
        value={month ?? ''}
        onChange={(e) => router.replace(e.target.value ? `${pathname}?month=${e.target.value}` : pathname, { scroll: false })}
        className="h-9 w-auto min-w-40"
        data-testid="ledger-month"
      >
        <option value="">{t('allMonths')}</option>
        {!known && month ? <option value={month}>{month}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

// ------------------------------------------------------------------------------------------ payout card ---

export function PayoutMethodFormView({ companyId, current }: { companyId: string; current: PayoutMethodView | null }) {
  const t = useTranslations('panel.company.balance.payoutMethod');
  const router = useRouter();
  const id = useId();
  const [form, setForm] = useState<PayoutMethodForm>({ type: current?.type ?? 'CARD', number: '', holderName: current?.holderName ?? '' });
  const [field, setField] = useState<'number' | 'holderName' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const built = payoutMethodBody(form);
    if (!built.ok) {
      setField(built.field);
      return;
    }
    setField(null);
    setError(null);
    setBusy(true);
    try {
      const r = await setPayoutMethodAction(companyId, built.body);
      if (r.ok) {
        toast.success(t('saved'));
        setForm((f) => ({ ...f, number: '' }));
        router.refresh();
      } else {
        setError(r.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      {current ? (
        <p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm" data-testid="payout-current">
          <CreditCard className="size-4" aria-hidden />
          {t(`type.${current.type}`)} {current.maskedNumber} · {current.holderName}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      )}
      <FormError message={error} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <FormField label={t('typeLabel')} htmlFor={`${id}-type`}>
          <Select id={`${id}-type`} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as PayoutMethodType })}>
            <option value="CARD">{t('type.CARD')}</option>
            <option value="IBAN">{t('type.IBAN')}</option>
          </Select>
        </FormField>
        <FormField
          label={form.type === 'CARD' ? t('cardNumber') : t('iban')}
          htmlFor={`${id}-number`}
          error={field === 'number' ? t('numberError') : undefined}
          className="sm:col-span-2"
        >
          <Input
            id={`${id}-number`}
            inputMode={form.type === 'CARD' ? 'numeric' : 'text'}
            autoComplete="off"
            // UX-W10: format placeholders, never a realistic-looking number.
            placeholder={form.type === 'CARD' ? '0000 0000 0000 0000' : 'AZ00 XXXX 0000 0000 0000 0000 0000'}
            value={form.number}
            aria-invalid={field === 'number' || undefined}
            onChange={(e) => setForm({ ...form, number: e.target.value })}
          />
        </FormField>
      </div>
      <FormField label={t('holder')} htmlFor={`${id}-holder`} error={field === 'holderName' ? t('holderError') : undefined}>
        <Input
          id={`${id}-holder`}
          value={form.holderName}
          aria-invalid={field === 'holderName' || undefined}
          onChange={(e) => setForm({ ...form, holderName: e.target.value })}
        />
      </FormField>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      <div>
        <Button type="submit" loading={busy}>
          {t('save')}
        </Button>
      </div>
    </form>
  );
}
