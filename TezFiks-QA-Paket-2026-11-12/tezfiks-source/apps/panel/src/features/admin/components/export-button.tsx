'use client';

import { useState, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Download } from 'lucide-react';
import type { AdminExportKind } from '@tezfiks/shared';
import { toast } from '@/components/toaster';
import { buttonVariants } from '@/components/ui/button';
import { errorMessageKey } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { exportHref, fileNameFromDisposition, type ExportFilters } from '../exports';

const SPREADSHEET = 'spreadsheetml';

/** Error code of a failed export response ({ error: { code } } from the API or the proxy). */
async function failureCode(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { code?: unknown } };
    if (typeof body.error?.code === 'string') return body.error.code;
  } catch {
    // Not JSON (e.g. a gateway error page): only the status is known.
  }
  return res.status === 401 ? 'UNAUTHORIZED' : res.status === 403 ? 'FORBIDDEN' : 'INTERNAL';
}

/** Hands a finished file to the browser's download manager. */
function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface ExportButtonProps {
  kind: AdminExportKind;
  /** The contract query of the list on screen: the file has every row that matches it, not only the visible page. */
  filters?: ExportFilters;
  /** Button text when a page offers more than one file. */
  label?: string;
  className?: string;
}

/**
 * "Excel-ə yüklə": downloads the list as an .xlsx file. It is a real link to the download URL (so "open in new tab" and
 * "save link as" work); a plain click fetches the file in place, to show progress and a readable message when the
 * download is refused (session ended, role not allowed) instead of leaving the page.
 */
export function ExportButton({ kind, filters, label, className }: ExportButtonProps) {
  const t = useTranslations('panel.admin.export');
  const tc = useTranslations('common');
  const [busy, setBusy] = useState(false);
  const href = exportHref(kind, filters);

  async function download(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(href, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) {
        const key = errorMessageKey(await failureCode(res));
        toast.error(key === 'errors.INTERNAL' ? t('failed') : tc(key));
        return;
      }
      if (!(res.headers.get('content-type') ?? '').includes(SPREADSHEET)) {
        toast.error(t('failed'));
        return;
      }
      const blob = await res.blob();
      saveFile(blob, fileNameFromDisposition(res.headers.get('content-disposition')) ?? `tezfiks-${kind}.xlsx`);
      toast.success(t('done'));
    } catch {
      // The connection dropped or the server stopped mid-file: nothing usable was received.
      toast.error(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <a
      href={href}
      download
      onClick={download}
      title={t('hint')}
      aria-busy={busy || undefined}
      data-export={kind}
      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), busy && 'pointer-events-none opacity-60', className)}
    >
      {busy ? (
        <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />
      ) : (
        <Download aria-hidden />
      )}
      {busy ? t('preparing') : (label ?? t('button'))}
    </a>
  );
}
