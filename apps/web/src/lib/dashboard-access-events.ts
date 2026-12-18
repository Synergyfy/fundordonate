export const DASHBOARD_ACCESS_DENIED_EVENT = "fd:dashboard-access-denied";

export interface DashboardAccessDeniedDetail {
  pageKey: string;
  pageKeys?: string[];
}

export function dispatchDashboardAccessDenied(detail: DashboardAccessDeniedDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<DashboardAccessDeniedDetail>(DASHBOARD_ACCESS_DENIED_EVENT, {
      detail,
    }),
  );
}

export interface DashboardAccessDeniedErrorLike {
  response?: {
    status?: number;
    data?: {
      code?: string;
      details?: {
        pageKey?: unknown;
        pageKeys?: unknown;
      };
    };
  };
}

/** Extracts the page key(s) from a typed navigation-disabled 403, if any. */
export function parseDashboardAccessDenied(
  error: unknown,
): DashboardAccessDeniedDetail | null {
  const candidate = error as DashboardAccessDeniedErrorLike | null;
  if (candidate?.response?.status !== 403) return null;
  const data = candidate.response.data;
  if (!data || data.code !== "DASHBOARD_PAGE_DISABLED") return null;
  const pageKey = data.details?.pageKey;
  if (typeof pageKey !== "string" || !pageKey) return null;
  const rawKeys = data.details?.pageKeys;
  const pageKeys = Array.isArray(rawKeys)
    ? rawKeys.filter((key): key is string => typeof key === "string")
    : [pageKey];
  return { pageKey, pageKeys: pageKeys.length > 0 ? pageKeys : [pageKey] };
}
