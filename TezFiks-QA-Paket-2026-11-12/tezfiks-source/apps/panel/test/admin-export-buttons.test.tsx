// @vitest-environment jsdom
/**
 * Excel export buttons of the admin panel: the download URL carries the list's current filters, a click saves the file
 * the server sent (or says why it could not), and every list page shows exactly the buttons the admin's role may use.
 */
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import { ADMIN_EXPORT_KINDS, ADMIN_EXPORT_MIN_ROLE, type AdminExportKind } from '@tezfiks/shared';
import { panelMessages } from '@/i18n/messages';
import { renderPanel } from './render';
import { adminFixture, createCookieJar, makeJwt, mockApi, type ApiHandler } from './helpers';
import {
  AID,
  adminUsers,
  auditPage,
  categories,
  companiesPage,
  customersPage,
  handymenPage,
  invoicesPage,
  ledgerPage,
  paymentsPage,
  payoutsPage,
  projectsPage,
  requestRow,
  settingsResponse,
} from './admin-fixtures';

const state = vi.hoisted(() => ({ jar: null as null | { store: unknown } }));
const toastMock = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));

vi.mock('@/components/toaster', () => ({ toast: toastMock, Toaster: () => null }));

vi.mock('next/headers', () => ({
  cookies: async () => state.jar!.store,
  headers: async () => new Headers(),
}));

vi.mock('next/navigation', async () => {
  const { NavigationThrow: Nav } = await import('./helpers');
  return {
    redirect: (location: string) => {
      throw new Nav(`NEXT_REDIRECT;replace;${location};307;`, location);
    },
    notFound: () => {
      throw new Nav('NEXT_HTTP_ERROR_FALLBACK;404');
    },
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
    usePathname: () => '/admin',
  };
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('next-intl/server', () => ({
  getTranslations: async (opts: { locale: string; namespace?: string } | string) => {
    const jar = state.jar?.store as { get: (n: string) => { value: string } | undefined } | undefined;
    const requestLocale = jar?.get('locale')?.value ?? 'az';
    const o = typeof opts === 'string' ? { locale: requestLocale, namespace: opts } : opts;
    return createTranslator({ locale: o.locale, messages: panelMessages(o.locale), namespace: o.namespace as never });
  },
}));

import AdminOrdersPage from '@/app/admin/(panel)/orders/page';
import AdminHandymenPage from '@/app/admin/(panel)/handymen/page';
import AdminCompaniesPage from '@/app/admin/(panel)/companies/page';
import AdminCustomersPage from '@/app/admin/(panel)/customers/page';
import AdminPaymentsPage from '@/app/admin/(panel)/payments/page';
import AdminCasesPage from '@/app/admin/(panel)/cases/page';
import AdminProjectsPage from '@/app/admin/(panel)/projects/page';
import AdminCategoriesPage from '@/app/admin/(panel)/categories/page';
import AdminAuditPage from '@/app/admin/(panel)/audit/page';
import AdminSettingsPage from '@/app/admin/(panel)/settings/page';
import { exportActions } from '@/features/admin/components/export-actions';
import { ExportButton } from '@/features/admin/components/export-button';
import { exportHref, fileNameFromDisposition } from '@/features/admin/exports';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0xfe, 0x80]);
const BASE = '/tezfix/bff/admin/exports';

beforeEach(() => {
  state.jar = createCookieJar({ tf_at: makeJwt(Math.floor(Date.now() / 1000) + 600), tf_rt: 'rt-admin-1234567890', tf_kind: 'admin' });
  toastMock.mockReset();
  toastMock.success.mockReset();
  toastMock.error.mockReset();
});

describe('exportHref', () => {
  it('points at the BFF route under the basePath', () => {
    expect(exportHref('requests')).toBe('/tezfix/bff/admin/exports/requests');
    expect(exportHref('admins', {})).toBe('/tezfix/bff/admin/exports/admins');
  });

  it('carries the filters, encoded, and never the paging', () => {
    expect(exportHref('requests', { status: 'COMPLETED', q: 'əli & oğlu', from: '2026-12-01T00:00:00.000+04:00' })).toBe(
      '/tezfix/bff/admin/exports/requests?status=COMPLETED&q=%C9%99li+%26+o%C4%9Flu&from=2026-12-01T00%3A00%3A00.000%2B04%3A00',
    );
    expect(exportHref('handymen', { tab: 'pending', q: undefined, cursor: 'abc', limit: 20 })).toBe('/tezfix/bff/admin/exports/handymen?tab=pending');
    expect(exportHref('cases', { status: '', type: null })).toBe('/tezfix/bff/admin/exports/cases');
  });
});

