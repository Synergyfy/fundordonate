import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  evaluatePageDecision,
  getPageLabel,
  pageExistsInAudience,
  resolveAudienceForUser,
  statesToMap,
  type Audience,
} from "@fundordonate/dashboard-access";
import type { AuthenticatedUser } from "@/auth/types/jwt-payload";
import { DASHBOARD_PAGE_METADATA } from "../decorators/require-dashboard-page.decorator";
import { DashboardAccessService } from "../services/dashboard-access.service";

@Injectable()
export class DashboardAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly dashboardAccess: DashboardAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredKeys = this.reflector.getAllAndOverride<string[]>(
      DASHBOARD_PAGE_METADATA,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredKeys?.length) return true;

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
    }>();
    const user = request.user;

    // Guard ordering guarantees JwtAuthGuard has run first. Keep this explicit
    // so a mis-ordered route still fails closed for unauthenticated callers.
    if (!user) {
      throw new UnauthorizedException("Authentication required");
    }

    const audienceResolution = resolveAudienceForUser(user);
    // Admin pages are never controlled by audience gates.
    if (audienceResolution === "admin") return true;
    // Unsupported roles have no dashboard catalog; normal role/ownership guards
    // still apply to the endpoint.
    if (!audienceResolution) return true;

    const audience: Audience = audienceResolution;
    const applicableKeys = requiredKeys.filter((key) =>
      pageExistsInAudience(audience, key),
    );
    // If the key does not exist for this audience, skip the page gate. This is
    // critical for endpoints shared between audiences/public flows.
    if (applicableKeys.length === 0) return true;

    const snapshot = await this.dashboardAccess.getCachedSnapshot();
    const states = statesToMap(snapshot.statesByAudience[audience]);

    const decisions = applicableKeys.map((key) => ({
      key,
      decision: evaluatePageDecision(audience, key, states),
    }));
    if (decisions.some((entry) => entry.decision.allowed)) return true;

    const primary = decisions[0]!;
    const label = getPageLabel(audience, primary.key) ?? primary.key;
    throw new ForbiddenException({
      statusCode: 403,
      error: "Forbidden",
      code: "DASHBOARD_PAGE_DISABLED",
      message: `${label} is currently unavailable for your account. Please contact your account manager for assistance.`,
      details: {
        pageKey: primary.key,
        pageKeys: applicableKeys,
        surface: audience,
      },
    });
  }
}
