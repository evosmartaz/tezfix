import { Zap } from 'lucide-react';
import { cn } from '@/lib/utils';

/** TezFiks logo square (App UI.02: dark grey square with a white bolt), used by the sidebar and the login card. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink-soft text-white', className)}
      aria-hidden
    >
      <Zap className="size-4 fill-current" />
    </span>
  );
}