describe('fileNameFromDisposition', () => {
  it('reads the UTF-8 name the API sends, with Azerbaijani and Russian letters', () => {
    const header = `attachment; filename="tezfiks-requests-2026-12-27.xlsx"; filename*=UTF-8''TezFiks-Sifari%C5%9Fl%C9%99r-2026-12-27.xlsx`;
    expect(fileNameFromDisposition(header)).toBe('TezFiks-Sifarişlər-2026-12-27.xlsx');
    expect(fileNameFromDisposition(`attachment; filename*=UTF-8''TezFiks-%D0%97%D0%B0%D0%BA%D0%B0%D0%B7%D1%8B.xlsx`)).toBe('TezFiks-Заказы.xlsx');
  });

  it('falls back to the plain name, and to nothing', () => {
    expect(fileNameFromDisposition('attachment; filename="tezfiks-audit-2026-12-27.xlsx"')).toBe('tezfiks-audit-2026-12-27.xlsx');
    expect(fileNameFromDisposition(`attachment; filename="plain.xlsx"; filename*=UTF-8''%E0%A4%A`)).toBe('plain.xlsx');
    expect(fileNameFromDisposition('attachment')).toBeNull();
    expect(fileNameFromDisposition(null)).toBeNull();
  });

  it('never returns a path', () => {
    expect(fileNameFromDisposition(`attachment; filename*=UTF-8''..%2F..%2Fsecret.xlsx`)).toBe('.._.._secret.xlsx');
    expect(fileNameFromDisposition('attachment; filename="C:\\Users\\x.xlsx"')).toBe('C_Users_x.xlsx');
  });
});

/** jsdom has no download manager: record what the browser would have saved. */
function captureSaves(): Array<{ name: string; blob: Blob }> {
  const saved: Array<{ name: string; blob: Blob }> = [];
  const blobs = new Map<string, Blob>();
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: (blob: Blob) => {
      const url = `blob:panel-test/${blobs.size + 1}`;
      blobs.set(url, blob);
      return url;
    },
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: blobs.get(this.href)! });
  });
  return saved;
}

function stubDownload(respond: () => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => respond());
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const xlsxResponse = (headers: Record<string, string> = {}) => new Response(FILE, { status: 200, headers: { 'content-type': XLSX, ...headers } });

