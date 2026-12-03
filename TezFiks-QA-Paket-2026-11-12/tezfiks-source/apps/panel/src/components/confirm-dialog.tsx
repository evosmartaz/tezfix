'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ConfirmDialogProps {
  /** Element that opens the dialog (rendered as the trigger). Omit it to open the dialog from code (`open`). */
  trigger?: ReactNode;
  /** Classes of the trigger wrapper (e.g. full width inside a mobile card). */
  triggerClassName?: string;
  /** Controlled mode: the caller decides when the dialog is open (e.g. after a select changed). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  confirmLabel?: ReactNode;
  cancelLabel?: ReactNode;
  destructive?: boolean;
  /** Warning icon in a grey circle above the title (W3 "… idarəedici edilsin?" dialog). */
  icon?: 'warning';
  /** Extra content (e.g. a reason field) between the description and the buttons. */
  children?: ReactNode;
  /** May be async; the dialog stays open with a spinner until it settles, and closes only when it resolves to anything but `false`. */
  onConfirm: () => unknown | Promise<unknown>;
}

export function ConfirmDialog({
  trigger,
  triggerClassName,
  open: openProp,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive,
  icon,
  children,
  onConfirm,
}: ConfirmDialogProps) {
  const t = useTranslations();
  const [innerOpen, setInnerOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : innerOpen;
  const setOpen = (next: boolean) => {
    if (controlled) onOpenChange?.(next);
    else setInnerOpen(next);
  };
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      const result = await onConfirm();
      if (result !== false) setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      {trigger ? (
        <AlertDialog.Trigger render={<span className={cn('inline-flex', triggerClassName)} />}>{trigger}</AlertDialog.Trigger>
      ) : null}
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-ink/40 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <AlertDialog.Popup
          className={cn(
            'fixed top-1/2 left-1/2 z-50 flex w-[28rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-2xl border border-border bg-surface p-6 shadow-xl',
            'transition-[scale,opacity] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0',
          )}
        >
          {icon === 'warning' ? (
            <span
              className="flex size-10 items-center justify-center rounded-full bg-muted text-foreground"
              aria-hidden
              data-testid="confirm-icon"
            >
              <AlertTriangle className="size-5" />
            </span>
          ) : null}
          <AlertDialog.Title className="text-xl leading-[26px] font-bold">
            {title ?? t('panel.confirm.title')}
          </AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">
            {description ?? t('panel.confirm.description')}
          </AlertDialog.Description>
          {children}
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <AlertDialog.Close render={<Button variant="outline" size="lg" disabled={busy} />}>
              {cancelLabel ?? t('common.actions.cancel')}
            </AlertDialog.Close>
            <Button variant={destructive ? 'destructive' : 'default'} size="lg" loading={busy} onClick={confirm}>
              {confirmLabel ?? t('common.actions.confirm')}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
