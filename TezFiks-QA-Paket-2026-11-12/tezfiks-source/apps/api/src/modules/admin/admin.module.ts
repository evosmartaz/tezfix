import { Module } from '@nestjs/common';
import { AssignmentsModule } from '../assignments/assignments.module';
import { CategoriesModule } from '../categories/categories.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { RequestsModule } from '../requests/requests.module';
import { WalletModule } from '../wallet/wallet.module';
import { AdminController } from './admin.controller';
import { AdminUsersService } from './admin-users.service';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminRequestsService } from './admin-requests.service';
import { AdminCustomersService } from './admin-customers.service';
import { AdminSettingsService } from './admin-settings.service';
import { AdminAuditService } from './admin-audit.service';
import { CasesModule } from '../cases/cases.module';
import { KycModule } from '../kyc/kyc.module';
import { PaymentsModule } from '../payments/payments.module';
import { PayoutsModule } from '../payouts/payouts.module';
import { ProjectsModule } from '../projects/projects.module';
import { AdminExportsController } from './exports/admin-exports.controller';
import { AdminExportsService } from './exports/admin-exports.service';

/**
 * Lane B5: /admin endpoints not owned by other lanes (me, dashboard, requests + force-cancel, customers, settings, admins,
 * audit, live map) and the Excel exports of every admin list (`exports/`). Categories, providers, money, cases, projects and
 * demo admin endpoints live in their own modules.
 */
@Module({
  imports: [
    AssignmentsModule,
    CasesModule,
    CategoriesModule,
    KycModule,
    PaymentsModule,
    PayoutsModule,
    ProjectsModule,
    RealtimeModule,
    RequestsModule,
    WalletModule,
  ],
  controllers: [AdminController, AdminExportsController],
  providers: [
    AdminUsersService,
    AdminDashboardService,
    AdminRequestsService,
    AdminCustomersService,
    AdminSettingsService,
    AdminAuditService,
    AdminExportsService,
  ],
  exports: [AdminUsersService, AdminRequestsService],
})
export class AdminModule {}
