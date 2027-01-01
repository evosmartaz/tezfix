/**
 * Excel exports of the admin lists: pure helpers shared by the pages (which file a page offers, with which filters)
 * and by the download button. The file itself is built by the API (`GET /admin/exports/<kind>`) and streamed through
 * the BFF route `/bff/admin/exports/[kind]`, so the browser never holds the access token.
 */
import type { AdminExportKind } from '@tezfiks/shared';
import { BASE_PATH } from '@/lib/env';

export const ADMIN_EXPORT_PATH = `${BASE_PATH}/bff/admin/exports`;

export type ExportFilters = Record<string, string | number | boolean | null | undefined>;

/**
 * Download URL of an export with the list's current filters. Paging never applies (the file has every matching row),
 * so `cursor` and `limit` are left out, like empty values.
 */
export function exportHref(kind: AdminExportKind, filters: ExportFilters = {}): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (key === 'cursor' || key === 'limit' || value === undefined || value === null || value === '') continue;
    qs.set(key, String(value));
  }
  const search = qs.toString();
  return `${ADMIN_EXPORT_PATH}/${kind}${search ? `?${search}` : ''}`;
}

/** A name that is safe to save under: no folders, no characters a file system refuses. */
function safeFileName(name: string): string | null {
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, '_').trim();
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : null;
}

/** File name from a Content-Disposition header: the UTF-8 `filename*` form first, then plain `filename`. */
export function fileNameFromDisposition(header: string | null | undefined): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      const name = safeFileName(decodeURIComponent(encoded[1].trim()));
      if (name) return name;
    } catch {
      // Malformed percent-encoding: fall back to the plain form.
    }
  }
  const plain = /filename\s*=\s*"([^"]*)"/i.exec(header) ?? /filename\s*=\s*([^;]+)/i.exec(header);
  return plain ? safeFileName(plain[1]) : null;
}