describe('ExportButton', () => {
  it('is a real download link with the current filters, labelled in the panel language', () => {
    renderPanel(<ExportButton kind="requests" filters={{ status: 'COMPLETED', q: 'əli' }} />);
    const link = screen.getByRole('link', { name: 'Excel-ə yüklə' });
    expect(link.getAttribute('href')).toBe(`${BASE}/requests?status=COMPLETED&q=%C9%99li`);
    expect(link.hasAttribute('download')).toBe(true);
    expect(link.getAttribute('title')).toBe('Seçilmiş filtrlərə uyğun bütün sətirlər Excel faylına yüklənir');
  });

  it.each([
    ['ru', 'Скачать в Excel'],
    ['en', 'Download Excel'],
  ])('label in %s', (locale, label) => {
    renderPanel(<ExportButton kind="requests" />, locale);
    expect(screen.getByRole('link', { name: label })).toBeTruthy();
  });

  it('a click downloads the file under the name the server gave it', async () => {
    const saved = captureSaves();
    const fetchMock = stubDownload(() =>
      xlsxResponse({
        'content-disposition': `attachment; filename="tezfiks-requests-2026-12-27.xlsx"; filename*=UTF-8''TezFiks-Sifari%C5%9Fl%C9%99r-2026-12-27.xlsx`,
      }),
    );
    renderPanel(<ExportButton kind="requests" filters={{ status: 'COMPLETED' }} />);
    fireEvent.click(screen.getByRole('link', { name: 'Excel-ə yüklə' }));

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/requests?status=COMPLETED`);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'same-origin', cache: 'no-store' });
    expect(saved[0].name).toBe('TezFiks-Sifarişlər-2026-12-27.xlsx');
    expect(new Uint8Array(await saved[0].blob.arrayBuffer())).toEqual(FILE);
    expect(toastMock.success).toHaveBeenCalledWith('Excel faylı yükləndi');
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it('shows that the file is being prepared and ignores a second click meanwhile', async () => {
    const saved = captureSaves();
    let respond!: (res: Response) => void;
    const fetchMock = stubDownload(() => new Promise<Response>((resolve) => (respond = resolve)));
    renderPanel(<ExportButton kind="handymen" />);
    const link = screen.getByRole('link', { name: 'Excel-ə yüklə' });

    fireEvent.click(link);
    await waitFor(() => expect(link.getAttribute('aria-busy')).toBe('true'));
    expect(link.textContent).toBe('Hazırlanır…');
    fireEvent.click(link);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    respond(xlsxResponse());
    await waitFor(() => expect(link.getAttribute('aria-busy')).toBeNull());
    expect(link.textContent).toBe('Excel-ə yüklə');
    // No name from the server: a plain default.
    expect(saved.map((s) => s.name)).toEqual(['tezfiks-handymen.xlsx']);
  });

  it.each([
    [403, { error: { code: 'FORBIDDEN', message: 'x', details: { reason: 'ADMIN_ROLE_REQUIRED' } } }, 'Bu əməliyyata icazəniz yoxdur'],
    [401, { error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } }, 'Yenidən daxil olun'],
    [400, { error: { code: 'VALIDATION_FAILED', message: 'x' } }, 'Məlumatları yoxlayın'],
    [502, { error: { code: 'INTERNAL', message: 'INTERNAL' } }, 'Faylı yükləmək alınmadı. Yenidən cəhd edin.'],
  ])('a refusal (%i) is explained in the panel language and nothing is saved', async (status, body, message) => {
    const saved = captureSaves();
    stubDownload(() => Response.json(body, { status }));
    renderPanel(<ExportButton kind="customers" />);
    const link = screen.getByRole('link', { name: 'Excel-ə yüklə' });
    fireEvent.click(link);
    await waitFor(() => expect(toastMock.error).toHaveBeenCalledWith(message));
    expect(saved).toEqual([]);
    expect(toastMock.success).not.toHaveBeenCalled();
    await waitFor(() => expect(link.getAttribute('aria-busy')).toBeNull());
  });

  it('a failed connection, a file cut off half way or a page instead of a file are never saved', async () => {
    const saved = captureSaves();
    const cutOff = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(FILE.slice(0, 4));
            controller.error(new Error('connection reset'));
          },
        }),
        { status: 200, headers: { 'content-type': XLSX } },
      );
    const attempts: Array<() => Response | Promise<Response>> = [
      () => Promise.reject(new TypeError('Failed to fetch')),
      cutOff,
      () => new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    ];
    for (const [i, attempt] of attempts.entries()) {
      stubDownload(attempt);
      const { unmount } = renderPanel(<ExportButton kind="ledger" />);
      fireEvent.click(screen.getByRole('link', { name: 'Excel-ə yüklə' }));
      await waitFor(() => expect(toastMock.error).toHaveBeenCalledTimes(i + 1));
      expect(toastMock.error).toHaveBeenLastCalledWith('Faylı yükləmək alınmadı. Yenidən cəhd edin.');
      unmount();
    }
    expect(saved).toEqual([]);
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it('leaves Ctrl+click to the browser (the link itself is the download)', () => {
    const fetchMock = stubDownload(() => xlsxResponse());
    renderPanel(<ExportButton kind="requests" />);
    // jsdom cannot navigate: stop the default action once it has passed the button.
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    fireEvent.click(screen.getByRole('link', { name: 'Excel-ə yüklə' }), { ctrlKey: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('exportActions', () => {
  it('offers only the files the role may download', () => {
    expect(exportActions('OPERATOR', [{ kind: 'customers' }, { kind: 'ledger' }])).toBeNull();
    renderPanel(<div>{exportActions('OPERATOR', [{ kind: 'requests' }, { kind: 'customers' }, { kind: 'assignments', label: 'İşlər' }])}</div>);
    expect(exportLinks().map((l) => l.kind)).toEqual(['requests', 'assignments']);
  });
});

// ------------------------------------------------------------------------------------------------ pages ---

function api(handlers: Record<string, ApiHandler>, role: 'ADMIN' | 'OPERATOR') {
  return mockApi({ 'GET /admin/me': () => ({ status: 200, body: { ...adminFixture, role } }), ...handlers });
}

const ok = (body: unknown): ApiHandler => () => ({ status: 200, body });
const sp = (v: Record<string, string> = {}) => Promise.resolve(v);

function exportLinks() {
  return [...document.querySelectorAll<HTMLAnchorElement>('a[data-export]')].map((a) => ({
    kind: a.dataset.export,
    href: a.getAttribute('href'),
    text: a.textContent,
  }));
}

interface PageCase {
  name: string;
  /** The list endpoint the page loads (path without the API base). */
  list: string;
  handlers: Record<string, ApiHandler>;
  render: () => Promise<ReactElement>;
  /** Expected buttons for an ADMIN: kind, URL with the filters of the page, text. */
  links: Array<{ kind: AdminExportKind; href: string; text: string }>;
}

const FROM = '2026-12-01T00%3A00%3A00.000%2B04%3A00';
const TO = '2026-12-27T23%3A59%3A59.999%2B04%3A00';

const PAGES: PageCase[] = [
  {
    name: 'Sifarişlər',
    list: '/admin/requests',
    handlers: { 'GET /admin/requests': ok({ items: [requestRow], nextCursor: null }) },
    render: () => AdminOrdersPage({ searchParams: sp({ status: 'COMPLETED', q: 'nizami', from: '2026-12-01', to: '2026-12-27', cursor: 'abc' }) }),
    links: [
      { kind: 'requests', href: `${BASE}/requests?status=COMPLETED&q=nizami&from=${FROM}&to=${TO}`, text: 'Excel-ə yüklə' },
      { kind: 'assignments', href: `${BASE}/assignments?status=COMPLETED&q=nizami&from=${FROM}&to=${TO}`, text: 'İşlər və qiymətlər (Excel)' },
    ],
  },
  {
    name: 'Ustalar',
    list: '/admin/handymen',
    handlers: { 'GET /admin/handymen': ok(handymenPage) },
    render: () => AdminHandymenPage({ searchParams: sp({ tab: 'pending', q: 'samir' }) }),
    links: [{ kind: 'handymen', href: `${BASE}/handymen?tab=pending&q=samir`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Şirkətlər',
    list: '/admin/companies',
    handlers: { 'GET /admin/companies': ok(companiesPage) },
    render: () => AdminCompaniesPage({ searchParams: sp({ tab: 'blocked' }) }),
    links: [{ kind: 'companies', href: `${BASE}/companies?tab=blocked`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Müştərilər',
    list: '/admin/customers',
    handlers: { 'GET /admin/customers': ok(customersPage) },
    render: () => AdminCustomersPage({ searchParams: sp({ type: 'COMPANY', q: 'azər' }) }),
    links: [{ kind: 'customers', href: `${BASE}/customers?type=COMPANY&q=az%C9%99r`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Ödənişlər · Jurnal',
    list: '/admin/ledger/transactions',
    handlers: { 'GET /admin/ledger/transactions': ok(ledgerPage) },
    render: () => AdminPaymentsPage({ searchParams: sp({ kind: 'TOPUP', ownerType: 'HANDYMAN', ownerId: AID.handyman }) }),
    links: [{ kind: 'ledger', href: `${BASE}/ledger?kind=TOPUP&ownerType=HANDYMAN&ownerId=${AID.handyman}`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Ödənişlər · Ödəniş niyyətləri',
    list: '/admin/payments',
    handlers: { 'GET /admin/payments': ok(paymentsPage) },
    render: () => AdminPaymentsPage({ searchParams: sp({ tab: 'payments', status: 'SUCCEEDED', purpose: 'TIP' }) }),
    // The tab is where the admin is, not a filter of the file.
    links: [{ kind: 'payments', href: `${BASE}/payments?status=SUCCEEDED&purpose=TIP`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Ödənişlər · Köçürmələr',
    list: '/admin/payouts',
    handlers: { 'GET /admin/payouts': ok(payoutsPage) },
    render: () => AdminPaymentsPage({ searchParams: sp({ tab: 'payouts', status: 'PENDING' }) }),
    links: [{ kind: 'payouts', href: `${BASE}/payouts?status=PENDING`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Ödənişlər · Hesab-fakturalar',
    list: '/admin/invoices',
    handlers: { 'GET /admin/invoices': ok(invoicesPage) },
    render: () => AdminPaymentsPage({ searchParams: sp({ tab: 'invoices' }) }),
    links: [{ kind: 'invoices', href: `${BASE}/invoices`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Müraciətlər',
    list: '/admin/cases',
    handlers: { 'GET /admin/cases': ok({ items: [], nextCursor: null }) },
    render: () => AdminCasesPage({ searchParams: sp({ status: 'OPEN', type: 'REPORT' }) }),
    links: [{ kind: 'cases', href: `${BASE}/cases?status=OPEN&type=REPORT`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Layihələr',
    list: '/admin/projects',
    handlers: { 'GET /admin/projects': ok(projectsPage) },
    render: () => AdminProjectsPage({ searchParams: sp({ status: 'INVOICED' }) }),
    links: [{ kind: 'projects', href: `${BASE}/projects?status=INVOICED`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Kateqoriyalar',
    list: '/admin/categories',
    handlers: { 'GET /admin/categories': ok(categories) },
    render: () => AdminCategoriesPage(),
    links: [{ kind: 'categories', href: `${BASE}/categories`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Audit',
    list: '/admin/audit',
    handlers: { 'GET /admin/audit': ok(auditPage) },
    render: () => AdminAuditPage({ searchParams: sp({ entityType: 'HandymanProfile', entityId: AID.handyman2 }) }),
    links: [{ kind: 'audit', href: `${BASE}/audit?entityType=HandymanProfile&entityId=${AID.handyman2}`, text: 'Excel-ə yüklə' }],
  },
  {
    name: 'Tənzimləmələr · Adminlər',
    list: '/admin/admins',
    handlers: { 'GET /admin/settings': ok(settingsResponse), 'GET /admin/admins': ok(adminUsers) },
    render: () => AdminSettingsPage(),
    links: [{ kind: 'admins', href: `${BASE}/admins`, text: 'Excel-ə yüklə' }],
  },
];

/** Query of the (last) list request the page sent to the API. */
function listQuery(fetchMock: { mock: { calls: unknown[][] } }, path: string): URLSearchParams {
  const urls = fetchMock.mock.calls
    .map(([input]) => new URL(String(input)))
    .filter((u) => u.pathname.replace('/tezfix/api', '') === path);
  expect(urls.length).toBeGreaterThan(0);
  return urls[urls.length - 1].searchParams;
}

describe('admin list pages offer their data as Excel', () => {
  it('every export of the contract has a button on some page', () => {
    expect(PAGES.flatMap((p) => p.links.map((l) => l.kind)).sort()).toEqual([...ADMIN_EXPORT_KINDS].sort());
  });

  it.each(PAGES)('$name: an ADMIN gets the download with the filters of the list on screen', async (page) => {
    const { fetchMock } = api(page.handlers, 'ADMIN');
    renderPanel(await page.render());
    expect(exportLinks()).toEqual(page.links);
    // The file is asked for with exactly the filters the list itself was loaded with.
    const sent = listQuery(fetchMock, page.list);
    for (const link of page.links) {
      const filters = [...new URL(link.href, 'http://panel.test').searchParams.entries()];
      const listed = [...sent.entries()].filter(([key]) => key !== 'cursor' && key !== 'limit');
      expect(filters).toEqual(listed);
    }
  });

  it.each(PAGES)('$name: an OPERATOR sees only the downloads an operator may use', async (page) => {
    api(page.handlers, 'OPERATOR');
    renderPanel(await page.render());
    expect(exportLinks()).toEqual(page.links.filter((l) => ADMIN_EXPORT_MIN_ROLE[l.kind] === 'OPERATOR'));
  });

  it('an OPERATOR is offered orders, jobs, cases, projects and categories, nothing else', async () => {
    const offered: string[] = [];
    for (const page of PAGES) {
      api(page.handlers, 'OPERATOR');
      const { unmount } = renderPanel(await page.render());
      offered.push(...exportLinks().map((l) => String(l.kind)));
      unmount();
    }
    expect(offered.sort()).toEqual(['assignments', 'cases', 'categories', 'projects', 'requests']);
  });

  it('a filter value the list ignores is not sent with the download either', async () => {
    api({ 'GET /admin/requests': ok({ items: [], nextCursor: null }) }, 'ADMIN');
    renderPanel(await AdminOrdersPage({ searchParams: sp({ status: 'NOPE', from: '2026-13-45' }) }));
    expect(exportLinks().map((l) => l.href)).toEqual([`${BASE}/requests`, `${BASE}/assignments`]);
  });

  it('the buttons stay when the list itself fails to load', async () => {
    api({}, 'ADMIN');
    renderPanel(await AdminProjectsPage({ searchParams: sp() }));
    expect(exportLinks().map((l) => l.kind)).toEqual(['projects']);
  });

  it('labels follow the panel language', async () => {
    state.jar = createCookieJar({ tf_at: makeJwt(Math.floor(Date.now() / 1000) + 600), tf_rt: 'rt-admin-1234567890', tf_kind: 'admin', locale: 'ru' });
    api({ 'GET /admin/requests': ok({ items: [], nextCursor: null }) }, 'ADMIN');
    renderPanel(await AdminOrdersPage({ searchParams: sp() }), 'ru');
    expect(exportLinks().map((l) => l.text)).toEqual(['Скачать в Excel', 'Работы и цены (Excel)']);
  });
});
