import { formatMoney, type Locale, type PaymentPurpose, type PaymentStatus } from '@tezfiks/shared';

type T = (key: string, vars?: Record<string, string | number>) => string;

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

// App UI.02 monochrome palette (design/v3/01): black primary, grey surfaces, red only for errors.
const CSS = `
:root{--brand:#111111;--ink:#111111;--muted:#6B6B6B;--line:#E2E2E2;--bg:#F5F5F5;--soft:#F1F1F1;--danger:#E10600}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:16px;line-height:1.45;-webkit-text-size-adjust:100%}
.wrap{max-width:440px;margin:0 auto;padding:16px}
.banner{background:var(--ink);color:#fff;font-weight:700;letter-spacing:.06em;text-align:center;border-radius:10px;padding:8px 12px;font-size:13px}
.hint{color:var(--muted);font-size:13px;margin:8px 2px 16px}
.card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:20px}
.head{display:flex;align-items:center;gap:12px;margin:0 0 16px}
.logo{width:40px;height:40px;border-radius:12px;background:var(--brand);display:flex;align-items:center;justify-content:center;flex:none}
.brand{font-weight:700;font-size:17px;line-height:22px;color:var(--ink);margin:0}
.summary{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--bg);border-radius:12px;padding:12px 14px;margin:0 0 4px}
.ref{font-weight:600;font-size:14px}
.purpose{color:var(--muted);font-size:13px;margin:0}
.amount{font-size:17px;font-weight:700;white-space:nowrap}
label{display:block;font-size:13px;font-weight:600;color:var(--ink);margin:14px 0 6px}
input{width:100%;font:inherit;font-size:17px;padding:13px 14px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);outline:none;min-height:52px}
input::placeholder{color:#A3A3A3}
input:focus{border-color:var(--ink);box-shadow:0 0 0 3px rgba(17,17,17,.10)}
.row{display:flex;gap:12px}
.row>div{flex:1}
.btn{display:block;width:100%;border:0;border-radius:12px;padding:15px 16px;min-height:52px;font:inherit;font-size:15px;font-weight:600;cursor:pointer;margin-top:20px;text-align:center;text-decoration:none}
.btn-pay{background:var(--brand);color:#fff}
.btn-cancel{background:#fff;color:var(--ink);border:1px solid var(--line);margin-top:10px}
.note{display:flex;gap:8px;align-items:flex-start;color:var(--muted);font-size:12px;line-height:16px;margin:16px 0 0}
.note svg{flex:none;margin-top:1px}
.status{font-size:22px;font-weight:700;margin:8px 0}
.ok{color:var(--ink)}
.bad{color:var(--danger)}
.icon{width:56px;height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:800;color:#fff;margin:0 auto 8px}
.icon.ok{background:var(--ink)}
.icon.bad{background:var(--danger)}
.center{text-align:center}
`;

const CARD_ICON =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>';
const SHIELD_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6B6B6B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';

// Board C1b: the number is written in groups of four and the date as MM/YY while typing (the server strips spaces).
const FORMAT_SCRIPT = `<script>
(function(){
  var card=document.getElementById('card'),exp=document.getElementById('exp');
  if(card)card.addEventListener('input',function(){var d=card.value.replace(/\\D/g,'').slice(0,19);card.value=d.replace(/(\\d{4})(?=\\d)/g,'$1 ');});
  if(exp)exp.addEventListener('input',function(){var d=exp.value.replace(/\\D/g,'').slice(0,4);exp.value=d.length>2?d.slice(0,2)+'/'+d.slice(2):d;});
})();
</script>`;

