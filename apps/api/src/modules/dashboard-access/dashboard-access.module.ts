import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PrismaModule } from "@/prisma/prisma.module";
import { AdminGuard } from "@/modules/admin/guards/admin.guard";
import { DashboardAccessController } from "./controllers/dashboard-access.controller";
import { AdminDashboardAccessController } from "./controllers/admin-dashboard-access.controller";
import { DashboardAccessGuard } from "./guards/dashboard-access.guard";
import { DashboardAccessService } from "./services/dashboard-access.service";

@Global()
@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [DashboardAccessController, AdminDashboardAccessController],
  providers: [DashboardAccessService, DashboardAccessGuard, AdminGuard],
  exports: [DashboardAccessService, DashboardAccessGuard],
})
export class DashboardAccessModule {}
