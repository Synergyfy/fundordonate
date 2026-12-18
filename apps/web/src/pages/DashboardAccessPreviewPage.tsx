import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Eye, Lock, Play, ShieldCheck } from "lucide-react";
import {
  DASHBOARD_CATALOG,
  buildNavigationTree,
  dashboardHomeForAudience,
  defaultStatesForAudience,
  evaluatePageDecision,
  normalizePathname,
  resolveRoute,
  statesToMap,
  type Audience,
  type DashboardAccessState,
  type NavPageNode,
} from "@fundordonate/dashboard-access";
import { dashboardAccessService } from "@/services/dashboard-access";
import { AccessDenied } from "@/components/dashboard-access/AccessDenied";
import { RouteUnavailable } from "@/components/dashboard-access/RouteUnavailable";
import {
  BottomNavigation,
  SidebarNavigation,
} from "@/components/dashboard-access/DashboardNavigation";

type Viewport = "desktop" | "mobile";

interface PreviewDraft {
  surface: Audience;
  states: DashboardAccessState[];
  viewport: Viewport;
}

function readAndClearPreviewToken(): string | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash || "";
  const match = /(?:^#|&)pt=([^&]+)/.exec(hash);
  const token = match?.[1] ? decodeURIComponent(match[1]) : null;
  if (window.location.hash) {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  }
  return token;
}

// Module-level so React StrictMode's double-effect cannot lose the token after
// the fragment has been cleared from history.
let consumedPreviewToken: string | null | undefined;
function getPreviewTokenOnce(): string | null {
  if (consumedPreviewToken === undefined) {
    consumedPreviewToken = readAndClearPreviewToken();
  }
  return consumedPreviewToken;
}

function allowedAdminOrigins(): string[] {
  const raw = import.meta.env.VITE_DASHBOARD_ACCESS_ADMIN_ORIGINS ?? "";
  const origins = raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (origins.length === 0) return [window.location.origin];
  return origins;
}

function isValidStates(value: unknown): value is DashboardAccessState[] {
  if (!Array.isArray(value) || value.length > 2000) return false;
  return value.every((item) => {
    if (!item || typeof item !== "object") return false;
    const row = item as Record<string, unknown>;
    return (
      (row.entityType === "section" || row.entityType === "page") &&
      typeof row.entityKey === "string" &&
      row.entityKey.length > 0 &&
      row.entityKey.length <= 300 &&
      typeof row.enabled === "boolean"
    );
  });
}

function parsePreviewUpdate(
  data: unknown,
): PreviewDraft | null {
  if (!data || typeof data !== "object") return null;
  const message = data as Record<string, unknown>;
  if (message.type !== "dashboard-access-preview:update") return null;
  const payload = message.payload;
  if (!payload || typeof payload !== "object") return null;
  const draft = payload as Record<string, unknown>;
  if (draft.surface !== "business" && draft.surface !== "consumer") return null;
  if (draft.viewport !== "desktop" && draft.viewport !== "mobile") return null;
  if (!isValidStates(draft.states)) return null;
  return {
    surface: draft.surface,
    states: draft.states,
    viewport: draft.viewport,
  };
}

function placeholderFor(page: NavPageNode) {
  return (
    <div className="space-y-5" data-testid="preview-page-placeholder">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{page.label}</h1>
        <p className="mt-1 text-sm text-gray-500">
          Preview of {page.label} — no account data is loaded in this isolated simulator.
        </p>
      </div>
      <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
          <ShieldCheck className="h-4 w-4 text-primary-600" aria-hidden="true" />
          Data-free page placeholder
        </div>
        <div className="mt-4 space-y-3 animate-pulse">
          <div className="h-24 rounded-lg bg-gray-200" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-20 rounded-lg bg-gray-200" />
            <div className="h-20 rounded-lg bg-gray-200" />
          </div>
          <div className="h-36 rounded-lg bg-gray-200" />
        </div>
      </div>
    </div>
  );
}