function layout(locale: Locale, title: string, body: string): string {
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#111111">
<title>${escapeHtml(title)}</title>
<style>${CSS}</style>
</head>
<body>
<main class="wrap">
${body}
</main>
</body>
</html>`;
}

export interface CheckoutFormData {
  intentId: string;
  token: string;
  amount: number;
  purpose: PaymentPurpose;
  /** The order or invoice the payment is for ("Sifariş #2847"); null for a balance top-up. */
  orderRef?: { kind: 'order' | 'invoice'; number: string } | null;
}

/** The hosted TEST checkout form (fake provider), laid out as board C1b. */
export function renderCheckoutForm(locale: Locale, t: T, d: CheckoutFormData): string {
  const amount = formatMoney(d.amount, locale);
  const purpose = t(`server.payments.checkout.purpose.${d.purpose}`);
  const ref = d.orderRef
    ? t(d.orderRef.kind === 'order' ? 'server.payments.checkout.orderNumber' : 'server.payments.checkout.invoiceNumber', { number: d.orderRef.number })
    : null;
  const body = `
<div class="banner">${escapeHtml(t('server.payments.checkout.testMode'))}</div>
<p class="hint">${escapeHtml(t('server.payments.checkout.testModeHint'))}</p>
<section class="card">
  <div class="head"><span class="logo">${CARD_ICON}</span><p class="brand">${escapeHtml(t('server.payments.checkout.secureTitle'))}</p></div>
  <div class="summary" data-testid="summary">
    <div>
      ${ref ? `<div class="ref" data-testid="order-ref">${escapeHtml(ref)}</div><p class="purpose">${escapeHtml(purpose)}</p>` : `<div class="ref">${escapeHtml(purpose)}</div>`}
    </div>
    <div class="amount" data-testid="amount">${escapeHtml(amount)}</div>
  </div>
  <form method="post" action="./${escapeHtml(d.intentId)}" autocomplete="on">
    <input type="hidden" name="t" value="${escapeHtml(d.token)}">
    <label for="card">${escapeHtml(t('server.payments.checkout.cardNumber'))}</label>
    <input id="card" name="card" inputmode="numeric" autocomplete="cc-number" placeholder="0000 0000 0000 0000" maxlength="23">
    <div class="row">
      <div>
        <label for="exp">${escapeHtml(t('server.payments.checkout.expiryLabel'))}</label>
        <input id="exp" name="exp" inputmode="numeric" autocomplete="cc-exp" placeholder="${escapeHtml(t('server.payments.checkout.expiry'))}" maxlength="5">
      </div>
      <div>
        <label for="cvc">${escapeHtml(t('server.payments.checkout.cvc'))}</label>
        <input id="cvc" name="cvc" inputmode="numeric" autocomplete="cc-csc" placeholder="&#8226;&#8226;&#8226;" maxlength="4">
      </div>
    </div>
    <label for="name">${escapeHtml(t('server.payments.checkout.holderName'))}</label>
    <input id="name" name="name" autocomplete="cc-name" autocapitalize="characters" placeholder="${escapeHtml(t('server.payments.checkout.holderPlaceholder'))}" maxlength="100">
    <button class="btn btn-pay" type="submit" name="action" value="pay">${escapeHtml(t('server.payments.checkout.pay', { amount }))}</button>
    <button class="btn btn-cancel" type="submit" name="action" value="cancel" formnovalidate>${escapeHtml(t('server.payments.checkout.cancel'))}</button>
  </form>
  <p class="note">${SHIELD_ICON}<span>${escapeHtml(t('server.payments.checkout.secureNote'))}</span></p>
</section>
${FORMAT_SCRIPT}`;
  return layout(locale, t('server.payments.checkout.pageTitle'), body);
}

export interface CheckoutResultData {
  status: PaymentStatus;
  amount: number;
  failureReason: string | null;
  /** Allowed return URL (with the result appended), shown as a link. */
  returnUrl: string | null;
}

/** Result page after the payment settled (or when an already settled intent is opened again). */
export function renderCheckoutResult(locale: Locale, t: T, d: CheckoutResultData): string {
  const amount = formatMoney(d.amount, locale);
  const ok = d.status === 'SUCCEEDED';
  const text =
    d.status === 'SUCCEEDED'
      ? t('server.payments.result.succeededBody', { amount })
      : d.status === 'CANCELLED'
        ? t('server.payments.result.cancelledBody')
        : d.status === 'FAILED'
          ? t('server.payments.result.failedBody')
          : t('server.payments.result.pendingBody');
  const reasonKey = d.failureReason ? `server.payments.reason.${d.failureReason}` : null;
  const reason = reasonKey ? t(reasonKey) : null;
  const body = `
<div class="banner">${escapeHtml(t('server.payments.checkout.testMode'))}</div>
<section class="card center" style="margin-top:16px">
  <div class="icon ${ok ? 'ok' : 'bad'}">${ok ? '&#10003;' : '!'}</div>
  <div class="status ${ok ? 'ok' : 'bad'}" data-status="${escapeHtml(d.status)}">${escapeHtml(t(`server.payments.result.${d.status}`))}</div>
  <p>${escapeHtml(text)}</p>
  ${reason && reason !== reasonKey && d.status === 'FAILED' ? `<p class="purpose">${escapeHtml(reason)}</p>` : ''}
  ${d.returnUrl ? `<a class="btn btn-pay" href="${escapeHtml(d.returnUrl)}">TezFiks</a>` : ''}
  <p class="purpose" style="margin-top:12px">${escapeHtml(t('server.payments.result.close'))}</p>
</section>`;
  return layout(locale, t('server.payments.checkout.pageTitle'), body);
}

/** 403 page for a missing or tampered checkout token. */
export function renderInvalidLink(locale: Locale, t: T): string {
  const body = `
<section class="card center" style="margin-top:16px">
  <div class="icon bad">!</div>
  <div class="status bad">${escapeHtml(t('server.payments.invalidLink.title'))}</div>
  <p>${escapeHtml(t('server.payments.invalidLink.body'))}</p>
</section>`;
  return layout(locale, t('server.payments.invalidLink.title'), body);
}
