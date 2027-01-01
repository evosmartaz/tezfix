import { Injectable } from '@nestjs/common';
import { bakuDayKey, canExport, type AdminExportKind, type EndpointQuery, type Locale, type api } from '@tezfiks/shared';
import { Clock } from '../../../infra/clock';
import { ApiException } from '../../../common/http/api-exception';
import { AuditService } from '../../../common/audit/audit.service';
import { I18nService } from '../../../common/i18n/i18n.service';
import type { AdminPrincipal } from '../../../common/auth/types';
import { AdminCasesService } from '../../cases/admin-cases.service';
import { AdminCategoriesService } from '../../categories/admin-categories.service';
import { AdminProvidersService } from '../../kyc/admin-providers.service';
import { PaymentsService } from '../../payments/payments.service';
import { PayoutsService } from '../../payouts/payouts.service';
import { ProjectAdminService } from '../../projects/project-admin.service';
import { WalletAdminService } from '../../wallet/wallet-admin.service';
import { AdminAuditService } from '../admin-audit.service';
import { AdminCustomersService } from '../admin-customers.service';
import { AdminRequestsService } from '../admin-requests.service';
import { AdminUsersService } from '../admin-users.service';
import {
  adminColumns,
  assignmentColumns,
  auditColumns,
  caseColumns,
  categoryColumns,
  companyColumns,
  customerColumns,
  handymanColumns,
  invoiceColumns,
  ledgerColumns,
  paymentColumns,
  payoutColumns,
  projectColumns,
  requestColumns,
  type ExportColumn,
  type Labels,
} from './export-columns';
import { XlsxWriter, type XlsxColumn, type XlsxSink, type XlsxValue } from './xlsx-writer';

/** Rows asked from a list service per round trip: the largest page the admin lists allow. */
export const EXPORT_PAGE_SIZE = 100;

export type ExportFilters = { [K in AdminExportKind]: EndpointQuery<(typeof api.adminExports)[K]> };

interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** An export bound to its rows: headers plus pages of ready cells, in column order. */
interface Plan {
  columns: Array<Pick<ExportColumn<never>, 'key' | 'type' | 'width'>>;
  pages: AsyncGenerator<XlsxValue[][]>;
}

type Planners = { [K in AdminExportKind]: (filters: ExportFilters[K], locale: Locale, labels: Labels) => Plan };

/** An export that passed its checks and has its first rows loaded; `stream` writes it out. */
export interface ExportJob {
  kind: AdminExportKind;
  filters: Record<string, unknown>;
  locale: Locale;
  startedAt: Date;
  sheetName: string;
  /** Content-Disposition value: ASCII fallback name plus the localized UTF-8 name. */
  disposition: string;
  columns: XlsxColumn[];
  first: XlsxValue[][];
  pages: AsyncGenerator<XlsxValue[][]>;
}

/** Walks a keyset-paged admin list from its first page to its last. */
async function* paged<T>(fetch: (cursor: string | undefined) => Promise<Page<T>>): AsyncGenerator<T[]> {
  let cursor: string | undefined;
  for (;;) {
    const page = await fetch(cursor);
    yield page.items;
    if (!page.nextCursor || page.nextCursor === cursor) return;
    cursor = page.nextCursor;
  }
}

async function* once<T>(load: () => Promise<T[]>): AsyncGenerator<T[]> {
  yield await load();
}

async function* mapPages<A, B>(pages: AsyncIterable<A[]>, map: (items: A[]) => B[] | Promise<B[]>): AsyncGenerator<B[]> {
  for await (const items of pages) yield await map(items);
}

function bind<R>(columns: ExportColumn<R>[], pages: AsyncIterable<R[]>): Plan {
  return { columns, pages: mapPages(pages, (rows) => rows.map((row) => columns.map((c) => c.value(row)))) };
}

