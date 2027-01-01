import { isAdminExportKind } from '@tezfiks/shared';
import { apiInternalUrl } from '@/lib/env';
import { getRequestLocale, getSession } from '@/lib/session/server';

const NO_STORE = { 'Cache-Control': 'no-store' };
const JSON_TYPE = 'application/json; charset=utf-8';

function failure(status: number, code: string): Response {
  return Response.json({ error: { code, message: code } }, { status, headers: NO_STORE });
}

/**
 * Excel export download (BFF). The browser asks this handler (cookie-authenticated, same origin) and the handler asks
 * the API with the admin's access token, so the token never reaches the browser. The file is passed on as a stream:
 * it is never held in memory here, however many rows it has. Filters are forwarded as they are; the API validates
 * them, checks the admin's role and writes the audit row.
 * Lives under /tezfix/bff/... because /tezfix/api/... is routed to the API by the reverse proxy.
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string }> }): Promise<Response> {
  const { kind } = await params;
  if (!isAdminExportKind(kind)) return failure(404, 'NOT_FOUND');
  const session = await getSession();
  if (!session) return failure(401, 'UNAUTHORIZED');
  if (session.kind !== 'admin') return failure(403, 'FORBIDDEN');

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    'Accept-Language': await getRequestLocale(),
  };
  // Forwarded so the API audits the download under the real browser address.
  const forwardedFor = request.headers.get('x-forwarded-for');
  const userAgent = request.headers.get('user-agent');
  if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;
  if (userAgent) headers['User-Agent'] = userAgent;

  let upstream: Response;
  try {
    upstream = await fetch(`${apiInternalUrl()}/admin/exports/${kind}${new URL(request.url).search}`, {
      headers,
      cache: 'no-store',
      // The admin closed the tab or cancelled: stop the API from building the rest of the file.
      signal: request.signal,
    });
  } catch {
    return failure(502, 'NETWORK');
  }

  if (!upstream.ok || !upstream.body) {
    const status = upstream.status >= 400 ? upstream.status : 502;
    const text = await upstream.text().catch(() => '');
    try {
      // API errors are small JSON documents, already localized by Accept-Language: pass them through as they are.
      const parsed = JSON.parse(text) as { error?: { code?: unknown } };
      if (typeof parsed.error?.code === 'string') {
        return new Response(text, { status, headers: { ...NO_STORE, 'Content-Type': JSON_TYPE } });
      }
    } catch {
      // Not an API error document (e.g. a gateway page): never forward it.
    }
    return failure(status, 'INTERNAL');
  }

  const out = new Headers({ ...NO_STORE, 'X-Content-Type-Options': 'nosniff' });
  for (const name of ['content-type', 'content-disposition']) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: 200, headers: out });
}
