'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Copy, Link2, Pencil, Plus, UserMinus, Users } from 'lucide-react';
import type { CategoryRef, CompanyRole, InviteView, MemberView } from '@tezfiks/shared';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DateTime } from '@/components/date-time';
import { FormError, FormField } from '@/components/form-field';
import { EmptyState } from '@/components/states';
import { toast } from '@/components/toaster';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { InfoList, Rating, Select } from '@/features/admin/components/ui';
import { cn } from '@/lib/utils';
import { createInviteAction, removeMemberAction, revokeInviteAction, updateMemberAction } from '../actions';
import {
  DEFAULT_INVITE_FORM,
  canEditMember,
  inviteActive,
  inviteBody,
  memberTradesBody,
  personName,
  type InviteForm,
} from '../mappers';
import { SortHeader } from './recent-orders-table';
import { Avatar, WorkerPill, type WorkerPillState } from './ui';

// --------------------------------------------------------------------------------------------- members ---

type MemberFilter = 'all' | 'free' | 'busy' | 'offline' | 'blocked';
type MemberSortKey = 'name' | 'rating' | 'completed';
const MEMBER_FILTERS: readonly MemberFilter[] = ['all', 'free', 'busy', 'offline', 'blocked'];

/**
 * Presence of a member's handyman profile; null for a manager without one. A member blocked by TezFiks (the account or the
 * handyman profile; App UI.02 W2 "Bloklanıb") gets no offers, so that wins over the presence.
 */
function memberState(m: MemberView): Exclude<WorkerPillState, 'noTrade'> | null {
  if (m.blocked) return 'blocked';
  if (!m.handymanId) return null;
  return m.busy ? 'busy' : m.isOnline ? 'free' : 'offline';
}

function sortMembers(list: MemberView[], key: MemberSortKey, dir: 'asc' | 'desc'): MemberView[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (key === 'name') return sign * personName(a).localeCompare(personName(b), 'az');
    if (key === 'rating') return sign * ((a.ratingAvg ?? -1) - (b.ratingAvg ?? -1));
    return sign * (a.completedCount - b.completedCount);
  });
}

/**
 * Ustalar (App UI.02 W4): members with phones (the company employs them), roles, trades and presence; role change
 * (promoting asks first, UX-W03), trades, details ("Bax") and remove ("Çıxar"). On a phone each member is a card with a
 * status dot (UX-W01 / UX-W18): one DOM row per member, laid out as a table row or as a card by CSS.
 */