/** RFC 5987 value for `filename*=`. */
function encodeHeaderValue(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * Excel downloads of the admin lists (`GET /admin/exports/<kind>`).
 *
 * Each export walks the same list service the panel page uses, page by page, so it holds exactly the rows the list
 * shows for those filters, and never more than one page in memory. Who may download what is decided by
 * `ADMIN_EXPORT_MIN_ROLE` against the role stored in the database, and every download leaves an audit row.
 */
@Injectable()
export class AdminExportsService {
  constructor(
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly i18n: I18nService,
    private readonly users: AdminUsersService,
    private readonly requests: AdminRequestsService,
    private readonly customers: AdminCustomersService,
    private readonly auditTrail: AdminAuditService,
    private readonly providers: AdminProvidersService,
    private readonly walletAdmin: WalletAdminService,
    private readonly payments: PaymentsService,
    private readonly payouts: PayoutsService,
    private readonly cases: AdminCasesService,
    private readonly projects: ProjectAdminService,
    private readonly categories: AdminCategoriesService,
  ) {}

  private readonly planners: Planners = {
    requests: (q, locale, L) =>
      bind(requestColumns(L), paged((cursor) => this.requests.list({ ...q, cursor, limit: EXPORT_PAGE_SIZE }, locale))),
    assignments: (q, locale, L) =>
      bind(
        assignmentColumns(L),
        mapPages(
          paged((cursor) => this.requests.list({ ...q, cursor, limit: EXPORT_PAGE_SIZE }, locale)),
          (rows) => this.requests.assignmentRows(rows.map((r) => r.id)),
        ),
      ),
    handymen: (q, locale, L) =>
      bind(handymanColumns(L), paged((cursor) => this.providers.listHandymen({ ...q, cursor, limit: EXPORT_PAGE_SIZE }, locale))),
    companies: (q, _locale, L) =>
      bind(companyColumns(L), paged((cursor) => this.providers.listCompanies({ ...q, cursor, limit: EXPORT_PAGE_SIZE }))),
    customers: (q, _locale, L) =>
      bind(customerColumns(L), paged((cursor) => this.customers.list({ ...q, cursor, limit: EXPORT_PAGE_SIZE }))),
    ledger: (q, _locale, L) =>
      bind(
        ledgerColumns(L),
        mapPages(
          paged((cursor) => this.walletAdmin.listTransactions({ ...q, cursor, limit: EXPORT_PAGE_SIZE })),
          (txs) => txs.flatMap((tx) => tx.entries.map((entry) => ({ tx, entry }))),
        ),
      ),
    payments: (q, _locale, L) =>
      bind(paymentColumns(L), paged((cursor) => this.payments.listAdmin({ ...q, cursor, limit: EXPORT_PAGE_SIZE }))),
    payouts: (q, _locale, L) =>
      bind(payoutColumns(L), paged((cursor) => this.payouts.listAdmin({ ...q, cursor, limit: EXPORT_PAGE_SIZE }))),
    invoices: (_q, _locale, L) =>
      bind(invoiceColumns(L), paged((cursor) => this.projects.invoices({ cursor, limit: EXPORT_PAGE_SIZE }))),
    cases: (q, _locale, L) => bind(caseColumns(L), paged((cursor) => this.cases.list({ ...q, cursor, limit: EXPORT_PAGE_SIZE }))),
    projects: (q, locale, L) =>
      bind(projectColumns(L), paged((cursor) => this.projects.projects({ ...q, cursor, limit: EXPORT_PAGE_SIZE }, locale))),
    categories: (_q, locale, L) =>
      bind(
        categoryColumns(L),
        once(async () => {
          const { items } = await this.categories.list(locale);
          const names = new Map(items.map((c) => [c.id, c.name]));
          return items.map((category) => ({ category, parentName: category.parentId ? (names.get(category.parentId) ?? null) : null }));
        }),
      ),
    audit: (q, _locale, L) => bind(auditColumns(L), paged((cursor) => this.auditTrail.list({ ...q, cursor, limit: EXPORT_PAGE_SIZE }))),
    admins: (_q, _locale, L) => bind(adminColumns(L), once(async () => (await this.users.list()).items)),
  };

  /**
   * Checks the role and loads the first page. Everything that can refuse an export (inactive admin, OPERATOR on an
   * ADMIN-only export, a broken filter) fails here, while the answer can still be a normal JSON error.
   */
  async open<K extends AdminExportKind>(kind: K, admin: AdminPrincipal, filters: ExportFilters[K], locale: Locale): Promise<ExportJob> {
    const me = await this.users.me(admin.adminId);
    if (!canExport(me.role, kind)) throw new ApiException('FORBIDDEN', { reason: 'ADMIN_ROLE_REQUIRED', role: me.role });
    const plan = this.planners[kind](filters, locale, this.labels(locale));
    const first = await plan.pages.next();
    const startedAt = this.clock.now();
    const sheetName = this.i18n.t(locale, `server.adminExport.sheet.${kind}`);
    const day = bakuDayKey(startedAt);
    return {
      kind,
      filters: Object.fromEntries(Object.entries(filters ?? {}).filter(([, v]) => v !== undefined && v !== '')),
      locale,
      startedAt,
      sheetName,
      disposition: `attachment; filename="tezfiks-${kind}-${day}.xlsx"; filename*=UTF-8''${encodeHeaderValue(`TezFiks-${sheetName}-${day}.xlsx`)}`,
      columns: plan.columns.map((c) => ({ header: this.i18n.t(locale, `server.adminExport.col.${c.key}`), type: c.type, width: c.width })),
      first: first.done ? [] : first.value,
      pages: plan.pages,
    };
  }

  /**
   * Writes the workbook to `sink` and records the download. The audit row is written when the rows are out and
   * before the file is completed: a download that cannot be recorded is left without its zip directory, so it does
   * not open. An interrupted download is recorded too, with the rows that left the server and `completed: false`.
   */
  async stream(job: ExportJob, sink: XlsxSink, actor: { adminId: string; ip: string | null }): Promise<number> {
    const writer = new XlsxWriter(sink, { sheetName: job.sheetName, columns: job.columns, createdAt: job.startedAt });
    let completed = false;
    let failure: unknown;
    try {
      for (const cells of job.first) await writer.addRow(cells);
      for await (const page of job.pages) for (const cells of page) await writer.addRow(cells);
      completed = true;
    } catch (e) {
      failure = e;
    }
    await this.audit.log({
      actorType: 'ADMIN',
      actorId: actor.adminId,
      action: 'export.download',
      entityType: 'Export',
      entityId: job.kind,
      before: null,
      after: { kind: job.kind, format: 'xlsx', filters: job.filters, rows: writer.rows, completed, locale: job.locale },
      ip: actor.ip,
    });
    if (!completed) throw failure;
    await writer.finish();
    return writer.rows;
  }

  private labels(locale: Locale): Labels {
    const cache = new Map<string, string>();
    const label = (key: string, fallback: string): string => {
      let text = cache.get(key);
      if (text === undefined) {
        const found = this.i18n.t(locale, key);
        text = found === key ? fallback : found;
        cache.set(key, text);
      }
      return text;
    };
    return {
      of: (prefix, value) => (value === null || value === undefined || value === '' ? null : label(`${prefix}.${value}`, value)),
      bool: (value) => (value === null || value === undefined ? null : label(`server.adminExport.bool.${value ? 'yes' : 'no'}`, value ? 'yes' : 'no')),
    };
  }
}
