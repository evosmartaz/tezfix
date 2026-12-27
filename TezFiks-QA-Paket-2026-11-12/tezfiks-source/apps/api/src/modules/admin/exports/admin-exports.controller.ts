import { Controller, Logger, Res } from '@nestjs/common';
import type { Response } from 'express';
import { XLSX_CONTENT_TYPE, api, type AdminExportKind, type Locale } from '@tezfiks/shared';
import { Route } from '../../../common/http/route.decorator';
import { Input, type RouteInput } from '../../../common/http/input.decorator';
import { ClientIp, CurrentAdmin, ReqLocale } from '../../../common/auth/current.decorators';
import type { AdminPrincipal } from '../../../common/auth/types';
import { AdminExportsService, type ExportFilters } from './admin-exports.service';
import type { XlsxSink } from './xlsx-writer';

/** Writes to the HTTP response and waits for the client when its buffer is full; rejects once the client is gone. */
function responseSink(res: Response): XlsxSink {
  return {
    write(chunk: Buffer): Promise<void> {
      if (res.destroyed || res.writableEnded) return Promise.reject(new Error('EXPORT_CLIENT_GONE'));
      if (res.write(chunk)) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const settle = (done: () => void) => () => {
          res.off('drain', onDrain);
          res.off('close', onGone);
          res.off('error', onGone);
          done();
        };
        const onDrain = settle(resolve);
        const onGone = settle(() => reject(new Error('EXPORT_CLIENT_GONE')));
        res.once('drain', onDrain);
        res.once('close', onGone);
        res.once('error', onGone);
      });
    },
  };
}

/** Excel downloads of the admin lists. One route per list, each with that list's filters. */
@Controller()
export class AdminExportsController {
  private readonly log = new Logger('AdminExports');

  constructor(private readonly exports: AdminExportsService) {}

  @Route(api.adminExports.requests)
  requests(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.requests>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('requests', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.assignments)
  assignments(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.assignments>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('assignments', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.handymen)
  handymen(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.handymen>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('handymen', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.companies)
  companies(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.companies>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('companies', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.customers)
  customers(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.customers>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('customers', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.ledger)
  ledger(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.ledger>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('ledger', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.payments)
  payments(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.payments>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('payments', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.payouts)
  payouts(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.payouts>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('payouts', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.invoices)
  invoices(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.invoices>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('invoices', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.cases)
  cases(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.cases>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('cases', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.projects)
  projects(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.projects>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('projects', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.categories)
  categories(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.categories>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('categories', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.audit)
  audit(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.audit>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('audit', admin, input.query, locale, ip, res);
  }

  @Route(api.adminExports.admins)
  admins(@CurrentAdmin() admin: AdminPrincipal, @Input() input: RouteInput<typeof api.adminExports.admins>, @ReqLocale() locale: Locale, @ClientIp() ip: string | null, @Res() res: Response) {
    return this.send('admins', admin, input.query, locale, ip, res);
  }

  private async send<K extends AdminExportKind>(
    kind: K,
    admin: AdminPrincipal,
    filters: ExportFilters[K],
    locale: Locale,
    ip: string | null,
    res: Response,
  ): Promise<void> {
    // Refusals (role, filters) throw here, before any header is sent, and go out as ordinary JSON errors.
    const job = await this.exports.open(kind, admin, filters, locale);
    res.status(200);
    res.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    res.setHeader('Content-Disposition', job.disposition);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      await this.exports.stream(job, responseSink(res), { adminId: admin.adminId, ip });
      res.end();
    } catch (e) {
      // The status line is already out, so the only honest signal left is a broken download: the file has no zip
      // directory yet and will not open.
      if (!res.destroyed) {
        this.log.error(`Export ${kind} failed mid-stream: ${e instanceof Error ? e.message : String(e)}`);
        res.destroy();
      }
    }
  }
}
