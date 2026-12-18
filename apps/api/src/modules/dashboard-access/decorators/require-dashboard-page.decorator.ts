import { SetMetadata } from "@nestjs/common";

export const DASHBOARD_PAGE_METADATA = "dashboard_access_required_pages";

/**
 * Marks a controller/handler as owning one or more dashboard pages.
 *
 * Multiple keys are used for endpoints shared by sibling pages: access is
 * allowed when at least one applicable page for the caller's audience is
 * enabled. Keys that do not exist in the caller's audience catalog are ignored
 * so shared/public endpoints are never accidentally blocked.
 */
export const RequireDashboardPage = (...pageKeys: string[]) =>
  SetMetadata(DASHBOARD_PAGE_METADATA, pageKeys);
