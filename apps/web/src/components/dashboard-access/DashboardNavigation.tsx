import { useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Compass,
  CreditCard,
  Crown,
  Ellipsis,
  Gift,
  Heart,
  HelpCircle,
  Home,
  LayoutGrid,
  Lock,
  Medal,
  Settings,
  Store,
  Target,
  TrendingUp,
  User,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  buildNavigationTree,
  findNavPage,
  normalizePathname,
  type AudienceCatalog,
  type DashboardAccessState,
  type NavPageNode,
  type NavSectionNode,
} from "@fundordonate/dashboard-access";

const ICONS: Record<string, LucideIcon> = {
  home: Home,
  target: Target,
  "layout-grid": LayoutGrid,
  "trending-up": TrendingUp,
  heart: Heart,
  "bar-chart": BarChart3,
  award: Award,
  "credit-card": CreditCard,
  store: Store,
  settings: Settings,
  compass: Compass,
  gift: Gift,
  activity: Activity,
  user: User,
  crown: Crown,
  medal: Medal,
  bell: Bell,
  help: HelpCircle,
};

export function resolveNavIcon(iconKey: string): LucideIcon {
  return ICONS[iconKey] ?? LayoutGrid;
}

export function isNavHrefActive(href: string, pathname: string): boolean {
  const target = normalizePathname(href);
  const current = normalizePathname(pathname);
  if (target === "/dashboard" || target === "/consumer") return current === target;
  return current === target || current.startsWith(`${target}/`);
}

export interface DashboardNavProps {
  catalog: AudienceCatalog;
  states: DashboardAccessState[];
  currentPath: string;
  onNavigate: (href: string) => void;
}

interface NavLinkItemProps {
  page: NavPageNode;
  currentPath: string;
  onNavigate: (href: string) => void;
  variant: "sidebar" | "mobile-sheet" | "tab";
  showUnavailableBadge?: boolean;
}

function NavPageAnchor({
  page,
  currentPath,
  onNavigate,
  variant,
  showUnavailableBadge = true,
}: NavLinkItemProps) {
  const Icon = resolveNavIcon(page.icon);
  const active = isNavHrefActive(page.href, currentPath);
  const unavailable = !page.allowed;

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(page.href);
  };

  if (variant === "tab") {
    return (
      <a
        href={page.href}
        onClick={handleClick}
        data-nav-key={page.key}
        data-access-allowed={page.allowed ? "true" : "false"}
        aria-current={active ? "page" : undefined}
        className="flex min-w-[56px] flex-col items-center gap-0.5 px-2 py-2 text-center"
      >
        <span className="relative">
          <Icon
            className={`h-5 w-5 transition-colors ${
              active ? "text-primary-600" : unavailable ? "text-gray-300" : "text-gray-400"
            }`}
            aria-hidden="true"
          />
          {unavailable && showUnavailableBadge && (
            <Lock
              className="absolute -right-1.5 -top-1 h-3 w-3 text-amber-500"
              aria-hidden="true"
            />
          )}
        </span>
        <span
          className={`text-[10px] font-medium transition-colors ${
            active ? "text-primary-600" : unavailable ? "text-gray-400" : "text-gray-500"
          }`}
        >
          {page.label}
        </span>
      </a>
    );
  }

  if (variant === "mobile-sheet") {
    return (
      <a
        href={page.href}
        onClick={handleClick}
        data-nav-key={page.key}
        data-access-allowed={page.allowed ? "true" : "false"}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-2.5 rounded-xl border px-3 py-3 text-sm font-medium transition-colors ${
          active
            ? "border-primary-200 bg-primary-50 text-primary-700"
            : unavailable
              ? "border-gray-200 bg-gray-50/60 text-gray-400"
              : "border-gray-200 text-gray-700 hover:bg-gray-50"
        }`}
      >
        <Icon
          className={`h-4 w-4 ${
            active ? "text-primary-600" : unavailable ? "text-gray-300" : "text-gray-400"
          }`}
          aria-hidden="true"
        />
        <span className="flex-1">{page.label}</span>
        {unavailable && showUnavailableBadge && (
          <Lock className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
        )}
      </a>
    );
  }

  return (
    <a
      href={page.href}
      onClick={handleClick}
      data-nav-key={page.key}
      data-access-allowed={page.allowed ? "true" : "false"}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
        active
          ? "bg-primary-50 text-primary-700"
          : unavailable
            ? "text-gray-400 hover:bg-gray-50 hover:text-gray-500"
            : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
      }`}
    >
      <Icon
        className={`h-4 w-4 ${active ? "text-primary-600" : unavailable ? "text-gray-300" : "text-gray-400"}`}
        aria-hidden="true"
      />
      <span className="flex-1">{page.label}</span>
      {unavailable && showUnavailableBadge && (
        <Lock className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
      )}
    </a>
  );
}

/**
 * Pure presentational sidebar nav. Accepts catalog/access state/current path/
 * onNavigate so the user portal and admin preview render the exact same nav.
 * Disabled entries are always kept visible and clickable.
 */
