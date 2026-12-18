import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "@/auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "@/auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "@/auth/types/jwt-payload";
import { VerifyPreviewTokenDto } from "../dto/dashboard-access.dto";
import { DashboardAccessService } from "../services/dashboard-access.service";

@ApiTags("Dashboard Access")
@Controller("dashboard-access")
export class DashboardAccessController {
  constructor(private readonly dashboardAccess: DashboardAccessService) {}

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Resolved dashboard access snapshot for the caller's audience",
    description:
      "Audience is derived from the authenticated account role/userType on the server. Unsupported roles are rejected.",
  })
  @ApiResponse({ status: 200, description: "Audience dashboard access snapshot" })
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardAccess.getMemberSnapshot(user);
  }

  @Post("preview/verify")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Verify a preview-scoped token (public)",
    description:
      "Verifies only short-lived preview tokens signed with the derived preview secret. Normal API access tokens are rejected.",
  })
  @ApiResponse({ status: 200, description: "Preview token is valid" })
  async verifyPreview(@Body() dto: VerifyPreviewTokenDto) {
    return this.dashboardAccess.verifyPreviewToken(dto.token);
  }
}
