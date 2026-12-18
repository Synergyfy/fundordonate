import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "@/auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "@/auth/types/jwt-payload";
import { AdminGuard } from "@/modules/admin/guards/admin.guard";
import {
  DashboardAccessAuditQueryDto,
  PreviewDashboardAccessDto,
  SaveDashboardAccessDto,
} from "../dto/dashboard-access.dto";
import { DashboardAccessService } from "../services/dashboard-access.service";

@ApiTags("Admin Dashboard Access")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller("admin/dashboard-access")
export class AdminDashboardAccessController {
  constructor(private readonly dashboardAccess: DashboardAccessService) {}

  @Get()
  @ApiOperation({
    summary: "Fresh committed dashboard access snapshot for the admin editor",
  })
  @ApiResponse({ status: 200, description: "Fresh snapshot for both audiences" })
  async getSnapshot() {
    return this.dashboardAccess.getAdminSnapshot();
  }

  @Post("preview")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Validate proposed changes and compute effective impact without mutating",
  })
  async preview(@Body() dto: PreviewDashboardAccessDto) {
    return this.dashboardAccess.preview(dto.changes);
  }

  @Put()
  @ApiOperation({
    summary: "Atomically save dashboard access changes with optimistic concurrency",
  })
  async save(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveDashboardAccessDto,
  ) {
    return this.dashboardAccess.save(user, {
      expectedVersion: dto.expectedVersion,
      catalogVersion: dto.catalogVersion,
      changes: dto.changes,
    });
  }

  @Get("audit")
  @ApiOperation({ summary: "Paginated recent dashboard access changes" })
  async audit(@Query() query: DashboardAccessAuditQueryDto) {
    return this.dashboardAccess.getAudit(query);
  }

  @Post("preview-token")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Mint a short-lived preview-scoped signed token",
  })
  async previewToken(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardAccess.mintPreviewToken(user);
  }
}
