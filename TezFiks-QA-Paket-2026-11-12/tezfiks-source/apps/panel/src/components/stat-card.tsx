import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatTone = 'primary' | 'ink' | 'accent' | 'danger';

const VALUE_TONE: Record<StatTone, string> = {
  primary: 'text-primary',
  ink: 'text-foreground',
  accent: 'text-accent',
  danger: 'text-danger',
};

export interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  /** Small line under the value ("+12% dünənlə müqayisədə", "onlayn: 34"). */
  hint?: ReactNode;
  tone?: StatTone;
  icon?: ReactNode;
  className?: string;
}

/** KPI tile (App UI.02 W1: white r16 card, muted label, Numeric Bold 32/38 value, small muted line). */
export function StatCard({ label, value, hint, tone = 'ink', icon, className }: StatCardProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-1.5 rounded-2xl border border-border bg-surface p-5 shadow-xs',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 text-[13px] leading-4 text-muted-foreground">
        <span className="min-w-0">{label}</span>
        {icon ? <span className="text-muted-foreground [&_svg]:size-4">{icon}</span> : null}
      </div>
      <div className={cn('text-[32px] leading-[38px] font-bold tracking-tight tabular-nums break-words', VALUE_TONE[tone])}>
        {value}
      </div>
      {hint ? <div className="text-xs leading-4 text-muted-foreground">{hint}</div> : null}
    </div>
  );
}