export function SidebarNavigation({
  catalog,
  states,
  currentPath,
  onNavigate,
  title,
  headerIcon,
  footer,
  testId = "dashboard-sidebar-nav",
}: DashboardNavProps & {
  title?: string;
  headerIcon?: ReactNode;
  footer?: ReactNode;
  testId?: string;
}) {
  const sections: NavSectionNode[] = useMemo(
    () => buildNavigationTree(catalog.audience, states),
    [catalog.audience, states],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        {title && (
          <div className="border-b p-4">
            <div className="flex items-center gap-2">
              {headerIcon}
              <span className="text-sm font-bold text-gray-900">{title}</span>
            </div>
          </div>
        )}
        <nav className="space-y-4 p-3" data-testid={testId} aria-label={`${catalog.label} dashboard navigation`}>
          {sections.map((section) => (
            <div
              key={section.key}
              data-nav-section={section.key}
              data-access-allowed={section.allowed ? "true" : "false"}
            >
              <div className="mb-1 flex items-center gap-1.5 px-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  {section.label}
                </p>
                {!section.allowed && (
                  <span title="Section unavailable">
                    <Lock className="h-3 w-3 text-amber-500" aria-hidden="true" />
                  </span>
                )}
              </div>
              <div className="space-y-1">
                {section.pages.map((page) => (
                  <NavPageAnchor
                    key={page.key}
                    page={page}
                    currentPath={currentPath}
                    onNavigate={onNavigate}
                    variant="sidebar"
                  />
                ))}
              </div>
            </div>
          ))}
        </nav>
      </div>
      {footer}
    </div>
  );
}

/** Mobile slide-over drawer reusing the same presentational sidebar nav. */
export function MobileNavDrawer({
  open,
  onClose,
  ...navProps
}: DashboardNavProps & {
  open: boolean;
  onClose: () => void;
  title?: string;
  headerIcon?: ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-gray-900/40 lg:hidden"
        onClick={onClose}
        aria-hidden="true"
        data-testid="dashboard-drawer-overlay"
      />
      <aside
        className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-white shadow-2xl lg:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Dashboard navigation"
        data-testid="dashboard-mobile-drawer"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <span className="text-sm font-bold text-gray-900">
            {navProps.title ?? "Menu"}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="h-[calc(100%-3.25rem)]">
          <SidebarNavigation
            {...navProps}
            testId="dashboard-drawer-nav"
          />
        </div>
      </aside>
    </>
  );
}

/**
 * Pure presentational bottom navigation + More sheet. Disabled tabs/items
 * remain visible and clickable; clicking navigates to the route gate.
 */
export function BottomNavigation({
  catalog,
  states,
  currentPath,
  onNavigate,
}: DashboardNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const sections = useMemo(
    () => buildNavigationTree(catalog.audience, states),
    [catalog.audience, states],
  );

  const tabs = catalog.bottomNavKeys
    .map((key) => findNavPage(sections, key)?.page)
    .filter((page): page is NavPageNode => Boolean(page));

  const allTopLevel = sections.flatMap((section) => section.pages);
  const tabKeys = new Set(catalog.bottomNavKeys);
  const morePages = allTopLevel.filter((page) => !tabKeys.has(page.key));

  const handleNavigate = (href: string) => {
    setMoreOpen(false);
    onNavigate(href);
  };

  return (
    <>
      {moreOpen && catalog.moreSheet && (
        <>
          <div
            className="fixed inset-0 z-40 bg-gray-900/40"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
            data-testid="dashboard-more-overlay"
          />
          <div
            role="menu"
            aria-label="More pages"
            className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl border-t border-gray-200 bg-white p-4 pb-6 shadow-2xl safe-area-bottom"
            data-testid="dashboard-more-sheet"
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-bold text-gray-900">More</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close more menu"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <nav className="grid grid-cols-2 gap-2">
              {morePages.map((page) => (
                <NavPageAnchor
                  key={page.key}
                  page={page}
                  currentPath={currentPath}
                  onNavigate={handleNavigate}
                  variant="mobile-sheet"
                />
              ))}
            </nav>
          </div>
        </>
      )}

      <nav
        className="safe-area-bottom fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white"
        data-testid="dashboard-bottom-nav"
        aria-label={`${catalog.label} bottom navigation`}
      >
        <div className="flex items-center justify-around px-2 py-1">
          {tabs.map((page) => (
            <NavPageAnchor
              key={page.key}
              page={page}
              currentPath={currentPath}
              onNavigate={handleNavigate}
              variant="tab"
            />
          ))}
          {catalog.moreSheet && (
            <button
              type="button"
              onClick={() => setMoreOpen((value) => !value)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              data-testid="dashboard-more-button"
              className="flex min-w-[56px] flex-col items-center gap-0.5 px-2 py-2"
            >
              <Ellipsis
                className={`h-5 w-5 transition-colors ${
                  moreOpen ? "text-primary-600" : "text-gray-400"
                }`}
                aria-hidden="true"
              />
              <span
                className={`text-[10px] font-medium transition-colors ${
                  moreOpen ? "text-primary-600" : "text-gray-500"
                }`}
              >
                More
              </span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
}
