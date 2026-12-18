import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import {
  buildNavigationTree,
  evaluatePageDecision,
  normalizePathname,
  resolveAudienceForUser,
  resolveRoute,
  type Audience,
  type AudienceSnapshot,
  type DashboardAccessState,
  type NavSectionNode,
  type ResolvedPageDecision,
  type ResolvedRoute,
} from "@fundordonate/dashboard-access";
import { useAuthStore } from "@/stores/auth.store";
import { dashboardAccessService } from "@/services/dashboard-access";
import {
  DASHBOARD_ACCESS_DENIED_EVENT,
  type DashboardAccessDeniedDetail,
} from "@/lib/dashboard-access-events";

export type DashboardAccessStatus = "idle" | "loading" | "ready" | "error";

export type RouteGateResult =
  | { status: "loading" }
  | { status: "unmapped"; pathname: string }
  | {
      status: "allowed";
      pathname: string;
      route: ResolvedRoute;
      decision: ResolvedPageDecision;
      pageKey: string;
      pageLabel: string;
    }
  | {
      status: "denied";
      pathname: string;
      route: ResolvedRoute;
      decision: ResolvedPageDecision;
      pageKey: string;
      pageLabel: string;
    };

export interface DashboardAccessContextValue {
  surface: Audience | null;
  snapshot: AudienceSnapshot | null;
  status: DashboardAccessStatus;
  error: string | null;
  navigation: NavSectionNode[];
  refresh: () => Promise<void>;
  canAccessPage: (key: string) => boolean;
  getPageDecision: (key: string) => ResolvedPageDecision | null;
  getRouteGate: (pathname: string) => RouteGateResult;
}

const DashboardAccessContext = createContext<DashboardAccessContextValue | null>(null);

export const DASHBOARD_ACCESS_POLL_MS = 30_000;
export const DASHBOARD_ACCESS_ROUTE_STALE_MS = 5_000;

