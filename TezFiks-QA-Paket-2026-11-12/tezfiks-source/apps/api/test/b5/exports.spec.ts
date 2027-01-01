import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@tezfiks/i18n/server';
import {
  ADMIN_EXPORT_KINDS,
  ADMIN_EXPORT_MIN_ROLE,
  ActorSide,
  AdminRole,
  AssignmentStatus,
  CaseStatus,
  CaseType,
  CategoryFlow,
  CategoryKind,
  CustomerType,
  HandymanKind,
  InvoiceStatus,
  LedgerAccountKind,
  LedgerOwnerType,
  LedgerTxKind,
  LegalForm,
  PaymentMethod,
  PaymentPurpose,
  PaymentStatus,
  PayoutMethodType,
  PayoutStatus,
  ProjectStatus,
  ProviderType,
  RequestStatus,
  RequestTiming,
  UserStatus,
  VerificationStatus,
  Vertical,
  XLSX_CONTENT_TYPE,
  api,
  canExport,
  type AdminExportKind,
} from '@tezfiks/shared';
import { createTestApp, type TestApp } from '../helpers/app';
import { adminToken, createCompany, createCustomer, createSoloHandyman, fund } from '../helpers/factories';
import { createCompletedAssignment } from '../a2/helpers';
import { company as projectCompany, createProject, quote } from '../b4/helpers';
import { AuditService } from '../../src/common/audit/audit.service';
import { AdminRequestsService } from '../../src/modules/admin/admin-requests.service';
import { AdminExportsService } from '../../src/modules/admin/exports/admin-exports.service';
import { expectNoPhone, seedAssignment, seedRequest } from './helpers';
import { allText, cell, cellText, clockOf, download, errorCode, headers, readXlsx, table } from './xlsx-reader';

const PASSWORD = 'Str0ng-Passw0rd!';
/** Lists an OPERATOR may download: day-to-day work, no phone numbers or e-mail addresses in the file. */
const OPERATOR_KINDS: AdminExportKind[] = ['requests', 'assignments', 'cases', 'projects', 'categories'];
/** Lists only an ADMIN may download: contact data, money, the audit trail and the admin accounts. */
const ADMIN_ONLY_KINDS: AdminExportKind[] = ['handymen', 'companies', 'customers', 'ledger', 'payments', 'payouts', 'invoices', 'audit', 'admins'];
const ALL_KINDS: AdminExportKind[] = [...OPERATOR_KINDS, ...ADMIN_ONLY_KINDS];

