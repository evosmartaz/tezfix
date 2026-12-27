import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_EXPORT_KINDS } from '@tezfiks/shared';
import { resetServerMocks } from './server-mocks';
import { GET } from '@/app/bff/admin/exports/[kind]/route';
import { API, makeJwt } from './helpers';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
// Not text: a zip signature followed by bytes that break when a body is read as a string.
const BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0xfe, 0x80, 0x0a, 0x0d, 0x00, 0xc3, 0x28]);

const freshToken = () => makeJwt(Math.floor(Date.now() / 1000) + 600);
const ctx = (kind: string) => ({ params: Promise.resolve({ kind }) });

function browserRequest(pathAndQuery: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://panel.test/tezfix/bff/admin/exports/${pathAndQuery}`, { headers });
}

interface UpstreamCall {
  url: URL;
  headers: Record<string, string>;
  signal: AbortSignal | null | undefined;
}

/** Stubs the API the BFF talks to (server to server). */
function stubApi(respond: (call: UpstreamCall) => Response | Promise<Response>): UpstreamCall[] {
  const calls: UpstreamCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((v, k) => (headers[k] = v));
      const call: UpstreamCall = { url: new URL(String(input)), headers, signal: init?.signal };
      calls.push(call);
      return respond(call);
    }),
  );
  return calls;
}

function adminSession(extra: Record<string, string> = {}): string {
  const at = freshToken();
  resetServerMocks({ tf_at: at, tf_rt: 'rt-export-1234567890', tf_kind: 'admin', ...extra });
  return at;
}

describe('GET /bff/admin/exports/[kind]', () => {
  beforeEach(() => resetServerMocks());

  it.each(['users', 'settings', 'requests.csv', 'Requests', '..'])('404s for "%s", which is not an export, and never calls the API', async (kind) => {
    adminSession();
    const calls = stubApi(() => new Response(BYTES, { status: 200 }));
    const res = await GET(browserRequest(kind), ctx(kind));
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('NOT_FOUND');
    expect(calls).toHaveLength(0);
  });

  it('401s without a session and never calls the API', async () => {
    const calls = stubApi(() => new Response(BYTES, { status: 200 }));
    const res = await GET(browserRequest('requests'), ctx('requests'));
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('UNAUTHORIZED');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(calls).toHaveLength(0);
  });

  it('403s for a company-panel session and never calls the API', async () => {
    resetServerMocks({ tf_at: freshToken(), tf_rt: 'rt-company-1234567890', tf_kind: 'company' });
    const calls = stubApi(() => new Response(BYTES, { status: 200 }));
    const res = await GET(browserRequest('customers'), ctx('customers'));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('FORBIDDEN');
    expect(calls).toHaveLength(0);
  });

  it('asks the API with the session token and the current filters, and returns the file byte for byte', async () => {
    const at = adminSession({ locale: 'ru' });
    const disposition = `attachment; filename="tezfiks-requests-2026-12-27.xlsx"; filename*=UTF-8''TezFiks-%D0%97%D0%B0%D0%BA%D0%B0%D0%B7%D1%8B-2026-12-27.xlsx`;
    const calls = stubApi(
      () => new Response(BYTES, { status: 200, headers: { 'content-type': XLSX, 'content-disposition': disposition, 'x-internal': 'api-only' } }),
    );
    const search = '?status=COMPLETED&q=%C9%99li+%26+o%C4%9Flu&from=2026-12-01T00%3A00%3A00.000%2B04%3A00';
    const res = await GET(
      browserRequest(`requests${search}`, { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'Mozilla/5.0 (panel test)' }),
      ctx('requests'),
    );

    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
    expect(res.headers.get('content-type')).toBe(XLSX);
    expect(res.headers.get('content-disposition')).toBe(disposition);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-internal')).toBeNull();

    expect(calls).toHaveLength(1);
    expect(calls[0].url.origin + calls[0].url.pathname).toBe(`${API}/admin/exports/requests`);
    expect(calls[0].url.search).toBe(search);
    expect(calls[0].url.searchParams.get('q')).toBe('əli & oğlu');
    expect(calls[0].url.searchParams.get('from')).toBe('2026-12-01T00:00:00.000+04:00');
    expect(calls[0].headers).toMatchObject({
      authorization: `Bearer ${at}`,
      'accept-language': 'ru',
      'x-forwarded-for': '203.0.113.9',
      'user-agent': 'Mozilla/5.0 (panel test)',
    });
    // The access token stays on the server.
    expect([...res.headers.values()].join('\n')).not.toContain(at);
  });

  it.each([...ADMIN_EXPORT_KINDS])('serves "%s" from the API endpoint of the same name', async (kind) => {
    adminSession();
    const calls = stubApi(() => new Response(BYTES, { status: 200, headers: { 'content-type': XLSX } }));
    const res = await GET(browserRequest(kind), ctx(kind));
    expect(res.status).toBe(200);
    expect(calls.map((c) => c.url.href)).toEqual([`${API}/admin/exports/${kind}`]);
    expect(calls[0].headers['accept-language']).toBe('az');
  });

  it('passes the file on while the API is still writing it (no buffering of the whole file)', async () => {
    adminSession();
    let release!: () => void;
    const rest = new Promise<void>((resolve) => (release = resolve));
    let sentFirst = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (!sentFirst) {
          sentFirst = true;
          controller.enqueue(BYTES.slice(0, 4));
          return;
        }
        await rest;
        controller.enqueue(BYTES.slice(4));
        controller.close();
      },
    });
    stubApi(() => new Response(body, { status: 200, headers: { 'content-type': XLSX } }));

    const res = await GET(browserRequest('ledger'), ctx('ledger'));
    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(first.value).toEqual(BYTES.slice(0, 4));
    release();
    const second = await reader.read();
    expect(second.value).toEqual(BYTES.slice(4));
    expect((await reader.read()).done).toBe(true);
  });

  it('hands the browser cancel signal to the API request', async () => {
    adminSession();
    const calls = stubApi(() => new Response(BYTES, { status: 200, headers: { 'content-type': XLSX } }));
    const request = browserRequest('audit');
    await GET(request, ctx('audit'));
    expect(calls[0].signal).toBe(request.signal);
  });

  it.each([
    [403, { code: 'FORBIDDEN', message: 'Bu əməliyyata icazəniz yoxdur', details: { reason: 'ADMIN_ROLE_REQUIRED', role: 'OPERATOR' } }],
    [400, { code: 'VALIDATION_FAILED', message: 'Məlumatları yoxlayın', details: { in: 'query' } }],
    [401, { code: 'SESSION_REVOKED', message: 'Sessiya bitib' }],
  ])('passes the API refusal %i through as JSON, not as a file', async (status, error) => {
    adminSession();
    stubApi(() => Response.json({ error }, { status }));
    const res = await GET(browserRequest('customers?type=NOPE'), ctx('customers'));
    expect(res.status).toBe(status);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(res.headers.get('content-disposition')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ error });
  });

  it('never forwards a gateway error page', async () => {
    adminSession();
    stubApi(() => new Response('<html><body>502 Bad Gateway nginx</body></html>', { status: 502, headers: { 'content-type': 'text/html' } }));
    const res = await GET(browserRequest('payouts'), ctx('payouts'));
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: { code: 'INTERNAL', message: 'INTERNAL' } });
    expect(text).not.toContain('nginx');
  });

  it('502s when the API cannot be reached', async () => {
    adminSession();
    stubApi(() => {
      throw new TypeError('fetch failed');
    });
    const res = await GET(browserRequest('invoices'), ctx('invoices'));
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('NETWORK');
  });
});
