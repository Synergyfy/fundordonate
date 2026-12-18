import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { AlertTriangle, RefreshCw } from "lucide-react";
import {
  dashboardHomeForAudience,
  type Audience,
} from "@fundordonate/dashboard-access";
import { RouteUnavailable as _RouteUnavailable } from "./RouteUnavailable";
import { useDashboardAccess } from "@/hooks/useDashboardAccess";
import { AccessDenied } from "./AccessDenied";
import { RouteUnavailable } from "./RouteUnavailable";

/** Fail-closed loading skeleton for the dashboard shell. */
export function DashboardShellSkeleton({ mobile = false }: { mobile?: boolean }) {
  return (
    <div className="min-h-screen bg-gray-50" data-testid="dashboard-access-loading">
      <div className="sticky top-0 z-30 h-16 border-b border-gray-200 bg-white">
        <div className="flex h-full items-center justify-between px-4 sm:px-6">
          <div className="h-5 w-36 animate-pulse rounded bg-gray-200" />
          <div className="h-8 w-24 animate-pulse rounded-lg bg-gray-200" />
        </div>
      </div>
      <div className="flex">
        {!mobile && (
          <aside className="hidden w-64 shrink-0 border-r border-gray-200 bg-white p-4 lg:block">
            <div className="mb-5 h-4 w-32 animate-pulse rounded bg-gray-200" />
            <div className="space-y-2">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-9 animate-pulse rounded-lg bg-gray-100" />
              ))}
            </div>
          </aside>
        )}
        <main className="flex-1 p-4 lg:p-6">
          <div className="space-y-4 animate-pulse">
            <div className="h-28 rounded-xl bg-gray-200" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 rounded-xl bg-gray-200" />
              ))}
            </div>
            <div className="h-64 rounded-xl bg-gray-200" />
          </div>
        </main>
      </div>
    </div>
  );
}

/** Fail-closed error screen with retry when the access snapshot cannot load. */
export function DashboardAccessLoadError({
  message,
  onRetry,
  retrying,
}: {
  message?: string | null;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-gray-50 px-4"
      data-testid="dashboard-access-error"
    >
      <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50">
          <AlertTriangle className="h-7 w-7 text-red-600" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-gray-900">
          We couldn't load your dashboard access
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          For security, dashboard pages stay locked until access settings can be
          verified. {message ? `(${message})` : "Please try again."}
        </p>
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {retrying ? "Retrying..." : "Try again"}
        </button>
      </div>
    </div>
  );
}

/**
 * Route gate rendered inside the dashboard shell. Never mounts children when
 * the current route is denied or unmapped.
 */
export function DashboardOutletGate({
  children,
  dashboardHref,
}: {
  children: ReactNode;
  dashboardHref?: string;
}) {
  const location = useLocation();
  const { surface, getRouteGate } = useDashboardAccess();
  const gate = getRouteGate(location.pathname);
  const home =
    dashboardHref ?? (surface ? dashboardHomeForAudience(surface) : "/");

  if (gate.status === "denied") {
    return <AccessDenied pageLabel={gate.pageLabel} dashboardHref={home} />;
  }
  if (gate.status === "unmapped") {
    return <RouteUnavailable dashboardHref={home} />;
  }
  if (gate.status === "loading") {
    return null;
  }
  return <>{children}</>;
}

/**
 * Page-level gate for dashboard routes that live outside the main portal
 * layout (e.g. /dashboard/onboarding). Ensures no page mounts before access
 * state is ready.
 */
export function DashboardPageGate({
  audience,
  children,
}: {
  audience: Audience;
  children: ReactNode;
}) {
  const { status, surface, error, refresh } = useDashboardAccess();
  const home = dashboardHomeForAudience(audience);

  if (status === "error") {
    return (
      <DashboardAccessLoadError
        message={error}
        onRetry={() => void refresh()}
      />
    );
  }
  if (status !== "ready" || !surface) {
    return <DashboardShellSkeleton />;
  }
  if (surface !== audience) {
    return (
      <div className="min-h-screen bg-gray-50">
        <_RouteUnavailable dashboardHref={dashboardHomeForAudience(surface)} />
      </div>
    );
  }
  return <DashboardOutletGate dashboardHref={home}>{children}</DashboardOutletGate>;
}