export function DashboardAccessProvider({ children }: { children: ReactNode }) {
  const authStatus = useAuthStore((s) => s.authStatus);
  const user = useAuthStore((s) => s.user);
  const location = useLocation();

  const resolved = user
    ? resolveAudienceForUser({ role: user.role, userType: user.userType })
    : null;
  const audience: Audience | null =
    authStatus === "authenticated" && (resolved === "business" || resolved === "consumer")
      ? resolved
      : null;
  const activeKey =
    user && audience ? `${user.id}:${audience}` : null;

  const [surface, setSurface] = useState<Audience | null>(null);
  const [snapshot, setSnapshot] = useState<AudienceSnapshot | null>(null);
  const [status, setStatus] = useState<DashboardAccessStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [forcedDenied, setForcedDenied] = useState<{
    pageKey: string;
    pathname: string;
  } | null>(null);

  const activeKeyRef = useRef<string | null>(null);
  const surfaceRef = useRef<Audience | null>(null);
  const snapshotRef = useRef<AudienceSnapshot | null>(null);
  const statusRef = useRef<DashboardAccessStatus>("idle");
  const lastFetchedAtRef = useRef(0);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const pathnameRef = useRef(location.pathname);

  useEffect(() => {
    pathnameRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);
  useEffect(() => {
    surfaceRef.current = surface;
  }, [surface]);

  const fetchSnapshot = useCallback(
    (key: string, targetAudience: Audience, initial: boolean): Promise<void> => {
      if (inFlightRef.current && inFlightKeyRef.current === key) {
        return inFlightRef.current;
      }
      const seq = ++requestSeqRef.current;
      if (initial) {
        setStatus("loading");
        setError(null);
      }
      const promise = dashboardAccessService
        .getMe()
        .then((next) => {
          if (activeKeyRef.current !== key || seq !== requestSeqRef.current) return;
          if (next.surface !== targetAudience) return;
          snapshotRef.current = next;
          setSnapshot(next);
          setStatus("ready");
          setError(null);
          lastFetchedAtRef.current = Date.now();
          // Forced denial clears on the next successful snapshot refresh; if the
          // page is still disabled the snapshot decision keeps it denied.
          setForcedDenied(null);
        })
        .catch((err: unknown) => {
          if (activeKeyRef.current !== key || seq !== requestSeqRef.current) return;
          const message =
            (err as { response?: { data?: { message?: string } } })?.response?.data
              ?.message ||
            (err instanceof Error ? err.message : null) ||
            "Unable to load dashboard access.";
          setError(message);
          if (!snapshotRef.current) {
            setStatus("error");
          }
        })
        .finally(() => {
          if (inFlightKeyRef.current === key) {
            inFlightRef.current = null;
            inFlightKeyRef.current = null;
          }
        });
      inFlightRef.current = promise;
      inFlightKeyRef.current = key;
      return promise;
    },
    [],
  );

  // Re-key / reset when auth identity or audience changes.
  useEffect(() => {
    if (!activeKey || !audience) {
      activeKeyRef.current = null;
      inFlightRef.current = null;
      inFlightKeyRef.current = null;
      requestSeqRef.current += 1;
      lastFetchedAtRef.current = 0;
      snapshotRef.current = null;
      surfaceRef.current = null;
      setSurface(null);
      setSnapshot(null);
      setStatus("idle");
      setError(null);
      setForcedDenied(null);
      return;
    }
    if (activeKeyRef.current === activeKey) return;
    activeKeyRef.current = activeKey;
    surfaceRef.current = audience;
    snapshotRef.current = null;
    lastFetchedAtRef.current = 0;
    setSurface(audience);
    setSnapshot(null);
    setStatus("loading");
    setError(null);
    setForcedDenied(null);
    void fetchSnapshot(activeKey, audience, true);
  }, [activeKey, audience, fetchSnapshot]);

  const refresh = useCallback(async (): Promise<void> => {
    const key = activeKeyRef.current;
    const currentSurface = surfaceRef.current;
    if (!key || !currentSurface) return;
    await fetchSnapshot(key, currentSurface, false);
  }, [fetchSnapshot]);

  const refreshIfStale = useCallback(
    (thresholdMs: number) => {
      const key = activeKeyRef.current;
      const currentSurface = surfaceRef.current;
      if (!key || !currentSurface) return;
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastFetchedAtRef.current < thresholdMs) return;
      void fetchSnapshot(key, currentSurface, false);
    },
    [fetchSnapshot],
  );

  // Background polling (~30s).
  useEffect(() => {
    if (!activeKey) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      void refresh();
    }, DASHBOARD_ACCESS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [activeKey, refresh]);

  // Focus, reconnect, visibility and bfcache refresh policy.
  useEffect(() => {
    if (!activeKey) return;
    const onFocus = () => refreshIfStale(DASHBOARD_ACCESS_ROUTE_STALE_MS);
    const onOnline = () => refreshIfStale(0);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshIfStale(DASHBOARD_ACCESS_ROUTE_STALE_MS);
      }
    };
    const onPageShow = () => refreshIfStale(DASHBOARD_ACCESS_ROUTE_STALE_MS);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeKey, refreshIfStale]);

  // Route-change refresh when the snapshot is stale (>5s), and clearing a
  // forced denial on navigation.
  const onRouteChange = useCallback(() => {
    setForcedDenied(null);
    refreshIfStale(DASHBOARD_ACCESS_ROUTE_STALE_MS);
  }, [refreshIfStale]);
  useEffect(() => {
    onRouteChange();
  }, [location.pathname, onRouteChange]);

  // Typed 403 events from the API interceptor.
  useEffect(() => {
    if (!activeKey) return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<DashboardAccessDeniedDetail>).detail;
      if (!detail?.pageKey) return;
      const currentSurface = surfaceRef.current;
      const currentSnapshot = snapshotRef.current;
      if (currentSurface && currentSnapshot) {
        const route = resolveRoute(currentSurface, pathnameRef.current);
        const deniedKeys = new Set<string>([
          detail.pageKey,
          ...(detail.pageKeys ?? []),
        ]);
        if (route && deniedKeys.has(route.pageKey)) {
          setForcedDenied({
            pageKey: route.pageKey,
            pathname: normalizePathname(pathnameRef.current),
          });
        }
      }
      // Invalidate/refresh in all cases so the snapshot catches up, but only
      // the matching current page is force-denied above.
      void refresh();
    };
    window.addEventListener(DASHBOARD_ACCESS_DENIED_EVENT, handler);
    return () =>
      window.removeEventListener(DASHBOARD_ACCESS_DENIED_EVENT, handler);
  }, [activeKey, refresh]);

  const navigation = useMemo(() => {
    if (!surface || !snapshot) return [];
    return buildNavigationTree(surface, snapshot.states);
  }, [surface, snapshot]);

  const getPageDecision = useCallback(
    (key: string): ResolvedPageDecision | null => {
      if (!surface || !snapshot) return null;
      return evaluatePageDecision(surface, key, snapshot.states);
    },
    [surface, snapshot],
  );

  const canAccessPage = useCallback(
    (key: string): boolean => getPageDecision(key)?.allowed ?? false,
    [getPageDecision],
  );

  const getRouteGate = useCallback(
    (pathname: string): RouteGateResult => {
      if (!surface || !snapshot) return { status: "loading" };
      const normalized = normalizePathname(pathname);
      const route = resolveRoute(surface, normalized);
      if (!route) return { status: "unmapped", pathname: normalized };
      const baseDecision = evaluatePageDecision(surface, route.pageKey, snapshot.states);
      const forced =
        forcedDenied?.pageKey === route.pageKey &&
        forcedDenied.pathname === normalized;
      const decision: ResolvedPageDecision = forced && baseDecision.allowed
        ? {
            ...baseDecision,
            allowed: false,
            ownEnabled: false,
            reason: "page_disabled",
            deniedBy: {
              entityType: "page",
              entityKey: route.pageKey,
              label: route.page.label,
              inherited: false,
            },
          }
        : baseDecision;
      if (!decision.allowed) {
        return {
          status: "denied",
          pathname: normalized,
          route,
          decision,
          pageKey: route.pageKey,
          pageLabel: route.page.label,
        };
      }
      return {
        status: "allowed",
        pathname: normalized,
        route,
        decision,
        pageKey: route.pageKey,
        pageLabel: route.page.label,
      };
    },
    [surface, snapshot, forcedDenied],
  );

  const value = useMemo<DashboardAccessContextValue>(
    () => ({
      surface,
      snapshot,
      status,
      error,
      navigation,
      refresh,
      canAccessPage,
      getPageDecision,
      getRouteGate,
    }),
    [
      surface,
      snapshot,
      status,
      error,
      navigation,
      refresh,
      canAccessPage,
      getPageDecision,
      getRouteGate,
    ],
  );

  return (
    <DashboardAccessContext.Provider value={value}>
      {children}
    </DashboardAccessContext.Provider>
  );
}

export function useDashboardAccess(): DashboardAccessContextValue {
  const context = useContext(DashboardAccessContext);
  if (!context) {
    throw new Error("useDashboardAccess must be used within DashboardAccessProvider");
  }
  return context;
}

export function useDashboardAccessOptional(): DashboardAccessContextValue | null {
  return useContext(DashboardAccessContext);
}

export function isDashboardAccessReadyFor(
  context: DashboardAccessContextValue,
  audience: Audience,
): boolean {
  return (
    context.status === "ready" &&
    context.surface === audience &&
    context.snapshot !== null
  );
}

export type { DashboardAccessState };