export function DashboardAccessPreviewPage() {
  const [phase, setPhase] = useState<"verifying" | "ready" | "error">("verifying");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [draft, setDraft] = useState<PreviewDraft>(() => ({
    surface: "business",
    states: defaultStatesForAudience("business"),
    viewport: "desktop",
  }));
  const [pathname, setPathname] = useState<string>("/dashboard");
  const [urlInput, setUrlInput] = useState<string>("/dashboard");

  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex,nofollow";
    document.head.appendChild(meta);
    document.title = "Dashboard access preview";
    return () => {
      meta.remove();
    };
  }, []);

  useEffect(() => {
    const token = getPreviewTokenOnce();
    const origins = allowedAdminOrigins();

    const onMessage = (event: MessageEvent) => {
      if (!origins.includes(event.origin)) return;
      const next = parsePreviewUpdate(event.data);
      if (!next) return;
      setDraft(next);
      setPathname((current) => {
        const resolved = resolveRoute(next.surface, current);
        const nextPath = resolved
          ? normalizePathname(current)
          : dashboardHomeForAudience(next.surface);
        setUrlInput(nextPath);
        return nextPath;
      });
    };
    window.addEventListener("message", onMessage);

    const verify = async () => {
      if (!token) {
        setErrorMessage("This preview link is missing its preview token.");
        setPhase("error");
        return;
      }
      try {
        await dashboardAccessService.verifyPreviewToken(token);
        setPhase("ready");
        for (const origin of origins) {
          window.parent?.postMessage(
            { type: "dashboard-access-preview:ready" },
            origin,
          );
        }
      } catch (error) {
        const message =
          (error as { response?: { data?: { message?: string } } })?.response?.data
            ?.message || "This preview link is invalid or has expired.";
        setErrorMessage(message);
        setPhase("error");
      }
    };
    void verify();

    return () => window.removeEventListener("message", onMessage);
  }, []);

  const catalog = DASHBOARD_CATALOG[draft.surface];

  const navigation = useMemo(
    () => buildNavigationTree(draft.surface, draft.states),
    [draft.surface, draft.states],
  );

  const findPage = useCallback(
    (key: string): NavPageNode | null => {
      const visit = (page: NavPageNode): NavPageNode | null => {
        if (page.key === key) return page;
        for (const child of page.children) {
          const found = visit(child);
          if (found) return found;
        }
        return null;
      };
      for (const section of navigation) {
        for (const page of section.pages) {
          const found = visit(page);
          if (found) return found;
        }
      }
      return null;
    },
    [navigation],
  );

  const route = resolveRoute(draft.surface, pathname);
  const statesMap = useMemo(() => statesToMap(draft.states), [draft.states]);
  const decision = route
    ? evaluatePageDecision(draft.surface, route.pageKey, statesMap)
    : null;

  const navigate = (href: string) => {
    const normalized = normalizePathname(href);
    setPathname(normalized);
    setUrlInput(normalized);
  };

  const handleUrlSubmit = (event: FormEvent) => {
    event.preventDefault();
    let candidate = urlInput.trim();
    if (!candidate) return;
    if (/^https?:\/\//i.test(candidate)) {
      try {
        const parsed = new URL(candidate);
        candidate = parsed.pathname;
      } catch {
        /* keep raw input */
      }
    }
    const normalized = normalizePathname(candidate);
    setPathname(normalized);
    setUrlInput(normalized);
  };

  if (phase === "verifying") {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-gray-50 p-6"
        data-testid="preview-verifying"
      >
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600" />
          <p className="mt-3 text-sm text-gray-600">Verifying preview link...</p>
        </div>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-gray-50 p-6"
        data-testid="preview-error"
      >
        <div className="max-w-md rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
          <Lock className="mx-auto h-8 w-8 text-amber-600" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-gray-900">
            Preview unavailable
          </h1>
          <p className="mt-2 text-sm text-gray-600">{errorMessage}</p>
          <p className="mt-2 text-xs text-gray-400">
            Ask a platform admin to open Dashboard Access and refresh the preview.
          </p>
        </div>
      </div>
    );
  }

  const pageNode = route ? findPage(route.pageKey) : null;
  const showDenied = Boolean(route && decision && !decision.allowed);
  const showUnmapped = !route;
  const homeHref = dashboardHomeForAudience(draft.surface);

  const content = showUnmapped ? (
    <RouteUnavailable dashboardHref={homeHref} />
  ) : showDenied && route ? (
    <AccessDenied pageLabel={route.page.label} dashboardHref={homeHref} />
  ) : pageNode ? (
    placeholderFor(pageNode)
  ) : (
    <RouteUnavailable dashboardHref={homeHref} />
  );

  const navProps = {
    catalog,
    states: draft.states,
    currentPath: pathname,
    onNavigate: navigate,
  };

  return (
    <div
      className="min-h-screen bg-gray-50"
      data-testid="dashboard-access-preview"
      data-surface={draft.surface}
      data-viewport={draft.viewport}
      data-preview-path={pathname}
    >
      {/* Preview chrome (isolated from the real app) */}
      <div className="border-b border-indigo-200 bg-indigo-50 px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-800">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Admin preview · {catalog.label} · {draft.viewport} · no account data
            </p>
            <span className="text-[11px] text-indigo-600">
              Simulated path: <code data-testid="preview-current-path">{pathname}</code>
            </span>
          </div>
          <form onSubmit={handleUrlSubmit} className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="simulate-direct-url"
              className="text-xs font-semibold text-indigo-900"
            >
              Simulate direct URL
            </label>
            <input
              id="simulate-direct-url"
              data-testid="preview-direct-url-input"
              type="text"
              value={urlInput}
              onChange={(event) => setUrlInput(event.target.value)}
              placeholder="/consumer/you/settings"
              className="min-w-[220px] flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-400 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="preview-direct-url-apply"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              Go
            </button>
          </form>
        </div>
      </div>

      {draft.viewport === "mobile" ? (
        <div
          className="relative mx-auto min-h-[calc(100vh-7rem)] max-w-[390px] border-x border-gray-200 bg-gray-50"
          data-testid="preview-mobile-shell"
        >
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
            <span className="text-base font-bold text-primary-600">FundorDonate</span>
            <span className="rounded bg-primary-50 px-2 py-0.5 text-[10px] font-semibold text-primary-700">
              {catalog.label} Portal
            </span>
          </header>
          <main className="p-4 pb-24">{content}</main>
          <BottomNavigation {...navProps} />
        </div>
      ) : (
        <div
          className="mx-auto flex min-h-[calc(100vh-7rem)] max-w-5xl border-x border-gray-200 bg-gray-50"
          data-testid="preview-desktop-shell"
        >
          <aside className="w-60 shrink-0 border-r border-gray-200 bg-white">
            <SidebarNavigation
              {...navProps}
              title={`${catalog.label} Dashboard`}
              testId="preview-sidebar-nav"
            />
          </aside>
          <main className="min-w-0 flex-1 p-6">{content}</main>
        </div>
      )}
    </div>
  );
}

export default DashboardAccessPreviewPage;