export function MembersTable({
  companyId,
  members,
  myUserId,
  companyTrades,
}: {
  companyId: string;
  members: MemberView[];
  myUserId: string;
  companyTrades: CategoryRef[];
}) {
  const t = useTranslations('panel.company.workers.members');
  const tw = useTranslations('panel.company.workerState');
  const tc = useTranslations('common');
  const [filter, setFilter] = useState<MemberFilter>('all');
  const [sort, setSort] = useState<{ key: MemberSortKey; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' });
  const active = useMemo(() => members.filter((m) => m.status === 'ACTIVE'), [members]);
  const counts = useMemo(() => {
    const c: Record<MemberFilter, number> = { all: active.length, free: 0, busy: 0, offline: 0, blocked: 0 };
    for (const m of active) {
      const s = memberState(m);
      if (s) c[s] += 1;
    }
    return c;
  }, [active]);
  const rows = useMemo(
    () => sortMembers(filter === 'all' ? active : active.filter((m) => memberState(m) === filter), sort.key, sort.dir),
    [active, filter, sort],
  );

  if (active.length === 0) return <EmptyState icon={<Users />} title={t('empty')} />;

  const sortBy = (key: MemberSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }));

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap gap-2 px-4 pt-4 pb-1 md:px-5" role="group" aria-label={t('filterLabel')}>
        {MEMBER_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'inline-flex h-9 items-center rounded-full border px-4 text-xs font-semibold transition-colors',
              filter === f ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-surface hover:bg-muted',
            )}
          >
            {f === 'all' ? t('filterAll') : tw(f)} ({counts[f]})
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Users />} title={t('emptyFilter')} />
      ) : (
        <Table className="max-md:block">
          <TableHeader className="max-md:hidden">
            <TableRow className="hover:bg-transparent">
              <SortHeader label={t('columns.name')} active={sort.key === 'name'} dir={sort.dir} onSort={() => sortBy('name')} />
              <TableHead>{t('columns.role')}</TableHead>
              <TableHead>{t('columns.trades')}</TableHead>
              <SortHeader label={t('columns.rating')} active={sort.key === 'rating'} dir={sort.dir} onSort={() => sortBy('rating')} />
              <SortHeader
                label={t('columns.completed')}
                active={sort.key === 'completed'}
                dir={sort.dir}
                onSort={() => sortBy('completed')}
              />
              <TableHead>{t('columns.state')}</TableHead>
              <TableHead>{t('columns.joinedAt')}</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">{t('columns.actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="max-md:flex max-md:flex-col max-md:gap-3 max-md:p-3">
            {rows.map((m) => {
              const editable = canEditMember(m, myUserId);
              const name = personName(m);
              const state = memberState(m);
              const trades = m.trades.map((tr) => tr.name).join(', ');
              return (
                <TableRow
                  key={m.userId}
                  data-member-id={m.userId}
                  className="max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-3 max-md:rounded-2xl max-md:border max-md:bg-surface max-md:p-4 max-md:shadow-xs max-md:hover:bg-surface"
                >
                  <TableCell className="max-md:col-start-1 max-md:row-start-1 max-md:p-0">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={name} photo={m.photo} />
                      <div className="min-w-0">
                        <div className="truncate font-semibold">
                          {name}
                          {m.userId === myUserId ? <span className="ml-1 text-xs font-normal text-muted-foreground">({t('you')})</span> : null}
                        </div>
                        <div className="truncate text-xs text-muted-foreground md:hidden">
                          {[tc(`companyRole.${m.role}`), trades].filter(Boolean).join(' · ')}
                        </div>
                        {m.phone ? (
                          <a href={`tel:${m.phone}`} className="text-xs text-muted-foreground hover:underline">
                            {m.phone}
                          </a>
                        ) : m.email ? (
                          // No contact number (optional since the email login): the login email instead.
                          <div className="truncate text-xs text-muted-foreground">{m.email}</div>
                        ) : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="max-md:hidden">
                    {editable ? <RoleSelect companyId={companyId} member={m} /> : tc(`companyRole.${m.role}`)}
                  </TableCell>
                  <TableCell className="max-md:hidden">
                    <div className="flex max-w-64 flex-wrap items-center gap-1">
                      {trades || <span className="text-muted-foreground">—</span>}
                      {m.handymanId && editable ? (
                        <TradesDialog companyId={companyId} member={m} companyTrades={companyTrades} />
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="max-md:col-span-2 max-md:row-start-2 max-md:inline-flex max-md:items-center max-md:gap-4 max-md:p-0 max-md:text-sm">
                    <Rating value={m.ratingAvg} />
                    <span className="text-muted-foreground md:hidden">
                      {t('columns.completed')}: <span className="font-semibold text-foreground tabular-nums">{m.completedCount}</span>
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums max-md:hidden">{m.completedCount}</TableCell>
                  <TableCell className="max-md:col-start-2 max-md:row-start-1 max-md:self-start max-md:p-0">
                    {state ? <WorkerPill state={state} /> : <span className="text-muted-foreground">—</span>}
                    {state === 'blocked' && m.blockedReason ? (
                      <div className="mt-1 max-w-48 text-xs leading-4 text-danger" data-testid="blocked-reason">
                        {t('blockedReason', { value: m.blockedReason })}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-md:hidden">
                    <DateTime value={m.joinedAt} mode="date" />
                  </TableCell>
                  <TableCell className="text-right max-md:col-span-2 max-md:row-start-3 max-md:p-0">
                    <div className="flex justify-end gap-2 max-md:grid max-md:grid-cols-2">
                      <MemberDetailsDialog companyId={companyId} member={m} myUserId={myUserId} companyTrades={companyTrades} />
                      {editable ? <RemoveMemberButton companyId={companyId} member={m} /> : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

/** "Bax": the member's details; on a phone also the place to change the role and the trades. */
function MemberDetailsDialog({
  companyId,
  member,
  myUserId,
  companyTrades,
}: {
  companyId: string;
  member: MemberView;
  myUserId: string;
  companyTrades: CategoryRef[];
}) {
  const t = useTranslations('panel.company.workers.members');
  const tc = useTranslations('common');
  const editable = canEditMember(member, myUserId);
  const name = personName(member);
  const state = memberState(member);
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="soft" className="max-md:h-11 max-md:w-full" />}>{t('view')}</DialogTrigger>
      <DialogContent closeLabel={tc('actions.close')}>
        <div className="flex flex-col gap-5">
          <DialogHeader className="flex-row items-center gap-3">
            <Avatar name={name} photo={member.photo} />
            <div className="min-w-0">
              <DialogTitle>{name}</DialogTitle>
              <DialogDescription>{tc(`companyRole.${member.role}`)}</DialogDescription>
            </div>
            {state ? <WorkerPill state={state} className="ml-auto" /> : null}
          </DialogHeader>
          <InfoList
            items={[
              {
                label: t('details.phone'),
                value: member.phone ? (
                  <a href={`tel:${member.phone}`} className="font-medium hover:underline">
                    {member.phone}
                  </a>
                ) : null,
              },
              { label: tc('fields.email'), value: member.email },
              {
                label: t('columns.role'),
                value: editable ? <RoleSelect companyId={companyId} member={member} /> : tc(`companyRole.${member.role}`),
              },
              {
                label: t('columns.trades'),
                value: (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {member.trades.map((tr) => tr.name).join(', ') || '—'}
                    {member.handymanId && editable ? (
                      <TradesDialog companyId={companyId} member={member} companyTrades={companyTrades} />
                    ) : null}
                  </span>
                ),
              },
              { label: t('columns.rating'), value: <Rating value={member.ratingAvg} /> },
              { label: t('columns.completed'), value: member.completedCount },
              { label: t('columns.joinedAt'), value: <DateTime value={member.joinedAt} mode="date" /> },
              ...(member.handymanId ? [{ label: t('details.lastSeen'), value: <DateTime value={member.lastSeenAt} /> }] : []),
            ]}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RoleSelect({ companyId, member }: { companyId: string; member: MemberView }) {
  const t = useTranslations('panel.company.workers.members');
  const tc = useTranslations('common');
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // UX-W03: a manager gets the company balance, payments and order intake, so promoting asks first.
  const [confirmPromote, setConfirmPromote] = useState(false);
  async function change(role: CompanyRole): Promise<boolean> {
    if (role === member.role) return true;
    setBusy(true);
    try {
      const r = await updateMemberAction(companyId, member.userId, { role });
      if (r.ok) {
        toast.success(t('roleChanged'));
        router.refresh();
        return true;
      }
      toast.error(r.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Select
        aria-label={t('columns.role')}
        className="h-9 w-36 text-sm font-medium"
        value={member.role}
        disabled={busy}
        onChange={(e) => {
          const role = e.target.value as CompanyRole;
          if (role === 'MANAGER' && member.role !== 'MANAGER') setConfirmPromote(true);
          else void change(role);
        }}
      >
        <option value="WORKER">{tc('companyRole.WORKER')}</option>
        <option value="MANAGER">{tc('companyRole.MANAGER')}</option>
      </Select>
      <ConfirmDialog
        open={confirmPromote}
        onOpenChange={setConfirmPromote}
        icon="warning"
        title={t('promoteTitle', { name: `${member.firstName} ${member.lastName}`.trim() })}
        description={t('promoteDescription')}
        cancelLabel={tc('actions.cancel')}
        confirmLabel={t('promoteConfirm')}
        onConfirm={() => change('MANAGER')}
      />
    </>
  );
}

function TradesDialog({
  companyId,
  member,
  companyTrades,
}: {
  companyId: string;
  member: MemberView;
  companyTrades: CategoryRef[];
}) {
  const t = useTranslations('panel.company.workers.members');
  const tc = useTranslations('common.actions');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function change(next: boolean) {
    if (busy) return;
    setOpen(next);
    if (next) {
      setPicked(member.trades.map((tr) => tr.id).filter((id) => companyTrades.some((c) => c.id === id)));
      setError(null);
    }
  }

  async function save() {
    const built = memberTradesBody(picked);
    if (!built.ok) {
      setError(t('tradesError'));
      return;
    }
    setBusy(true);
    try {
      const r = await updateMemberAction(companyId, member.userId, built.body);
      if (r.ok) {
        toast.success(t('tradesSaved'));
        setOpen(false);
        router.refresh();
      } else {
        setError(r.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger render={<Button size="icon" variant="ghost" className="size-8" aria-label={t('editTrades')} />}>
        <Pencil />
      </DialogTrigger>
      <DialogContent closeLabel={tc('close')}>
        <div className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{t('editTradesTitle', { name: personName(member) })}</DialogTitle>
            <DialogDescription>{t('editTradesHint')}</DialogDescription>
          </DialogHeader>
          <FormError message={error} />
          <div className="flex flex-col gap-2">
            {companyTrades.map((tr) => (
              <label key={tr.id} className="flex min-h-9 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-primary)]"
                  checked={picked.includes(tr.id)}
                  onChange={(e) =>
                    setPicked((prev) => (e.target.checked ? [...prev, tr.id] : prev.filter((id) => id !== tr.id)))
                  }
                />
                {tr.name}
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => change(false)}>
              {tc('cancel')}
            </Button>
            <Button onClick={save} loading={busy}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function RemoveMemberButton({ companyId, member }: { companyId: string; member: MemberView }) {
  const t = useTranslations('panel.company.workers.members');
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button size="sm" variant="dangerOutline" className="max-md:h-11 max-md:w-full" aria-label={t('remove')}>
          <UserMinus />
          {t('remove')}
        </Button>
      }
      triggerClassName="max-md:w-full"
      title={t('removeTitle', { name: personName(member) })}
      description={t('removeDescription')}
      confirmLabel={t('remove')}
      destructive
      onConfirm={async () => {
        const r = await removeMemberAction(companyId, member.userId);
        if (r.ok) {
          toast.success(t('removed'));
          router.refresh();
          return true;
        }
        toast.error(r.message);
        return false;
      }}
    />
  );
}

// --------------------------------------------------------------------------------------------- invites ---

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label, iconOnly }: { text: string; label: string; iconOnly?: boolean }) {
  const t = useTranslations('panel.company.workers.invites');
  return (
    <Button
      size={iconOnly ? 'icon' : 'sm'}
      variant={iconOnly ? 'ghost' : 'outline'}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      className={iconOnly ? 'size-9 shrink-0' : undefined}
      onClick={async () => {
        if (await copyText(text)) toast.success(t('copied'));
        else toast.error(t('copyFailed'));
      }}
    >
      <Copy />
      {iconOnly ? null : label}
    </Button>
  );
}

type InviteFilter = 'active' | 'all';

/**
 * Invite links (App UI.02 W2/W4): "Aktiv | Hamısı" filter (UX-W06), the full link with a copy button (UX-W15), and
 * "Linki ləğv et" only on links that still work.
 */
export function InvitesManager({ companyId, invites, nowMs }: { companyId: string; invites: InviteView[]; nowMs: number }) {
  const t = useTranslations('panel.company.workers.invites');
  const tc = useTranslations('common');
  const router = useRouter();
  const sorted = [...invites].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const activeCount = sorted.filter((i) => inviteActive(i, nowMs)).length;
  // Working links first; with none left, the full history is more useful than an empty list.
  const [filter, setFilter] = useState<InviteFilter>(() => (activeCount > 0 ? 'active' : 'all'));
  const shown = filter === 'active' ? sorted.filter((i) => inviteActive(i, nowMs)) : sorted;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full bg-track p-1" role="group" aria-label={t('filterLabel')}>
          {(['active', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'h-8 rounded-full px-4 text-xs font-semibold transition-colors',
                filter === f ? 'bg-surface text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`filter.${f}`)}
            </button>
          ))}
        </div>
        <CreateInviteDialog companyId={companyId} />
      </div>
      {shown.length === 0 ? (
        <EmptyState
          title={filter === 'active' && sorted.length > 0 ? t('emptyActive') : t('empty')}
          description={t('emptyHint')}
          icon={<Link2 />}
        />
      ) : (
        <Table className="max-md:block">
          <TableHeader className="max-md:hidden">
            <TableRow className="hover:bg-transparent">
              <TableHead>{t('columns.link')}</TableHead>
              <TableHead>{t('columns.createdAt')}</TableHead>
              <TableHead>{t('columns.role')}</TableHead>
              <TableHead>{t('columns.uses')}</TableHead>
              <TableHead>{t('columns.expiresAt')}</TableHead>
              <TableHead>{t('columns.state')}</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">{t('columns.actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="max-md:flex max-md:flex-col max-md:gap-3">
            {shown.map((i) => {
              const active = inviteActive(i, nowMs);
              const stateLabel = i.revokedAt ? t('state.revoked') : active ? t('state.active') : t('state.inactive');
              return (
                <TableRow
                  key={i.id}
                  data-invite-id={i.id}
                  className="max-md:flex max-md:flex-col max-md:gap-2 max-md:rounded-2xl max-md:border max-md:p-4 max-md:hover:bg-transparent"
                >
                  <TableCell className="max-md:p-0">
                    <div className="flex min-w-0 items-center gap-1">
                      <span className={cn('min-w-0 font-mono text-xs break-all', !active && 'text-muted-foreground')}>{i.url}</span>
                      {active ? <CopyButton text={i.url} label={t('copy')} iconOnly /> : null}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap max-md:p-0 max-md:text-xs max-md:text-muted-foreground">
                    <span className="md:hidden">{t('columns.createdAt')}: </span>
                    <DateTime value={i.createdAt} mode="date" />
                  </TableCell>
                  <TableCell className="max-md:hidden">{tc(`companyRole.${i.role}`)}</TableCell>
                  <TableCell className="tabular-nums max-md:p-0 max-md:text-xs max-md:text-muted-foreground">
                    <span className="md:hidden">{t('columns.uses')}: </span>
                    {t('uses', { value: i.usedCount, max: i.maxUses })}
                  </TableCell>
                  <TableCell className="whitespace-nowrap max-md:p-0 max-md:text-xs max-md:text-muted-foreground">
                    <span className="md:hidden">{t('columns.expiresAt')}: </span>
                    <DateTime value={i.expiresAt} />
                  </TableCell>
                  <TableCell className="max-md:p-0">
                    <span
                      className={cn(
                        'inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
                        active ? 'bg-track text-foreground' : 'bg-primary-soft text-muted-foreground',
                      )}
                    >
                      {stateLabel}
                    </span>
                  </TableCell>
                  <TableCell className="text-right max-md:p-0 max-md:text-left">
                    {/* UX-W06: only a link that still works can be revoked. */}
                    {active ? (
                      <ConfirmDialog
                        trigger={
                          <button type="button" className="text-sm font-semibold whitespace-nowrap text-danger hover:underline">
                            {t('revoke')}
                          </button>
                        }
                        title={t('revokeTitle')}
                        description={t('revokeDescription')}
                        confirmLabel={t('revoke')}
                        destructive
                        onConfirm={async () => {
                          const r = await revokeInviteAction(companyId, i.id);
                          if (r.ok) {
                            toast.success(t('revoked'));
                            router.refresh();
                            return true;
                          }
                          toast.error(r.message);
                          return false;
                        }}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function CreateInviteDialog({ companyId }: { companyId: string }) {
  const t = useTranslations('panel.company.workers.invites');
  const tc = useTranslations('common');
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<InviteForm>(DEFAULT_INVITE_FORM);
  const [field, setField] = useState<'maxUses' | 'expiresInDays' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<InviteView | null>(null);
  const [busy, setBusy] = useState(false);

  function change(next: boolean) {
    if (busy) return;
    setOpen(next);
    if (next) {
      setForm(DEFAULT_INVITE_FORM);
      setField(null);
      setError(null);
      setCreated(null);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const built = inviteBody(form);
    if (!built.ok) {
      setField(built.field);
      return;
    }
    setField(null);
    setError(null);
    setBusy(true);
    try {
      const r = await createInviteAction(companyId, built.body);
      if (r.ok) {
        setCreated(r.data);
        toast.success(t('created'));
        router.refresh();
      } else {
        setError(r.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger render={<Button />}>
        <Plus />
        {t('create')}
      </DialogTrigger>
      <DialogContent closeLabel={tc('actions.close')}>
        {created ? (
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t('createdTitle')}</DialogTitle>
              <DialogDescription>{t('createdHint')}</DialogDescription>
            </DialogHeader>
            <Input readOnly value={created.url} onFocus={(e) => e.currentTarget.select()} aria-label={t('columns.link')} />
            <DialogFooter>
              <CopyButton text={created.url} label={t('copy')} />
              <Button onClick={() => change(false)}>{tc('actions.close')}</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <DialogHeader>
              <DialogTitle>{t('createTitle')}</DialogTitle>
              <DialogDescription>{t('createHint')}</DialogDescription>
            </DialogHeader>
            <FormError message={error} />
            <FormField label={t('role')} htmlFor={`${id}-role`}>
              <Select id={`${id}-role`} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as CompanyRole })}>
                <option value="WORKER">{tc('companyRole.WORKER')}</option>
                <option value="MANAGER">{tc('companyRole.MANAGER')}</option>
              </Select>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label={t('maxUses')} htmlFor={`${id}-uses`} error={field === 'maxUses' ? t('maxUsesError') : undefined}>
                <Input
                  id={`${id}-uses`}
                  inputMode="numeric"
                  value={form.maxUses}
                  aria-invalid={field === 'maxUses' || undefined}
                  onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
                />
              </FormField>
              <FormField
                label={t('expiresInDays')}
                htmlFor={`${id}-days`}
                error={field === 'expiresInDays' ? t('expiresInDaysError') : undefined}
              >
                <Input
                  id={`${id}-days`}
                  inputMode="numeric"
                  value={form.expiresInDays}
                  aria-invalid={field === 'expiresInDays' || undefined}
                  onChange={(e) => setForm({ ...form, expiresInDays: e.target.value })}
                />
              </FormField>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => change(false)}>
                {tc('actions.cancel')}
              </Button>
              <Button type="submit" loading={busy}>
                {t('submit')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
