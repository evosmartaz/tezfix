'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Banknote,
  Building2,
  FileSearch,
  FlaskConical,
  FolderKanban,
  LayoutGrid,
  LifeBuoy,
  List,
  LogOut,
  Map as MapIcon,
  Radio,
  Settings,
  Shapes,
  UserRound,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { BrandMark } from '@/components/brand-mark';
import { Dialog, SheetContent, SheetTitle } from '@/components/ui/dialog';
import { LanguageSwitcher } from '@/components/language-switcher';
import { logoutAction } from '@/lib/actions/auth';
import { isNavActive, type NavIcon, type NavItem } from '@/lib/nav';
import { useRealtime } from '@/lib/realtime/realtime-provider';
import { cn } from '@/lib/utils';

const ICONS: Record<NavIcon, typeof LayoutGrid> = {
  dashboard: LayoutGrid,
  orders: List,
  handymen: Wrench,
  companies: Building2,
  customers: UserRound,
  payments: Banknote,
  cases: LifeBuoy,
  projects: FolderKanban,
  categories: Shapes,
  map: MapIcon,
  settings: Settings,
  audit: FileSearch,
  demo: FlaskConical,
  dispatch: Radio,
  workers: Users,
  balance: Wallet,
};

export interface AppShellProps {
  /** Brand line under "TezFiks" (e.g. "Admin" or "Şirkət paneli"). */
  subtitle: ReactNode;
  nav: readonly NavItem[];
  /** Translation namespace of the nav labels: "panel.nav.admin" or "panel.nav.company". */
  navNamespace: 'panel.nav.admin' | 'panel.nav.company';
  userName: ReactNode;
  /** Small line under the user name in the header (e.g. "İdarəedici · FixPro MMC"). */
  userRole?: ReactNode;
  /** Extra sidebar footer content (e.g. "switch company" link). */
  sidebarFooter?: ReactNode;
  children: ReactNode;
}


function Sidebar({
  subtitle,
  nav,
  navNamespace,
  sidebarFooter,
  onNavigate,
}: Omit<AppShellProps, 'children' | 'userName' | 'userRole'> & { onNavigate?: () => void }) {
  const t = useTranslations(navNamespace);
  const pathname = usePathname() ?? '/';
  return (
    <div className="flex h-full flex-col bg-ink text-white">
      <div className="flex items-center gap-3 px-6 pt-7 pb-6">
        <BrandMark />
        <div className="min-w-0">
          <div className="text-base leading-5 font-bold tracking-tight">TezFiks</div>
          <div className="truncate text-xs text-white/55">{subtitle}</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="main">
        {nav.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isNavActive(item, pathname);
          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                active ? 'bg-ink-soft text-white' : 'text-white/55 hover:bg-white/5 hover:text-white',
              )}
            >
              <Icon className="size-[18px] shrink-0" aria-hidden />
              <span className="truncate">{t(item.id)}</span>
            </Link>
          );
        })}
      </nav>
      {sidebarFooter ? <div className="border-t border-white/10 px-3 py-3">{sidebarFooter}</div> : null}
      {/* Mobile drawer: the header has no room for the language switch. */}
      {onNavigate ? (
        <div className="border-t border-white/10 px-5 py-3">
          <LanguageSwitcher tone="dark" />
        </div>
      ) : null}
    </div>
  );
}

/** "• Canlı" pill (socket connected) or a red "Bağlantı yoxdur"; nothing without a realtime socket. */
function ConnectionPill({ compact }: { compact?: boolean }) {
  const t = useTranslations('panel.shell');
  const { socket, connected } = useRealtime();
  if (!socket) return null;
  const label = connected ? t('live') : t('offline');
  if (compact) {
    return (
      <span className={cn('size-2 rounded-full', connected ? 'bg-foreground' : 'bg-danger')} title={label} role="img" aria-label={label} />
    );
  }
  return (
    <span
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold',
        connected ? 'bg-track text-foreground' : 'bg-danger-soft text-danger',
      )}
      data-connected={connected || undefined}
    >
      <span className={cn('size-1.5 rounded-full', connected ? 'bg-foreground' : 'bg-danger')} aria-hidden />
      {label}
    </span>
  );
}

function UserAvatar() {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-track text-muted-foreground" aria-hidden>
      <UserRound className="size-[18px]" />
    </span>
  );
}

/** Black sidebar + header layout of both panels (App UI.02 W1; panel mobile 390 top bar). */
export function AppShell(props: AppShellProps) {
  const { userName, userRole, nav, navNamespace, children } = props;
  const t = useTranslations('panel.shell');
  const tn = useTranslations(navNamespace);
  const pathname = usePathname() ?? '/';
  const [mobileOpen, setMobileOpen] = useState(false);
  // The mobile top bar shows the current section's title (the sidebar is hidden there).
  const current = nav.find((item) => isNavActive(item, pathname));

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 lg:block">
        <Sidebar {...props} />
      </aside>
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[248px] bg-ink p-0" closeLabel={t('closeMenu')}>
          <SheetTitle className="sr-only">TezFiks</SheetTitle>
          <Sidebar {...props} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Dialog>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface px-4 lg:h-16 lg:border-0 lg:bg-background/95 lg:px-10 lg:backdrop-blur">
          <button
            type="button"
            className="-ml-2 inline-flex size-10 items-center justify-center rounded-xl text-foreground hover:bg-muted lg:hidden"
            aria-label={t('openMenu')}
            onClick={() => setMobileOpen(true)}
          >
            <LayoutGrid className="size-5" />
          </button>
          <span className="min-w-0 flex-1 truncate text-base font-semibold lg:hidden">{current ? tn(current.id) : null}</span>
          <div className="hidden flex-1 lg:block" />
          <span className="hidden sm:inline-flex">
            <ConnectionPill />
          </span>
          <span className="inline-flex sm:hidden">
            <ConnectionPill compact />
          </span>
          <LanguageSwitcher className="hidden md:inline-flex" />
          <div className="flex min-w-0 items-center gap-2.5">
            <UserAvatar />
            <div className="hidden min-w-0 flex-col md:flex">
              <span className="max-w-48 truncate text-sm leading-5 font-semibold text-foreground">{userName}</span>
              {userRole ? <span className="max-w-56 truncate text-xs leading-4 text-muted-foreground">{userRole}</span> : null}
            </div>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-foreground hover:bg-muted"
            >
              <LogOut className="size-4" aria-hidden />
              <span className="sr-only sm:not-sr-only">{t('logout')}</span>
            </button>
          </form>
        </header>
        <main className="flex-1 px-4 py-5 lg:px-10 lg:py-6">{children}</main>
      </div>
    </div>
  );
}
