// =============================================================================
// Business Owner Dashboard Layout
// Desktop sidebar, mobile drawer, bottom navigation and More sheet are all
// rendered from the shared dashboard-access catalog + access snapshot.
// Disabled entries stay visible and clickable; the route gate enforces access.
// =============================================================================

import { useEffect, useState } from "react";
import { Outlet, useLocation, Link, useNavigate } from "react-router-dom";
import { Store, LogOut, Menu } from "lucide-react";
import { getCatalog } from "@fundordonate/dashboard-access";
import { useBusinessProfile } from "@/services/business/hook";
import { TrialBanner } from "@/components/trial/TrialBanner";
import { useAuthStore } from "@/stores/auth.store";
import { WalletBalanceBadge } from "@/components/wallet/WalletBalanceBadge";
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

const BUSINESS_CATALOG = getCatalog("business");

export function BusinessOwnerLayout() {
  const access = useDashboardAccess();

  if (
    access.status !== "ready" ||
    access.surface !== "business" ||
    !access.snapshot
  ) {
    if (access.status === "error") {
      return (
        <DashboardAccessLoadError
          message={access.error}
          onRetry={() => void access.refresh()}
        />
      );
    }
    return <DashboardShellSkeleton />;
  }

  return <BusinessOwnerShell />;
}

function BusinessOwnerShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const { snapshot, refresh, error } = useDashboardAccess();
  const { data: profile, error: profileError } = useBusinessProfile();
  const profileStatus =
    (profileError as { response?: { status?: number }; status?: number })?.response
      ?.status ?? (profileError as { status?: number })?.status;
  const isMissingProfile = profileStatus === 404;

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

  const navProps = {
    catalog: BUSINESS_CATALOG,
    states: snapshot.states,
    currentPath: location.pathname,
    onNavigate: (href: string) => navigate(href),
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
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
            <Link to="/" className="text-lg font-bold text-primary-600 hover:text-primary-700">
              FundorDonate
            </Link>
            <span className="hidden sm:inline-block rounded-md bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-700">
              Business Portal
            </span>
            {profile?.name && (
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                <Store className="h-3 w-3 text-gray-500" />
                {profile.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <WalletBalanceBadge />

            <div className="hidden sm:flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700">
                {user?.firstName?.[0] || user?.email?.[0]?.toUpperCase() || "B"}
              </div>
              <span className="text-xs font-medium text-gray-700 max-w-[120px] truncate">
                {user?.firstName || user?.email?.split("@")[0] || "Account"}
              </span>
            </div>

            <button
              onClick={() => logout()}
              className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-[calc(100vh-4rem)]">
        {/* Desktop Sidebar */}
        <aside className="w-64 border-r bg-white hidden lg:flex lg:flex-col shrink-0 sticky top-16 h-[calc(100vh-4rem)] self-start z-20">
          <SidebarNavigation
            {...navProps}
            title="Business Dashboard"
            headerIcon={<Store className="h-5 w-5 text-primary-600" />}
            footer={
              <div className="border-t border-gray-200 p-3 bg-gray-50/50 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-bold text-primary-700">
                    {user?.firstName?.[0] || user?.email?.[0]?.toUpperCase() || "B"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-gray-900 truncate">
                      {user?.firstName ? `${user.firstName} ${user.lastName || ""}` : "Business Owner"}
                    </p>
                    <p className="text-[11px] text-gray-500 truncate">{user?.email}</p>
                  </div>
                  <button
                    onClick={() => logout()}
                    title="Log out"
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              </div>
            }
          />
        </aside>

        {/* Main Content */}
        <main className="flex-1 pb-20 lg:pb-6 bg-gray-50 overflow-auto">
          <div className="p-4 lg:p-6">
            {location.pathname !== "/dashboard/plan" && <TrialBanner />}
            {isMissingProfile && (
              <div className="mb-6 rounded-2xl border-2 border-primary-500 bg-white p-5 shadow-sm">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
                      <Store className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-gray-900">
                        Business Profile Incomplete
                      </h3>
                      <p className="text-xs text-gray-600 mt-0.5">
                        Please finish your business onboarding to create campaigns, view settings, and unlock full dashboard features.
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/dashboard/onboarding"
                    className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary-700 transition-colors"
                  >
                    Complete Onboarding →
                  </Link>
                </div>
              </div>
            )}
            <DashboardOutletGate dashboardHref="/dashboard">
              <Outlet />
            </DashboardOutletGate>
          </div>
        </main>
      </div>

      <MobileNavDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        {...navProps}
        title="Business Dashboard"
      />

      {/* Mobile Bottom Navigation + More sheet */}
      <div className="lg:hidden">
        <BottomNavigation {...navProps} />
      </div>
    </div>
  );
}