describe('B5 admin Excel exports', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const exportAudits = () => t.prisma.auditLog.findMany({ where: { action: 'export.download' }, orderBy: [{ at: 'asc' }, { id: 'asc' }] });

  /** The first (only) sheet of a successful download. */
  async function sheetOf(token: string, kind: AdminExportKind, query: Record<string, string> = {}, locale: 'az' | 'ru' | 'en' = 'az') {
    const file = await download(t, token, kind, query, locale);
    expect(file.status).toBe(200);
    const wb = readXlsx(file.body);
    expect(wb.sheets).toHaveLength(1);
    return { file, wb, sheet: wb.sheets[0]!, rows: table(wb.sheets[0]!) };
  }

  // ------------------------------------------------------------------ access

  it('the contract offers these fourteen exports with this role rule', () => {
    expect([...ADMIN_EXPORT_KINDS].sort()).toEqual([...ALL_KINDS].sort());
    for (const kind of OPERATOR_KINDS) expect(ADMIN_EXPORT_MIN_ROLE[kind]).toBe('OPERATOR');
    for (const kind of ADMIN_ONLY_KINDS) expect(ADMIN_EXPORT_MIN_ROLE[kind]).toBe('ADMIN');
    for (const kind of ALL_KINDS) {
      expect(canExport('ADMIN', kind)).toBe(true);
      expect(canExport('OPERATOR', kind)).toBe(OPERATOR_KINDS.includes(kind));
      expect(api.adminExports[kind]).toMatchObject({ method: 'GET', path: `/admin/exports/${kind}`, auth: 'admin', raw: 'binary' });
    }
  });

  it.each(ALL_KINDS)('%s: anonymous callers get 401 and app users 403, with no file and no audit row', async (kind) => {
    const customer = await createCustomer(t);
    const anonymous = await download(t, null, kind);
    expect(anonymous.status).toBe(401);
    expect(errorCode(anonymous)).toBe('UNAUTHORIZED');
    const user = await download(t, customer.token, kind);
    expect(user.status).toBe(403);
    expect(errorCode(user)).toBe('FORBIDDEN');
    expect(user.headers.get('content-type')).toContain('application/json');
    expect(await exportAudits()).toEqual([]);
  });

  it.each(ADMIN_ONLY_KINDS)('%s: an OPERATOR is refused and nothing is recorded as downloaded', async (kind) => {
    const operator = await adminToken(t, { role: 'OPERATOR' });
    const refused = await download(t, operator.token, kind);
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.body.toString('utf8'))).toMatchObject({ error: { code: 'FORBIDDEN', details: { reason: 'ADMIN_ROLE_REQUIRED', role: 'OPERATOR' } } });
    expect(refused.headers.get('content-disposition')).toBeNull();
    expect(await exportAudits()).toEqual([]);
  });

  it.each(OPERATOR_KINDS)('%s: an OPERATOR may download it, and the download is audited under their name', async (kind) => {
    const operator = await adminToken(t, { role: 'OPERATOR' });
    const { sheet } = await sheetOf(operator.token, kind);
    expect(headers(sheet).length).toBeGreaterThan(3);
    expect(await exportAudits()).toMatchObject([{ actorType: 'ADMIN', actorId: operator.adminId, entityId: kind }]);
  });

  it('the role comes from the database: an admin demoted after login is refused despite the old ADMIN token', async () => {
    const admin = await adminToken(t, { role: 'ADMIN' });
    await t.prisma.adminUser.update({ where: { id: admin.adminId }, data: { role: 'OPERATOR' } });
    const refused = await download(t, admin.token, 'customers');
    expect(refused.status).toBe(403);
    expect(errorCode(refused)).toBe('FORBIDDEN');
    expect((await download(t, admin.token, 'requests')).status).toBe(200);
  });

  it('a deactivated admin cannot download anything', async () => {
    const admin = await adminToken(t, { role: 'ADMIN' });
    await t.prisma.adminUser.update({ where: { id: admin.adminId }, data: { active: false } });
    for (const kind of ['requests', 'customers'] as const) {
      const refused = await download(t, admin.token, kind);
      expect(refused.status).toBe(401);
      expect(errorCode(refused)).toBe('UNAUTHORIZED');
    }
    expect(await exportAudits()).toEqual([]);
  });

  // ------------------------------------------------- file, headers and audit

  it.each(ALL_KINDS)('%s: an ADMIN gets an .xlsx attachment that is never cached, and one audit row', async (kind) => {
    const boss = await adminToken(t);
    const { file, sheet } = await sheetOf(boss.token, kind);
    expect(file.headers.get('content-type')).toBe(XLSX_CONTENT_TYPE);
    expect(file.headers.get('cache-control')).toBe('no-store');
    expect(file.headers.get('x-content-type-options')).toBe('nosniff');
    const sheetName = translate('az', `server.adminExport.sheet.${kind}`);
    const disposition = file.headers.get('content-disposition') ?? '';
    expect(disposition).toMatch(new RegExp(`^attachment; filename="tezfiks-${kind}-\\d{4}-\\d{2}-\\d{2}\\.xlsx"; filename\\*=UTF-8''`));
    expect(decodeURIComponent(disposition.split("filename*=UTF-8''")[1]!)).toMatch(new RegExp(`^TezFiks-${sheetName}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));

    expect(sheet.name).toBe(sheetName);
    expect(sheet.frozenHeader).toBe(true);
    expect(sheet.autoFilter).not.toBeNull();
    const head = headers(sheet);
    expect(head.length).toBeGreaterThan(3);
    for (const h of head) {
      expect(h).not.toBe('');
      expect(h).not.toContain('server.');
    }
    for (const c of sheet.rows[0]!) expect(c).toMatchObject({ kind: 'text' });

    const audits = await exportAudits();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorType: 'ADMIN', actorId: boss.adminId, action: 'export.download', entityType: 'Export', entityId: kind, before: null });
    expect(audits[0]!.after).toEqual({ kind, format: 'xlsx', filters: {}, rows: sheet.rows.length - 1, completed: true, locale: 'az' });
    expect(audits[0]!.ip).toBeTruthy();
  });

  it('headers, sheet name and labels follow Accept-Language', async () => {
    const boss = await adminToken(t);
    const customer = await createCustomer(t);
    await seedRequest(t, customer, { createdAt: new Date('2026-10-20T08:15:00.000Z'), status: 'COMPLETED' });

    const ru = await sheetOf(boss.token, 'requests', {}, 'ru');
    expect(ru.sheet.name).toBe('Заказы');
    expect(headers(ru.sheet)).toEqual(['№', 'Создан', 'Клиент', 'Мастер', 'Услуга', 'Срочность', 'Мастеров', 'Статус', 'Статус работы', 'Сбор платформы (AZN)', 'Демо']);
    expect(ru.rows[0]!['Статус']).toBe(translate('ru', 'common.requestStatus.COMPLETED'));
    expect(decodeURIComponent(ru.file.headers.get('content-disposition')!)).toContain('TezFiks-Заказы-');

    const en = await sheetOf(boss.token, 'requests', {}, 'en');
    expect(en.sheet.name).toBe('Orders');
    expect(headers(en.sheet).slice(0, 3)).toEqual(['No.', 'Created', 'Customer']);
    expect(en.rows[0]!['Demo']).toBe('No');
    expect((await exportAudits()).map((a) => (a.after as { locale: string }).locale)).toEqual(['ru', 'en']);
  });

  it('a broken filter is an ordinary validation error, not a file', async () => {
    const boss = await adminToken(t);
    const bad = await download(t, boss.token, 'requests', { status: 'NOPE' });
    expect(bad.status).toBe(400);
    expect(errorCode(bad)).toBe('VALIDATION_FAILED');
    expect(bad.headers.get('content-type')).toContain('application/json');
    expect(await exportAudits()).toEqual([]);
  });

  it('a download that cannot be written to the audit log does not open', async () => {
    const boss = await adminToken(t);
    vi.spyOn(t.app.get(AuditService), 'log').mockRejectedValueOnce(new Error('audit store down'));
    await expect(download(t, boss.token, 'categories').then((file) => readXlsx(file.body))).rejects.toThrow();
    expect(await exportAudits()).toEqual([]);
  });

  it('an interrupted download is audited as not completed', async () => {
    const boss = await adminToken(t);
    const exports = t.app.get(AdminExportsService);
    const job = await exports.open('categories', { kind: 'admin', adminId: boss.adminId, sessionId: 'test', role: 'ADMIN' }, {}, 'az');
    const gone = {
      write: async () => {
        throw new Error('EXPORT_CLIENT_GONE');
      },
    };
    await expect(exports.stream(job, gone, { adminId: boss.adminId, ip: '10.1.2.3' })).rejects.toThrow('EXPORT_CLIENT_GONE');
    const audits = await exportAudits();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorId: boss.adminId, entityId: 'categories', ip: '10.1.2.3' });
    expect(audits[0]!.after).toMatchObject({ kind: 'categories', completed: false });
  });

  it('every enum value an export prints has a label in az, ru and en', () => {
    const sets: Array<[string, readonly string[]]> = [
      ['common.requestStatus', RequestStatus.values],
      ['common.assignmentStatus', AssignmentStatus.values],
      ['common.timing', RequestTiming.values],
      ['common.verificationStatus', VerificationStatus.values],
      ['common.customerType', CustomerType.values],
      ['common.legalForm', LegalForm.values],
      ['common.paymentStatus', PaymentStatus.values],
      ['common.payoutStatus', PayoutStatus.values],
      ['common.ledgerTxKind', LedgerTxKind.values],
      ['common.caseType', CaseType.values],
      ['common.caseStatus', CaseStatus.values],
      ['common.projectStatus', ProjectStatus.values],
      ['common.invoiceStatus', InvoiceStatus.values],
      ['common.vertical', Vertical.values],
      ['server.admin.actor', ActorSide.values],
      ['server.admin.purpose', PaymentPurpose.values],
      ['server.adminExport.handymanKind', HandymanKind.values],
      ['server.adminExport.displayStatus', ['ACTIVE', 'LOW_BALANCE', 'PENDING', 'BLOCKED', 'REJECTED', 'DRAFT']],
      ['server.adminExport.ownerType', LedgerOwnerType.values],
      ['server.adminExport.accountKind', LedgerAccountKind.values],
      ['server.adminExport.userStatus', UserStatus.values],
      ['server.adminExport.providerType', ProviderType.values],
      ['server.adminExport.adminRole', AdminRole.values],
      ['server.adminExport.categoryKind', CategoryKind.values],
      ['server.adminExport.categoryFlow', CategoryFlow.values],
      ['server.adminExport.auditActor', ['ADMIN', 'USER', 'SYSTEM']],
      ['server.adminExport.paymentMethod', PaymentMethod.values],
      ['server.adminExport.payoutMethod', PayoutMethodType.values],
      ['server.adminExport.bool', ['yes', 'no']],
      ['server.adminExport.sheet', ALL_KINDS],
    ];
    for (const locale of ['az', 'ru', 'en']) {
      for (const [prefix, values] of sets) {
        for (const value of values) {
          const key = `${prefix}.${value}`;
          const label = translate(locale, key);
          expect(label, `${locale} ${key}`).not.toBe(key);
          expect(label.trim(), `${locale} ${key}`).not.toBe('');
        }
      }
    }
  });

  // ---------------------------------------------------------------- content

  it('requests: every row that matches the filters, far beyond one page, read in bounded pages', async () => {
    const boss = await adminToken(t);
    const customer = await createCustomer(t, { firstName: 'Günel', lastName: 'Əhmədova' });
    const handyman = await createSoloHandyman(t, { firstName: 'Tural', lastName: 'Həsənov' });
    const base = Date.parse('2026-10-20T08:15:00.000Z');
    let newest = { id: '', number: 0 };
    for (let i = 0; i < 205; i++) newest = await seedRequest(t, customer, { createdAt: new Date(base + i * 60_000), status: 'COMPLETED' });
    await seedAssignment(t, newest.id, { handymanId: handyman.handymanId, userId: handyman.userId, acceptedAt: new Date(base + 205 * 60_000), feeAmount: 1000 });
    await seedRequest(t, customer, { createdAt: new Date(base - 60_000), status: 'CANCELLED' });
    await seedRequest(t, customer, { createdAt: new Date(base - 120_000), status: 'SEARCHING' });

    const list = vi.spyOn(t.app.get(AdminRequestsService), 'list');
    // `limit` and `cursor` are not export filters: they are ignored, the file always has every row.
    const { sheet, rows } = await sheetOf(boss.token, 'requests', { status: 'COMPLETED', limit: '5', cursor: 'x' });
    expect(list.mock.calls.map((call) => call[0].limit)).toEqual([100, 100, 100]);
    list.mockRestore();

    expect(sheet.name).toBe('Sifarişlər');
    expect(headers(sheet)).toEqual(['№', 'Yaradılıb', 'Müştəri', 'Usta', 'Xidmət', 'Vaxt', 'Usta sayı', 'Status', 'İşin statusu', 'Platforma haqqı (AZN)', 'Demo']);
    expect(rows).toHaveLength(205);
    expect(sheet.autoFilter).toBe('A1:K206');

    // Same rows in the same order as the list the panel shows, newest first.
    const listed: Array<{ number: number; categoryName: string }> = [];
    let cursor: string | undefined;
    do {
      const page = await t.client(boss.token).call(api.admin.requests, { query: { status: 'COMPLETED', limit: 100, cursor } });
      listed.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(rows.map((r) => r['№'])).toEqual(listed.map((r) => r.number));
    expect(listed[0]!.categoryName).not.toBe('');

    expect(rows[0]).toEqual({
      '№': newest.number,
      'Yaradılıb': expect.any(Number),
      'Müştəri': 'Günel Əhmədova',
      'Usta': 'Tural Həsənov',
      'Xidmət': listed[0]!.categoryName,
      'Vaxt': 'İndi',
      'Usta sayı': 1,
      'Status': 'Tamamlandı',
      'İşin statusu': 'Tamamlandı',
      'Platforma haqqı (AZN)': 10,
      'Demo': 'Xeyr',
    });
    expect(cell(sheet, 0, '№')).toEqual({ kind: 'number', value: newest.number, format: '0' });
    expect(cell(sheet, 0, 'Yaradılıb')).toMatchObject({ kind: 'number', format: 'dd.mm.yyyy hh:mm' });
    // 08:15 UTC + 204 minutes = 11:39 UTC = 15:39 in Baku.
    expect(clockOf(rows[0]!['Yaradılıb'])).toBe('2026-10-20 15:39:00');
    expect(clockOf(rows[204]!['Yaradılıb'])).toBe('2026-10-20 12:15:00');
    expect(cell(sheet, 0, 'Platforma haqqı (AZN)')).toEqual({ kind: 'number', value: 10, format: '#,##0.00' });
    expect(rows[204]).toMatchObject({ 'Usta': null, 'İşin statusu': null, 'Platforma haqqı (AZN)': 0 });

    const audits = await exportAudits();
    expect(audits[0]!.after).toEqual({ kind: 'requests', format: 'xlsx', filters: { status: 'COMPLETED' }, rows: 205, completed: true, locale: 'az' });
  });

  it('requests: the date range and search filters of the list apply to the file', async () => {
    const boss = await adminToken(t);
    const gunel = await createCustomer(t, { firstName: 'Günel', lastName: 'Əhmədova' });
    const lale = await createCustomer(t, { firstName: 'Lalə', lastName: 'Cəfərova' });
    const base = Date.parse('2026-10-20T08:00:00.000Z');
    for (let i = 0; i < 6; i++) await seedRequest(t, i % 2 ? lale : gunel, { createdAt: new Date(base + i * 3_600_000), status: 'COMPLETED' });

    const from = new Date(base + 2 * 3_600_000).toISOString();
    const to = new Date(base + 4 * 3_600_000).toISOString();
    const ranged = await sheetOf(boss.token, 'requests', { from, to });
    expect(ranged.rows.map((r) => clockOf(r['Yaradılıb']))).toEqual(['2026-10-20 16:00:00', '2026-10-20 15:00:00', '2026-10-20 14:00:00']);

    const searched = await sheetOf(boss.token, 'requests', { q: 'lalə' });
    expect(searched.rows.map((r) => r['Müştəri'])).toEqual(['Lalə Cəfərova', 'Lalə Cəfərova', 'Lalə Cəfərova']);
    expect((await exportAudits()).map((a) => (a.after as { filters: unknown }).filters)).toEqual([{ from, to }, { q: 'lalə' }]);
  });

  it('assignments: jobs with prices in AZN and the payment method, without any phone number', async () => {
    const operator = await adminToken(t, { role: 'OPERATOR' });
    const customer = await createCustomer(t, { firstName: 'Aysel', lastName: 'Quliyeva' });
    const handyman = await createSoloHandyman(t, { firstName: 'Tural', lastName: 'Həsənov' });
    const job = await createCompletedAssignment(t, {
      customer,
      handymanId: handyman.handymanId,
      acceptedByUserId: handyman.userId,
      paymentMethod: 'CASH',
      total: 4550,
      completedAt: new Date('2026-11-05T10:00:00.000Z'),
    });
    const request = await t.prisma.serviceRequest.findUniqueOrThrow({ where: { id: job.requestId } });
    const other = await createCustomer(t, { firstName: 'Lalə', lastName: 'Cəfərova' });
    await seedRequest(t, other, { createdAt: new Date('2026-11-06T10:00:00.000Z'), status: 'SEARCHING' });

    const { sheet, rows, wb } = await sheetOf(operator.token, 'assignments');
    expect(sheet.name).toBe('İşlər');
    expect(headers(sheet)).toEqual([
      'Sifariş №',
      'Qəbul edilib',
      'Status',
      'İcraçı növü',
      'Usta',
      'Şirkət',
      'Müştəri',
      'İş haqqı (AZN)',
      'Material (AZN)',
      'Cəmi (AZN)',
      'Ödəniş üsulu',
      'Platforma haqqı (AZN)',
      'Haqq tutulub',
      'Haqq qaytarılıb',
      'Tamamlanıb',
      'Ləğv edilib',
      'Ləğv edən',
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      'Sifariş №': request.number,
      'Status': 'Tamamlandı',
      'İcraçı növü': 'Fərdi usta',
      'Usta': 'Tural Həsənov',
      'Şirkət': null,
      'Müştəri': 'Aysel Quliyeva',
      'İş haqqı (AZN)': 45.5,
      'Material (AZN)': 0,
      'Cəmi (AZN)': 45.5,
      'Ödəniş üsulu': 'Nağd',
      'Platforma haqqı (AZN)': 10,
      'Haqq tutulub': 'Bəli',
      'Haqq qaytarılıb': 'Xeyr',
      'Ləğv edilib': null,
      'Ləğv edən': null,
    });
    expect(clockOf(rows[0]!['Qəbul edilib'])).toBe('2026-11-05 13:00:00');
    expect(clockOf(rows[0]!['Tamamlanıb'])).toBe('2026-11-05 14:00:00');
    expect(cell(sheet, 0, 'Cəmi (AZN)')).toEqual({ kind: 'number', value: 45.5, format: '#,##0.00' });
    expectNoPhone(allText(wb), customer.phone);
    expectNoPhone(allText(wb), handyman.phone);
  });

  it('handymen: contact data, balance in AZN and the tab filter', async () => {
    const boss = await adminToken(t);
    const active = await createSoloHandyman(t, { firstName: 'Rəşad', lastName: 'Şıxəliyev', balance: 2550 });
    await t.prisma.user.update({ where: { id: active.userId }, data: { email: 'reshad@example.com' } });
    const pending = await createSoloHandyman(t, { firstName: 'Kamran', lastName: 'Öztürk', status: 'PENDING_REVIEW' });

    const { sheet, rows, wb } = await sheetOf(boss.token, 'handymen');
    expect(sheet.name).toBe('Ustalar');
    expect(headers(sheet)).toEqual([
      'Ad',
      'Soyad',
      'Telefon',
      'E-poçt',
      'Usta növü',
      'Şirkət',
      'Peşələr',
      'Reytinq',
      'Tamamlanmış iş',
      'Balans (AZN)',
      'Status',
      'Yoxlama statusu',
      'Onlayn',
      'Xəbərdarlıqlar',
      'Demo',
      'Qeydiyyat',
    ]);
    const listed = await t.client(boss.token).call(api.admin.handymen, { query: { limit: 100 } });
    expect(rows.map((r) => r['Telefon'])).toEqual(listed.items.map((h) => h.phone));
    const i = rows.findIndex((r) => r['Ad'] === 'Rəşad');
    expect(rows[i]).toMatchObject({
      'Soyad': 'Şıxəliyev',
      'Telefon': active.phone,
      'E-poçt': 'reshad@example.com',
      'Usta növü': 'Fərdi usta',
      'Peşələr': listed.items.find((h) => h.id === active.handymanId)!.trades.join(', '),
      'Tamamlanmış iş': 0,
      'Balans (AZN)': 25.5,
      'Status': 'Aktiv',
      'Yoxlama statusu': 'Aktiv',
      'Onlayn': 'Xeyr',
      'Xəbərdarlıqlar': 0,
    });
    expect(rows[i]!['Peşələr']).not.toBe('');
    // A phone stays text, so Excel keeps the "+" and never shows it as 9.94E+11.
    expect(cell(sheet, i, 'Telefon')).toEqual({ kind: 'text', value: active.phone, format: '@' });
    expect(cell(sheet, i, 'Qeydiyyat')).toMatchObject({ kind: 'number', format: 'dd.mm.yyyy hh:mm' });
    // KYC documents are files, never export columns: no file names, keys or links anywhere in the cells.
    expect(cellText(wb)).not.toMatch(/kyc|selfie|document|https?:|\.(jpe?g|png|pdf)\b/i);

    const onlyPending = await sheetOf(boss.token, 'handymen', { tab: 'pending' });
    expect(onlyPending.rows).toHaveLength(1);
    expect(onlyPending.rows[0]).toMatchObject({ 'Ad': 'Kamran', 'Telefon': pending.phone, 'Status': 'Təsdiq gözləyir', 'Yoxlama statusu': 'Təsdiq gözləyir' });
    const searched = await sheetOf(boss.token, 'handymen', { q: 'şıxəliyev' });
    expect(searched.rows.map((r) => r['Ad'])).toEqual(['Rəşad']);
  });

  it('companies: VÖEN kept as text with its leading zero, manager contact and balance', async () => {
    const boss = await adminToken(t);
    const co = await createCompany(t, { name: 'Təmir Ustası MMC', voen: '0123456789', workers: 2, balance: 5000 });
    await createCompany(t, { name: 'Gözləyən MMC', status: 'PENDING_REVIEW' });

    const { sheet, rows } = await sheetOf(boss.token, 'companies');
    expect(sheet.name).toBe('Şirkətlər');
    expect(headers(sheet)).toEqual([
      'Şirkət',
      'VÖEN',
      'Hüquqi forma',
      'Status',
      'Rəhbər',
      'Rəhbərin telefonu',
      'Rəhbərin e-poçtu',
      'Üzv sayı',
      'Balans (AZN)',
      'Reytinq',
      'Xəbərdarlıqlar',
      'Qeydiyyat',
    ]);
    expect(rows).toHaveLength(2);
    const listed = await t.client(boss.token).call(api.admin.companies, { query: { limit: 100 } });
    const expected = listed.items.find((c) => c.id === co.companyId)!;
    const i = rows.findIndex((r) => r['Şirkət'] === 'Təmir Ustası MMC');
    expect(rows[i]).toMatchObject({
      'VÖEN': '0123456789',
      'Hüquqi forma': 'MMC',
      'Status': 'Aktiv',
      'Rəhbər': expected.ownerName,
      'Rəhbərin telefonu': co.manager.phone,
      'Üzv sayı': expected.membersCount,
      'Balans (AZN)': 50,
    });
    expect(cell(sheet, i, 'VÖEN')).toEqual({ kind: 'text', value: '0123456789', format: '@' });

    const pending = await sheetOf(boss.token, 'companies', { tab: 'pending' });
    expect(pending.rows.map((r) => r['Şirkət'])).toEqual(['Gözləyən MMC']);
  });

  it('customers: contact data, account type filter and balance', async () => {
    const boss = await adminToken(t);
    const person = await createCustomer(t, { firstName: 'Lalə', lastName: 'Cəfərova', balance: 1200 });
    await createCustomer(t, { type: 'COMPANY', companyName: 'Kontur MMC', firstName: 'Samir', lastName: 'Vəliyev' });

    const { sheet, rows } = await sheetOf(boss.token, 'customers');
    expect(sheet.name).toBe('Müştərilər');
    expect(headers(sheet)).toEqual(['Ad və soyad', 'Telefon', 'E-poçt', 'Hesab növü', 'Şirkət', 'Sifariş sayı', 'Balans (AZN)', 'Reytinq', 'Hesabın statusu', 'Qeydiyyat']);
    expect(rows).toHaveLength(2);
    const i = rows.findIndex((r) => r['Ad və soyad'] === 'Lalə Cəfərova');
    expect(rows[i]).toMatchObject({ 'Telefon': person.phone, 'Hesab növü': 'Fərdi hesab', 'Şirkət': null, 'Sifariş sayı': 0, 'Balans (AZN)': 12, 'Hesabın statusu': 'Aktiv' });
    expect(cell(sheet, i, 'Telefon')).toMatchObject({ kind: 'text', format: '@' });

    const companies = await sheetOf(boss.token, 'customers', { type: 'COMPANY' });
    expect(companies.rows).toHaveLength(1);
    expect(companies.rows[0]).toMatchObject({ 'Hesab növü': 'Şirkət hesabı', 'Şirkət': 'Kontur MMC' });
    expect((await exportAudits())[1]!.after).toMatchObject({ kind: 'customers', filters: { type: 'COMPANY' }, rows: 1 });
  });

  it('ledger: one row per entry with signed AZN amounts that sum to zero', async () => {
    const boss = await adminToken(t);
    const customer = await createCustomer(t, { firstName: 'Lalə', lastName: 'Cəfərova' });
    const other = await createCustomer(t, { firstName: 'Samir', lastName: 'Vəliyev' });
    await fund(t, customer.walletAccountId, 1550);
    await fund(t, other.walletAccountId, 700);

    const all = await sheetOf(boss.token, 'ledger');
    expect(all.sheet.name).toBe('Jurnal');
    expect(headers(all.sheet)).toEqual(['Tarix', 'Əməliyyat növü', 'Sifariş №', 'Sahibin növü', 'Sahib', 'Hesab', 'Məbləğ (AZN)', 'Qalıq (AZN)', 'Qeyd', 'İcraçı', 'Əməliyyat ID']);
    expect(all.rows).toHaveLength(4);
    expect(all.rows.reduce((sum, r) => sum + Math.round(Number(r['Məbləğ (AZN)']) * 100), 0)).toBe(0);

    const { sheet, rows } = await sheetOf(boss.token, 'ledger', { ownerType: 'CUSTOMER_ACCOUNT', ownerId: customer.accountId });
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r['Məbləğ (AZN)']).sort()).toEqual([-15.5, 15.5]);
    expect(new Set(rows.map((r) => r['Əməliyyat ID'])).size).toBe(1);
    const credit = rows.findIndex((r) => r['Məbləğ (AZN)'] === 15.5);
    expect(rows[credit]).toMatchObject({
      'Əməliyyat növü': 'Balans artırma',
      'Sahibin növü': 'Müştəri',
      'Sahib': 'Lalə Cəfərova',
      'Hesab': 'Balans',
      'Qalıq (AZN)': 15.5,
      'Qeyd': 'test funding',
    });
    expect(rows[1 - credit]).toMatchObject({ 'Sahibin növü': 'Platforma', 'Hesab': 'Xarici' });
    expect(cell(sheet, credit, 'Məbləğ (AZN)')).toMatchObject({ kind: 'number', format: '#,##0.00' });
    expect(String(rows[credit]!['Əməliyyat ID'])).toMatch(/^[0-9a-f-]{36}$/);

    const byKind = await sheetOf(boss.token, 'ledger', { kind: 'TIP' });
    expect(byKind.rows).toEqual([]);
  });

  it('payments: amounts, labels and times, without provider references or checkout links', async () => {
    const boss = await adminToken(t);
    const customer = await createCustomer(t, { firstName: 'Lalə', lastName: 'Cəfərova' });
    await t.prisma.paymentIntent.create({
      data: {
        purpose: 'WALLET_TOPUP',
        amount: 2500n,
        status: 'SUCCEEDED',
        payerUserId: customer.userId,
        walletAccountId: customer.walletAccountId,
        providerRef: 'provider-ref-LEAK',
        returnUrl: 'https://app.example/return?token=LEAK',
        idempotencyKey: 'idem-LEAK',
        createdAt: new Date('2026-11-05T10:00:00.000Z'),
        completedAt: new Date('2026-11-05T10:01:00.000Z'),
      },
    });
    await t.prisma.paymentIntent.create({
      data: { purpose: 'TIP', amount: 300n, status: 'FAILED', payerUserId: customer.userId, failureReason: 'card_declined', createdAt: new Date('2026-11-06T10:00:00.000Z') },
    });
    await t.prisma.paymentIntent.create({ data: { purpose: 'WALLET_TOPUP', amount: 900n, status: 'CREATED', payerUserId: customer.userId } });

    const all = await sheetOf(boss.token, 'payments');
    expect(all.sheet.name).toBe('Ödənişlər');
    expect(headers(all.sheet)).toEqual(['Tarix', 'Ödəyən', 'Təyinat', 'Məbləğ (AZN)', 'Valyuta', 'Status', 'Provayder', 'Tamamlanıb', 'Uğursuzluq səbəbi', 'Ödəniş ID']);
    expect(all.rows).toHaveLength(3);
    expect(allText(all.wb)).not.toContain('LEAK');
    expect(cellText(all.wb)).not.toMatch(/checkout|https?:/i);

    const paid = await sheetOf(boss.token, 'payments', { status: 'SUCCEEDED' });
    expect(paid.rows).toHaveLength(1);
    expect(paid.rows[0]).toMatchObject({
      'Ödəyən': 'Lalə Cəfərova',
      'Təyinat': 'Balans artırılması',
      'Məbləğ (AZN)': 25,
      'Valyuta': 'AZN',
      'Status': 'Ödənildi',
      'Provayder': 'fake',
      'Uğursuzluq səbəbi': null,
    });
    expect(clockOf(paid.rows[0]!['Tarix'])).toBe('2026-11-05 14:00:00');
    expect(clockOf(paid.rows[0]!['Tamamlanıb'])).toBe('2026-11-05 14:01:00');

    const tips = await sheetOf(boss.token, 'payments', { purpose: 'TIP' });
    expect(tips.rows).toHaveLength(1);
    expect(tips.rows[0]).toMatchObject({ 'Təyinat': 'Bəxşiş', 'Məbləğ (AZN)': 3, 'Status': 'Uğursuz', 'Uğursuzluq səbəbi': 'card_declined', 'Tamamlanıb': null });
  });

  it('payouts: recipient, period, amount and only the masked account number', async () => {
    const boss = await adminToken(t);
    const handyman = await createSoloHandyman(t, { firstName: 'Tural', lastName: 'Həsənov' });
    await t.prisma.payout.create({
      data: {
        ownerType: 'HANDYMAN',
        handymanId: handyman.handymanId,
        amount: 12_345n,
        periodStart: new Date('2026-11-02T05:00:00.000Z'),
        periodEnd: new Date('2026-11-09T05:00:00.000Z'),
        status: 'PAID',
        idempotencyKey: 'payout-test-1',
        methodSnapshot: { type: 'IBAN', maskedNumber: 'AZ** **** 4321', holderName: 'Tural Həsənov', updatedAt: '2026-11-01T00:00:00.000Z' },
        paidAt: new Date('2026-11-10T07:30:00.000Z'),
        createdAt: new Date('2026-11-09T05:00:00.000Z'),
      },
    });
    await t.prisma.payout.create({
      data: {
        ownerType: 'HANDYMAN',
        handymanId: handyman.handymanId,
        amount: 500n,
        periodStart: new Date('2026-11-09T05:00:00.000Z'),
        periodEnd: new Date('2026-11-16T05:00:00.000Z'),
        status: 'PENDING',
        idempotencyKey: 'payout-test-2',
      },
    });

    const all = await sheetOf(boss.token, 'payouts');
    expect(all.sheet.name).toBe('Köçürmələr');
    expect(headers(all.sheet)).toEqual([
      'Yaradılıb',
      'Alanın növü',
      'Alan',
      'Dövrün əvvəli',
      'Dövrün sonu',
      'Məbləğ (AZN)',
      'Status',
      'Köçürmə üsulu',
      'Hesab nömrəsi (gizlədilmiş)',
      'Hesab sahibi',
      'Ödənilib',
      'Uğursuzluq səbəbi',
      'Köçürmə ID',
    ]);
    expect(all.rows).toHaveLength(2);

    const paid = await sheetOf(boss.token, 'payouts', { status: 'PAID' });
    expect(paid.rows).toHaveLength(1);
    expect(paid.rows[0]).toMatchObject({
      'Alanın növü': 'Usta',
      'Alan': 'Tural Həsənov',
      'Məbləğ (AZN)': 123.45,
      'Status': 'Ödənildi',
      'Köçürmə üsulu': 'IBAN',
      'Hesab nömrəsi (gizlədilmiş)': 'AZ** **** 4321',
      'Hesab sahibi': 'Tural Həsənov',
    });
    expect(clockOf(paid.rows[0]!['Dövrün əvvəli'])).toBe('2026-11-02 09:00:00');
    expect(clockOf(paid.rows[0]!['Ödənilib'])).toBe('2026-11-10 11:30:00');
    const pending = await sheetOf(boss.token, 'payouts', { status: 'PENDING' });
    expect(pending.rows[0]).toMatchObject({ 'Məbləğ (AZN)': 5, 'Status': 'Gözləyir', 'Köçürmə üsulu': null, 'Hesab nömrəsi (gizlədilmiş)': null, 'Ödənilib': null });
  });

  it('projects and invoices: B2B rows with calendar dates, VAT and totals in AZN', async () => {
    const boss = await adminToken(t);
    const customer = await createCustomer(t, { type: 'COMPANY', companyName: 'Kontur MMC', voen: '1234567890' });
    const co = await projectCompany(t, { vatPayer: true, name: 'FixPro MMC', voen: '0987654321' });
    const project = await createProject(t, customer);
    await createProject(t, customer, { title: 'İkinci layihə' });
    const q = await quote(t, co.manager.token, project.id, { companyId: co.companyId, totalAmount: 333_333, workers: 1, days: 1 });
    await t.client(customer.token).call(api.projects.acceptQuote, { params: { id: project.id, quoteId: q.id } });
    const invoice = await t.client(co.manager.token).call(api.providerProjects.complete, { params: { id: project.id }, body: { companyId: co.companyId } });

    const projects = await sheetOf(boss.token, 'projects');
    expect(projects.sheet.name).toBe('Layihələr');
    expect(headers(projects.sheet)).toEqual(['№', 'Yaradılıb', 'Status', 'Müştəri', 'Kateqoriya', 'Usta sayı', 'Başlanğıc tarixi', 'Bitmə tarixi', 'Təklif sayı']);
    expect(projects.rows).toHaveLength(2);
    const listed = await t.client(boss.token).call(api.admin.projects, { query: { limit: 100 } });
    expect(projects.rows.map((r) => r['№'])).toEqual(listed.items.map((p) => p.number));
    const expected = listed.items.find((p) => p.id === project.id)!;
    const i = projects.rows.findIndex((r) => r['№'] === expected.number);
    expect(projects.rows[i]).toMatchObject({
      'Status': translate('az', `common.projectStatus.${expected.status}`),
      'Müştəri': expected.customerName,
      'Kateqoriya': expected.categoryName,
      'Usta sayı': 4,
      'Təklif sayı': 1,
    });
    expect(expected.status).toBe('INVOICED');
    expect(cell(projects.sheet, i, 'Başlanğıc tarixi')).toMatchObject({ kind: 'number', format: 'dd.mm.yyyy' });
    expect(clockOf(projects.rows[i]!['Başlanğıc tarixi'])).toBe(`${expected.dateFrom} 00:00:00`);
    expect(clockOf(projects.rows[i]!['Bitmə tarixi'])).toBe(`${expected.dateTo} 00:00:00`);
    const open = await sheetOf(boss.token, 'projects', { status: 'OPEN' });
    expect(open.rows).toHaveLength(1);
    expect(open.rows[0]).toMatchObject({ 'Status': 'Təkliflər toplanır', 'Təklif sayı': 0 });

    const invoices = await sheetOf(boss.token, 'invoices');
    expect(invoices.sheet.name).toBe('Hesab-fakturalar');
    expect(headers(invoices.sheet)).toEqual([
      'Hesab-faktura №',
      'Layihə №',
      'İcraçı növü',
      'İcraçı',
      'İcraçının VÖEN-i',
      'ƏDV ödəyicisi',
      'Müştəri',
      'Müştərinin VÖEN-i',
      'ƏDV-siz məbləğ (AZN)',
      'ƏDV, %',
      'ƏDV (AZN)',
      'Cəmi (AZN)',
      'Valyuta',
      'Status',
      'Göndərilib',
      'Ödənilib',
    ]);
    expect(invoices.rows).toEqual([
      {
        'Hesab-faktura №': invoice.number,
        'Layihə №': invoice.projectNumber,
        'İcraçı növü': 'Şirkət',
        'İcraçı': 'FixPro MMC',
        'İcraçının VÖEN-i': '0987654321',
        'ƏDV ödəyicisi': 'Bəli',
        'Müştəri': invoice.customer.name,
        'Müştərinin VÖEN-i': '1234567890',
        'ƏDV-siz məbləğ (AZN)': 3333.33,
        'ƏDV, %': 18,
        'ƏDV (AZN)': 600,
        'Cəmi (AZN)': 3933.33,
        'Valyuta': 'AZN',
        'Status': 'Göndərildi',
        'Göndərilib': expect.any(Number),
        'Ödənilib': null,
      },
    ]);
    expect(cell(invoices.sheet, 0, 'Hesab-faktura №')).toMatchObject({ kind: 'text', format: '@' });
    expect(cell(invoices.sheet, 0, 'İcraçının VÖEN-i')).toMatchObject({ kind: 'text', value: '0987654321' });
  });

  it('cases: type and status labels, the order number and the status / type filters', async () => {
    const operator = await adminToken(t, { role: 'OPERATOR' });
    const customer = await createCustomer(t, { firstName: 'Aysel', lastName: 'Quliyeva' });
    const handyman = await createSoloHandyman(t, { firstName: 'Tural', lastName: 'Həsənov' });
    const job = await createCompletedAssignment(t, {
      customer,
      handymanId: handyman.handymanId,
      acceptedByUserId: handyman.userId,
      paymentMethod: 'CARD',
      total: 4000,
      completedAt: new Date('2026-11-05T10:00:00.000Z'),
    });
    const request = await t.prisma.serviceRequest.findUniqueOrThrow({ where: { id: job.requestId } });
    await t.prisma.case.create({
      data: { type: 'REPORT', status: 'OPEN', assignmentId: job.id, openedByUserId: customer.userId, description: 'Usta gecikdi', createdAt: new Date('2026-11-06T06:00:00.000Z') },
    });
    await t.prisma.case.create({
      data: { type: 'GUARANTEE', status: 'RESOLVED', assignmentId: job.id, openedByUserId: customer.userId, description: 'Kran yenə axır', createdAt: new Date('2026-11-07T06:00:00.000Z') },
    });

    const all = await sheetOf(operator.token, 'cases');
    expect(all.sheet.name).toBe('Müraciətlər');
    expect(headers(all.sheet)).toEqual(['Tarix', 'Müraciət növü', 'Status', 'Sifariş №', 'Layihə №', 'Müştəri', 'Usta', 'Yenilənib']);
    expect(all.rows).toHaveLength(2);
    expectNoPhone(allText(all.wb), customer.phone);
    expectNoPhone(allText(all.wb), handyman.phone);

    const open = await sheetOf(operator.token, 'cases', { status: 'OPEN' });
    expect(open.rows).toHaveLength(1);
    expect(open.rows[0]).toMatchObject({
      'Müraciət növü': 'Şikayət',
      'Status': 'Açıq',
      'Sifariş №': request.number,
      'Layihə №': null,
      'Müştəri': 'Aysel Quliyeva',
      'Usta': 'Tural Həsənov',
    });
    expect(clockOf(open.rows[0]!['Tarix'])).toBe('2026-11-06 10:00:00');
    const guarantee = await sheetOf(operator.token, 'cases', { type: 'GUARANTEE' });
    expect(guarantee.rows.map((r) => [r['Müraciət növü'], r['Status']])).toEqual([['TezFiks Zəmanəti', 'Həll edildi']]);
  });

  it('categories: the whole tree with its names in three languages', async () => {
    const operator = await adminToken(t, { role: 'OPERATOR' });
    const listed = await t.client(operator.token).call(api.adminCategories.list);
    const { sheet, rows } = await sheetOf(operator.token, 'categories');
    expect(sheet.name).toBe('Kateqoriyalar');
    expect(headers(sheet)).toEqual([
      'Ad',
      'Ad (AZ)',
      'Ad (RU)',
      'Ad (EN)',
      'Slug',
      'Üst kateqoriya',
      'Bölmə',
      'Növ',
      'Sifariş axını',
      'Seçilmiş',
      'Təcili sifariş',
      'Sıra',
      'Aktiv',
      'Açar sözlər',
    ]);
    expect(listed.items.length).toBeGreaterThan(10);
    expect(rows.map((r) => r['Slug'])).toEqual(listed.items.map((c) => c.slug));
    const plumbing = listed.items.find((c) => c.slug === 'plumbing')!;
    const parent = listed.items.find((c) => c.id === plumbing.parentId);
    expect(rows.find((r) => r['Slug'] === 'plumbing')).toEqual({
      'Ad': plumbing.names.az,
      'Ad (AZ)': plumbing.names.az,
      'Ad (RU)': plumbing.names.ru,
      'Ad (EN)': plumbing.names.en,
      'Slug': 'plumbing',
      'Üst kateqoriya': parent?.name ?? null,
      'Bölmə': translate('az', `common.vertical.${plumbing.vertical}`),
      'Növ': plumbing.kind === 'SERVICE' ? 'Xidmət' : 'Qrup',
      'Sifariş axını': plumbing.flow === 'INSTANT' ? 'Dərhal sifariş' : 'Təklif əsasında (B2B)',
      'Seçilmiş': plumbing.featured ? 'Bəli' : 'Xeyr',
      'Təcili sifariş': plumbing.emergencyAllowed ? 'Bəli' : 'Xeyr',
      'Sıra': plumbing.sortOrder,
      'Aktiv': 'Bəli',
      'Açar sözlər': plumbing.keywords.length ? plumbing.keywords.join(', ') : null,
    });
    expect(rows.some((r) => r['Üst kateqoriya'] !== null)).toBe(true);
  });

  it('audit: who did what with the changes as JSON, secrets masked, and the entity filter', async () => {
    const boss = await adminToken(t);
    await t.app.get(AuditService).log({
      actorType: 'ADMIN',
      actorId: boss.adminId,
      action: 'user.block',
      entityType: 'User',
      entityId: 'user-1',
      before: { status: 'ACTIVE' },
      after: { status: 'BLOCKED', reason: 'Saxta sifarişlər', passwordHash: 'scrypt$LEAK', device: { pushToken: 'tok-LEAK' } },
      ip: '10.0.0.7',
    });

    const users = await sheetOf(boss.token, 'audit', { entityType: 'User' });
    expect(users.sheet.name).toBe('Audit');
    expect(headers(users.sheet)).toEqual(['Vaxt', 'İcraçının növü', 'İcraçı', 'Əməliyyat', 'Obyekt', 'Obyekt ID', 'Əvvəl', 'Sonra', 'IP']);
    expect(users.rows).toHaveLength(1);
    expect(users.rows[0]).toMatchObject({
      'İcraçının növü': 'Admin',
      'İcraçı': 'Test Admin',
      'Əməliyyat': 'user.block',
      'Obyekt': 'User',
      'Obyekt ID': 'user-1',
      'Əvvəl': '{"status":"ACTIVE"}',
      'IP': '10.0.0.7',
    });
    expect(JSON.parse(String(users.rows[0]!['Sonra']))).toEqual({ status: 'BLOCKED', reason: 'Saxta sifarişlər', passwordHash: '***', device: { pushToken: '***' } });
    expect(cell(users.sheet, 0, 'Vaxt')).toMatchObject({ kind: 'number', format: 'dd.mm.yyyy hh:mm' });
    expect(allText(users.wb)).not.toContain('LEAK');

    // The trail now also holds the download above: exports are themselves audited.
    const all = await sheetOf(boss.token, 'audit');
    expect(all.rows.map((r) => [r['Əməliyyat'], r['Obyekt'], r['Obyekt ID']])).toEqual([
      ['export.download', 'Export', 'audit'],
      ['user.block', 'User', 'user-1'],
    ]);
    expect(JSON.parse(String(all.rows[0]!['Sonra']))).toEqual({ kind: 'audit', format: 'xlsx', filters: { entityType: 'User' }, rows: 1, completed: true, locale: 'az' });
  });

  it('admins: accounts and roles, never a password or its hash', async () => {
    const boss = await adminToken(t, { email: 'boss@tezfiks.az' });
    await t.client(boss.token).call(api.admin.createAdmin, { body: { email: 'leyla@tezfiks.az', name: 'Leyla Əliyeva', password: PASSWORD } });

    const { sheet, rows, wb } = await sheetOf(boss.token, 'admins');
    expect(sheet.name).toBe('Adminlər');
    expect(headers(sheet)).toEqual(['Ad', 'E-poçt', 'Rol', 'Aktiv', 'Yaradılıb', 'Son giriş']);
    expect(rows.map((r) => [r['Ad'], r['E-poçt'], r['Rol'], r['Aktiv'], r['Son giriş']])).toEqual([
      ['Test Admin', 'boss@tezfiks.az', 'Admin', 'Bəli', null],
      ['Leyla Əliyeva', 'leyla@tezfiks.az', 'Operator', 'Bəli', null],
    ]);
    expect(allText(wb)).not.toContain('scrypt');
    expect(allText(wb)).not.toContain(PASSWORD);
  });
});
