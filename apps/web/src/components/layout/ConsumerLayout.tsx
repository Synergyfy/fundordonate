// =============================================================================
// Consumer Dashboard Layout
// Desktop rail, mobile drawer and bottom navigation are rendered from the
// shared dashboard-access catalog + access snapshot. Disabled entries remain
// visible and clickable; the route gate enforces access.
// =============================================================================

import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LogOut, Menu } from "lucide-react";
import { getCatalog } from "@fundordonate/dashboard-access";
import { useUnreadNotifications } from "@/hooks/useUnreadNotifications";
import { syncUnreadBadge } from "@/services/consumer";
import { TrialBanner } from "@/components/trial/TrialBanner";
import { useAuthStore } from "@/stores/auth.store";
import { useDashboardAccess } from "@/hooks/useDashboardAccess";
import {
  DashboardAccessLoadError,
  DashboardOutletGate,
  DashboardShellSkeleton,
} from "@/components/dashboard-access/DashboardAccessUi";
import {
  BottomNavigation,
  MobileNavDrawer,
  SidebarNavigation,
} from "@/components/dashboard-access/DashboardNavigation";

const CONSUMER_CATALOG = getCatalog("consumer");

export function ConsumerLayout() {
  const access = useDashboardAccess();

  if (
    access.status !== "ready" ||
    access.surface !== "consumer" ||
    !access.snapshot
  ) {
    if (access.status === "error") {
      return (
        <DashboardAccessLoadError
          message={access.error}
          onRetry={() => void access.refresh()}
          retrying={false}
        />
      );
    }
    return <DashboardShellSkeleton mobile />;
  }

  return <ConsumerShell />;
}

function ConsumerShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const { snapshot, error, refresh } = useDashboardAccess();
  const { unread } = useUnreadNotifications();

  useEffect(() => {
    syncUnreadBadge();
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  if (!snapshot) {
    return (
      <DashboardAccessLoadError
        message={error}
        onRetry={() => void refresh()}
      />
    );
  }

  const displayName =
    user?.firstName ||
    user?.username?.split("@")[0] ||
    user?.email?.split("@")[0] ||
    "Account";
  const initial = (
    user?.firstName?.[0] ||
    user?.username?.[0] ||
    user?.email?.[0] ||
    "C"
  ).toUpperCase();

  const navProps = {
    catalog: CONSUMER_CATALOG,
    states: snapshot.states,
    currentPath: location.pathname,
    onNavigate: (href: string) => navigate(href),
  };

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 h-16 border-b border-gray-200 bg-white">
        <div className="flex h-full items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 lg:hidden"
              aria-label="Open navigation menu"
              data-testid="dashboard-open-drawer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <Link to="/consumer" className="text-lg font-bold text-primary-600 hover:text-primary-700">
              FundorDonate
            </Link>
            <span className="hidden sm:inline-block rounded-md bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700">
              Consumer Portal
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 relative">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700">
                {initial}
              </div>
              <span className="text-xs font-medium text-gray-700 max-w-[120px] truncate">
                {displayName}
              </span>
              {unread > 0 && (
                <span
                  className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-red-500 px-0.5 text-[8px] font-bold leading-none text-white"
                  aria-label={`${unread} unread notifications`}
                >
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </div>

            <button
              onClick={() => void logout()}
              className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Desktop compact rail — same five areas as the bottom nav */}
        <aside className="hidden w-60 shrink-0 border-r border-gray-200 bg-white lg:block sticky top-16 h-[calc(100vh-4rem)] self-start overflow-y-auto">
          <SidebarNavigation {...navProps} title="Consumer Dashboard" />
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-auto bg-gray-50 pb-24 lg:pb-6">
          <div className="p-4 lg:p-6">
            <TrialBanner />
            <DashboardOutletGate dashboardHref="/consumer">
              <Outlet />
            </DashboardOutletGate>
          </div>
        </main>
      </div>

      <MobileNavDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        {...navProps}
        title="Consumer Dashboard"
      />

      {/* Mobile Bottom Navigation */}
      <div className="lg:hidden">
        <BottomNavigation {...navProps} />
      </div>
    </div>
  );
}
