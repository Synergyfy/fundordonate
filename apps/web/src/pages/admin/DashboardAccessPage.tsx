import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  Lock,
  Monitor,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import {
  AUDIENCES,
  CATALOG_VERSION,
  DASHBOARD_CATALOG,
  getEntityInfo,
  type Audience,
  type CatalogPageDefinition,
  type CatalogSectionDefinition,
} from "@fundordonate/dashboard-access";
import {
  dashboardAccessService,
  type AdminDashboardAccessSnapshot,
  type DashboardAccessAuditPage,
  type DashboardAccessPreviewResult,
  type PreviewTokenResponse,
} from "@/services/dashboard-access";
import {
  buildPreviewIframeUrl,
  buildPreviewOrigin,
  baselineFromSnapshot,
  cloneDraft,
  computePendingChanges,
  describeState,
  draftStatesForPreview,
  entityMapKey,
  getAudienceLabel,
  sectionContainsCore,
  type AccessDraft,
} from "./dashboard-access/utils";

interface BannerState {
  type: "success" | "error" | "info";
  message: string;
}

interface RemoteUpdateState {
  snapshot: AdminDashboardAccessSnapshot;
  catalogMismatch: boolean;
}

interface ConflictState {
  message: string;
  currentVersion?: number;
  catalogMismatch: boolean;
}

function extractApiError(error: unknown): {
  status?: number;
  code?: string;
  message: string;
  details?: Record<string, unknown>;
} {
  const response = (error as { response?: { status?: number; data?: Record<string, unknown> } })
    ?.response;
  const data = response?.data;
  const rawMessage = data?.message;
  const message = Array.isArray(rawMessage)
    ? rawMessage.join(", ")
    : typeof rawMessage === "string"
      ? rawMessage
      : error instanceof Error
        ? error.message
        : "Request failed";
  return {
    status: response?.status,
    code: typeof data?.code === "string" ? data.code : undefined,
    message,
    details:
      data?.details && typeof data.details === "object"
        ? (data.details as Record<string, unknown>)
        : undefined,
  };
}

function Switch({
  checked,
  disabled,
  onChange,
  label,
  testId,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      data-testid={testId}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 ${
        checked ? "bg-primary-600" : "bg-gray-300"
      } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function EntityRow({
  entityType,
  entityKey,
  label,
  description,
  checked,
  locked,
  lockReason,
  inheritedOff,
  inheritedMessage,
  pending,
  testId,
  onToggle,
  onToggleSection,
}: {
  entityType: "section" | "page";
  entityKey: string;
  label: string;
  description?: string;
  checked: boolean;
  locked: boolean;
  lockReason?: string;
  inheritedOff: boolean;
  inheritedMessage?: string;
  pending: boolean;
  testId: string;
  onToggle: () => void;
  onToggleSection?: () => void;
}) {
  return (
    <div>
      <div
        className="flex items-start justify-between gap-3 rounded-lg border border-gray-100 bg-white p-3"
        data-testid={`row-${entityType}-${entityKey}`}
        data-pending={pending ? "true" : "false"}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-gray-900">{label}</p>
            {locked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Always on
              </span>
            )}
            {inheritedOff && !locked && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                Blocked by parent
              </span>
            )}
            {pending && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                Unsaved
              </span>
            )}
          </div>
          {description && (
            <p className="mt-1 text-xs text-gray-500">{description}</p>
          )}
          <p className="mt-1.5 text-xs text-gray-600">
            Current setting:{" "}
            <span className={checked ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"}>
              {describeState(checked)}
            </span>
            {inheritedOff ? " (inherited off)" : ""}
          </p>
          {locked && lockReason && (
            <p className="mt-1 text-xs text-gray-500">{lockReason}</p>
          )}
          {inheritedOff && inheritedMessage && !locked && (
            <p className="mt-1 text-xs text-amber-700">{inheritedMessage}</p>
          )}
        </div>
        <div className="flex items-center gap-2 pt-0.5">
          {onToggleSection && (
            <button
              type="button"
              onClick={onToggleSection}
              className="rounded px-1.5 py-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              aria-label={`Show or hide ${label} pages`}
            >
              {checked ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
          <Switch
            checked={checked}
            disabled={locked || inheritedOff}
            onChange={onToggle}
            label={`Toggle ${label}`}
            testId={testId}
          />
        </div>
      </div>
    </div>
  );
}

export default function DashboardAccessPage() {
  const [baseline, setBaseline] = useState<AdminDashboardAccessSnapshot | null>(null);
  const [draft, setDraft] = useState<AccessDraft>(() =>
    baselineFromSnapshot({ business: [], consumer: [] }),
  );
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeAudience, setActiveAudience] = useState<Audience>("business");
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [remoteUpdate, setRemoteUpdate] = useState<RemoteUpdateState | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [review, setReview] = useState<DashboardAccessPreviewResult | null>(null);

  const [saving, setSaving] = useState(false);

  const [audit, setAudit] = useState<DashboardAccessAuditPage | null>(null);
  const [auditPage, setAuditPage] = useState(1);
  const [auditLoading, setAuditLoading] = useState(false);

  // Live simulator state
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [previewToken, setPreviewToken] = useState<PreviewTokenResponse | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewReady, setPreviewReady] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">("desktop");
  const [previewError, setPreviewError] = useState<string | null>(null);

  const baselineDraft = useMemo(
    () =>
      baseline
        ? baselineFromSnapshot(baseline.states)
        : baselineFromSnapshot({ business: [], consumer: [] }),
    [baseline],
  );

  const pendingChanges = useMemo(
    () => computePendingChanges(baselineDraft, draft),
    [baselineDraft, draft],
  );
  const dirty = pendingChanges.length > 0;
  const pendingByAudience = useMemo(() => {
    const counts: Record<Audience, number> = { business: 0, consumer: 0 };
    for (const change of pendingChanges) counts[change.surface] += 1;
    return counts;
  }, [pendingChanges]);

  const loadSnapshot = useCallback(async () => {
    setLoadStatus("loading");
    setLoadError(null);
    try {
      const snapshot = await dashboardAccessService.getAdminSnapshot();
      setBaseline(snapshot);
      setDraft(baselineFromSnapshot(snapshot.states));
      setLoadStatus("ready");
    } catch (error) {
      const parsed = extractApiError(error);
      setLoadError(parsed.message);
      setLoadStatus("error");
    }
  }, []);

  const loadAudit = useCallback(async (page: number) => {
    setAuditLoading(true);
    try {
      const result = await dashboardAccessService.getAudit(page, 10);
      setAudit(result);
    } catch {
      /* audit panel is non-blocking */
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  useEffect(() => {
    void loadAudit(auditPage);
  }, [auditPage, loadAudit]);

  // Unsaved changes guard.
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Background version check — never silently overwrites a dirty draft.
  useEffect(() => {
    if (!baseline) return;
    let cancelled = false;
    const check = async () => {
      try {
        const fresh = await dashboardAccessService.getAdminSnapshot();
        if (cancelled) return;
        if (
          fresh.version === baseline.version &&
          fresh.catalogVersion === baseline.catalogVersion
        ) {
          return;
        }
        const catalogMismatch = fresh.catalogVersion !== CATALOG_VERSION;
        if (dirty || catalogMismatch) {
          setRemoteUpdate({ snapshot: fresh, catalogMismatch });
          return;
        }
        setBaseline(fresh);
        setDraft(baselineFromSnapshot(fresh.states));
      } catch {
        /* background check failure does not disturb the editor */
      }
    };
    const timer = window.setInterval(() => void check(), 20_000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [baseline, dirty]);

  const reloadLatestBaseline = useCallback(async () => {
    try {
      const fresh = await dashboardAccessService.getAdminSnapshot();
      setBaseline(fresh);
      setDraft(baselineFromSnapshot(fresh.states));
      setRemoteUpdate(null);
      setConflict(null);
      setReviewOpen(false);
      setReview(null);
      setBanner({
        type: "info",
        message:
          "Latest baseline loaded. Review and apply your changes again — your previous unsaved draft was not merged.",
      });
    } catch (error) {
      setBanner({ type: "error", message: extractApiError(error).message });
    }
  }, []);

  // ── Live preview token / iframe ────────────────────────────────────────────

  const mintPreview = useCallback(async () => {
    setPreviewError(null);
    setPreviewReady(false);
    try {
      const result = await dashboardAccessService.createPreviewToken();
      setPreviewToken(result);
      const nextUrl = buildPreviewIframeUrl(result.previewUrl, result.token);
      setPreviewUrl(nextUrl);
    } catch (error) {
      setPreviewError(extractApiError(error).message);
    }
  }, []);

  useEffect(() => {
    void mintPreview();
  }, [mintPreview]);

  const previewOrigin = useMemo(
    () => buildPreviewOrigin(previewToken?.previewUrl),
    [previewToken],
  );

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      if (event.origin !== previewOrigin) return;
      const data = event.data as { type?: unknown } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "dashboard-access-preview:ready") {
        setPreviewReady(true);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [previewOrigin]);

  useEffect(() => {
    if (!previewReady || !previewUrl || !iframeRef.current) return;
    iframeRef.current.contentWindow?.postMessage(
      {
        type: "dashboard-access-preview:update",
        payload: {
          surface: activeAudience,
          states: draftStatesForPreview(activeAudience, draft),
          viewport: previewViewport,
        },
      },
      previewOrigin,
    );
  }, [draft, activeAudience, previewViewport, previewReady, previewUrl, previewOrigin, baseline]);

  // ── Draft editing helpers ─────────────────────────────────────────────────

  const setEntity = (
    audience: Audience,
    entityType: "section" | "page",
    entityKey: string,
    enabled: boolean,
  ) => {
    setDraft((current) => ({
      ...current,
      [audience]: {
        ...current[audience],
        [entityMapKey(entityType, entityKey)]: enabled,
      },
    }));
    setBanner(null);
  };

  const toggleEntity = (
    audience: Audience,
    entityType: "section" | "page",
    entityKey: string,
  ) => {
    const info = getEntityInfo(audience, entityType, entityKey);
    if (info?.locked) return;
    const current = draft[audience][entityMapKey(entityType, entityKey)] !== false;
    setEntity(audience, entityType, entityKey, !current);
  };

  const resetDraft = () => {
    setDraft(cloneDraft(baselineDraft));
    setBanner(null);
    setConflict(null);
  };

  // ── Review & save ─────────────────────────────────────────────────────────

  const openReview = async () => {
    if (!dirty || previewLoading) return;
    setPreviewLoading(true);
    setReviewError(null);
    setBanner(null);
    try {
      const result = await dashboardAccessService.preview(pendingChanges);
      setReview(result);
      setReviewOpen(true);
    } catch (error) {
      setBanner({ type: "error", message: extractApiError(error).message });
    } finally {
      setPreviewLoading(false);
    }
  };

  const confirmSave = async () => {
    if (!baseline || !review || saving) return;
    setSaving(true);
    setReviewError(null);
    try {
      const result = await dashboardAccessService.save({
        expectedVersion: baseline.version,
        catalogVersion: baseline.catalogVersion,
        changes: pendingChanges,
      });
      const fresh: AdminDashboardAccessSnapshot = {
        version: result.version,
        catalogVersion: result.catalogVersion,
        updatedAt: result.updatedAt,
        updatedBy: result.updatedBy,
        states: result.states,
      };
      setBaseline(fresh);
      setDraft(baselineFromSnapshot(result.states));
      setReviewOpen(false);
      setReview(null);
      setConflict(null);
      setRemoteUpdate(null);
      setBanner({
        type: "success",
        message: result.noop
          ? "No changes to save."
          : `Saved version ${result.version}. Changes are live.`,
      });
      setAuditPage(1);
      void loadAudit(1);
    } catch (error) {
      const parsed = extractApiError(error);
      setReviewOpen(false);
      setReview(null);
      if (parsed.status === 409) {
        const catalogMismatch =
          parsed.code === "CATALOG_VERSION_MISMATCH" ||
          parsed.details?.currentCatalogVersion !== undefined;
        setConflict({
          message: parsed.message,
          currentVersion:
            typeof parsed.details?.currentVersion === "number"
              ? parsed.details.currentVersion
              : undefined,
          catalogMismatch,
        });
      } else {
        setBanner({ type: "error", message: parsed.message });
      }
    } finally {
      setSaving(false);
    }
  };

  if (loadStatus !== "ready" || !baseline) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard Access</h1>
        {loadStatus === "error" ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5">
            <p className="font-semibold text-red-900">
              Could not load dashboard access settings.
            </p>
            <p className="mt-1 text-sm text-red-700">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-500">
            Loading dashboard access settings...
          </div>
        )}
      </div>
    );
  }

  const activeCatalog = DASHBOARD_CATALOG[activeAudience];

  const renderPage = (
    page: CatalogPageDefinition,
    section: CatalogSectionDefinition,
    depth: number,
    parentOff: { off: boolean; label: string | null },
  ) => {
    const info = getEntityInfo(activeAudience, "page", page.key);
    const locked = Boolean(info?.locked);
    const mapKey = entityMapKey("page", page.key);
    const ownValue = draft[activeAudience][mapKey] !== false;
    const inheritedOff = !locked && parentOff.off;
    const pending =
      Boolean(draft[activeAudience][mapKey]) !== Boolean(baselineDraft[activeAudience][mapKey]) ||
      (draft[activeAudience][mapKey] ?? true) !== (baselineDraft[activeAudience][mapKey] ?? true);
    const lockReason =
      page.core
        ? "This page is always on and cannot be disabled."
        : locked
          ? "Contains always-on child pages and cannot be disabled."
          : undefined;
    const nextParentOff = {
      off: parentOff.off || (!locked && !ownValue),
      label: parentOff.label ?? (!locked && !ownValue ? page.label : null),
    };
    const children = page.children ?? [];
    return (
      <div key={page.key} style={{ marginLeft: depth > 0 ? 18 : 0 }} className="space-y-2">
        <div className={depth > 0 ? "border-l-2 border-gray-100 pl-3" : ""}>
          <EntityRow
            entityType="page"
            entityKey={page.key}
            label={page.label}
            description={page.description}
            checked={locked ? true : ownValue}
            locked={locked}
            lockReason={lockReason}
            inheritedOff={inheritedOff}
            inheritedMessage={
              inheritedOff
                ? `Blocked while ${parentOff.label ?? "a parent"} is off. Individual setting preserved: ${describeState(ownValue)}.`
                : undefined
            }
            pending={pending && !locked}
            testId={`toggle-page-${page.key}`}
            onToggle={() => toggleEntity(activeAudience, "page", page.key)}
          />
        </div>
        {children.length > 0 && (
          <div className="space-y-2">
            {children.map((child) => renderPage(child, section, depth + 1, nextParentOff))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard Access</h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-600">
            Control which dashboard pages and sections are accessible for each audience.
            Turning items off blocks opening the page and its page-owned APIs — pages stay
            visible in navigation, and opening them shows the access message with Contact
            Account Manager. Existing plan, role and permission rules still apply when an item
            is turned back on.
          </p>
          <p className="mt-1 text-xs text-gray-400">
            Snapshot version {baseline.version} · Catalog {baseline.catalogVersion} · Last updated{" "}
            {new Date(baseline.updatedAt).toLocaleString()} by{" "}
            {baseline.updatedBy?.name || baseline.updatedBy?.email || "system"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetDraft}
            disabled={!dirty || saving}
            data-testid="dashboard-access-reset"
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" /> Reset draft
          </button>
          <button
            type="button"
            onClick={() => void openReview()}
            disabled={!dirty || previewLoading || saving}
            data-testid="dashboard-access-review"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {previewLoading ? "Preparing review..." : "Review & Save"}
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          data-testid="dashboard-access-banner"
          className={`flex items-start justify-between gap-3 rounded-xl border p-4 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : banner.type === "error"
                ? "border-red-200 bg-red-50 text-red-900"
                : "border-blue-200 bg-blue-50 text-blue-900"
          }`}
        >
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="text-current/70 hover:text-current"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {remoteUpdate && (
        <div
          role="alert"
          data-testid="dashboard-access-remote-update"
          className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Dashboard access was updated by another administrator (version{" "}
              {baseline.version} → {remoteUpdate.snapshot.version}).{" "}
              {remoteUpdate.catalogMismatch
                ? "The catalog version changed — reload the page to use the latest editor."
                : dirty
                  ? "Your unsaved draft has been preserved and was not overwritten."
                  : "Reload the latest baseline to continue."}
            </span>
          </div>
          {remoteUpdate.catalogMismatch ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Reload page
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void reloadLatestBaseline()}
              data-testid="dashboard-access-reload-latest"
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Reload latest baseline
            </button>
          )}
        </div>
      )}

      {conflict && (
        <div
          role="alert"
          data-testid="dashboard-access-conflict"
          className="flex flex-col gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {conflict.message}
              {conflict.currentVersion !== undefined
                ? ` Current version: ${conflict.currentVersion}.`
                : ""}{" "}
              Your draft was preserved and was not merged.
            </span>
          </div>
          {conflict.catalogMismatch ? (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Reload page
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void reloadLatestBaseline()}
              data-testid="dashboard-access-conflict-reload"
              className="shrink-0 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Reload latest baseline
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Editor */}
        <div className="space-y-4 xl:col-span-7">
          <div
            role="tablist"
            aria-label="Audience"
            className="flex gap-1 rounded-xl border border-gray-200 bg-white p-1"
          >
            {AUDIENCES.map((audience) => {
              const count = pendingByAudience[audience];
              const active = activeAudience === audience;
              return (
                <button
                  key={audience}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`audience-tab-${audience}`}
                  onClick={() => setActiveAudience(audience)}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-primary-600 text-white shadow-sm"
                      : "text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  {getAudienceLabel(audience)}
                  {count > 0 && (
                    <span
                      data-testid={`pending-badge-${audience}`}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        active ? "bg-white/20 text-white" : "bg-blue-100 text-blue-700"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-4" data-testid={`audience-panel-${activeAudience}`}>
            {activeCatalog.sections.map((section) => {
              const info = getEntityInfo(activeAudience, "section", section.key);
              const locked = Boolean(info?.locked) || sectionContainsCore(section);
              const mapKey = entityMapKey("section", section.key);
              const sectionValue = locked
                ? true
                : draft[activeAudience][mapKey] !== false;
              const sectionPending =
                (draft[activeAudience][mapKey] ?? true) !==
                (baselineDraft[activeAudience][mapKey] ?? true);
              const sectionOff = !locked && !sectionValue;
              const collapsed = Boolean(collapsedSections[section.key]);
              return (
                <section
                  key={section.key}
                  className="rounded-xl border border-gray-200 bg-gray-50/60 p-4"
                  data-testid={`section-${section.key}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSections((current) => ({
                              ...current,
                              [section.key]: !current[section.key],
                            }))
                          }
                          className="rounded p-0.5 text-gray-400 hover:bg-gray-200 hover:text-gray-700"
                          aria-label={`Collapse ${section.label}`}
                        >
                          {collapsed ? (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <h2 className="text-base font-bold text-gray-900">{section.label}</h2>
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
                          Section
                        </span>
                        {locked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-700">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Always on
                          </span>
                        )}
                        {sectionPending && (
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                            Unsaved
                          </span>
                        )}
                      </div>
                      {section.description && (
                        <p className="mt-1 text-xs text-gray-500">{section.description}</p>
                      )}
                      <p className="mt-1.5 text-xs text-gray-600">
                        Section access:{" "}
                        <span
                          className={
                            sectionValue
                              ? "font-semibold text-emerald-700"
                              : "font-semibold text-amber-700"
                          }
                        >
                          {describeState(sectionValue)}
                        </span>
                        {locked &&
                          " — contains always-on pages, so the section cannot be disabled as a whole."}
                      </p>
                      {sectionOff && (
                        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
                          This section is off. Its pages stay visible in navigation and keep
                          their individual settings; opening them shows the access message.
                          Re-enable the section to restore pages that are individually on.
                        </div>
                      )}
                    </div>
                    <Switch
                      checked={sectionValue}
                      disabled={locked}
                      onChange={() =>
                        toggleEntity(activeAudience, "section", section.key)
                      }
                      label={`Toggle ${section.label} section`}
                      testId={`toggle-section-${section.key}`}
                    />
                  </div>

                  {!collapsed && (
                    <div className="mt-4 space-y-2">
                      {section.pages.map((page) =>
                        renderPage(page, section, 0, {
                          off: sectionOff,
                          label: sectionOff ? section.label : null,
                        }),
                      )}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        {/* Live preview + audit */}
        <div className="space-y-6 xl:col-span-5">
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">
                  <Eye className="h-4 w-4 text-primary-600" aria-hidden="true" />
                  Live simulation
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  Isolated data-free preview of the exact user navigation and restricted
                  screen. Updates as you edit your draft.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void mintPreview()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Refresh preview
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <div className="flex rounded-lg border border-gray-200 bg-gray-50 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewViewport("desktop")}
                  data-testid="preview-viewport-desktop"
                  aria-pressed={previewViewport === "desktop"}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 ${
                    previewViewport === "desktop"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" /> Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport("mobile")}
                  data-testid="preview-viewport-mobile"
                  aria-pressed={previewViewport === "mobile"}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 ${
                    previewViewport === "mobile"
                      ? "bg-white text-gray-900 shadow-sm"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" /> Mobile
                </button>
              </div>
              <span className="text-[11px] text-gray-400">
                Previewing: {getAudienceLabel(activeAudience)} · {previewViewport}
              </span>
            </div>

            {previewError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                Could not start preview: {previewError}
              </div>
            )}

            <div className="mt-3 overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
              {previewUrl ? (
                <iframe
                  key={previewToken?.token ?? previewUrl}
                  ref={iframeRef}
                  src={previewUrl}
                  title="Dashboard access live preview"
                  data-testid="dashboard-access-preview-frame"
                  className="mx-auto block h-[640px] w-full bg-white transition-[max-width]"
                  style={{
                    maxWidth: previewViewport === "mobile" ? 390 : undefined,
                  }}
                  sandbox="allow-scripts allow-same-origin allow-forms"
                />
              ) : (
                <div className="flex h-64 items-center justify-center text-xs text-gray-500">
                  Starting isolated preview…
                </div>
              )}
            </div>
            <p className="mt-2 text-[11px] text-gray-400">
              Preview loads no account data. The signed preview token is short-lived and kept in
              the URL fragment, then cleared from history.
            </p>
          </section>

          <section
            className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
            data-testid="dashboard-access-audit"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">
                <ShieldCheck className="h-4 w-4 text-primary-600" aria-hidden="true" />
                Recent changes
              </h2>
              <button
                type="button"
                onClick={() => void loadAudit(auditPage)}
                disabled={auditLoading}
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-50"
                aria-label="Refresh audit log"
              >
                <RefreshCw
                  className={`h-4 w-4 ${auditLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            {!audit ? (
              <p className="mt-3 text-xs text-gray-500">Loading audit log...</p>
            ) : audit.items.length === 0 ? (
              <p className="mt-3 text-xs text-gray-500">No changes saved yet.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {audit.items.map((item) => {
                  const hiddenCount = item.effectiveSummary?.newlyHidden?.length ?? 0;
                  const availableCount = item.effectiveSummary?.newlyAvailable?.length ?? 0;
                  return (
                    <article
                      key={item.id}
                      className="rounded-lg border border-gray-100 bg-gray-50/60 p-3 text-xs"
                      data-testid={`audit-item-${item.version}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-gray-900">
                          Version {item.version}
                        </span>
                        <span className="text-gray-500">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-gray-600">
                        {item.actor?.name || item.actor?.email || "Unknown actor"}
                        {item.actor?.email && item.actor?.name
                          ? ` (${item.actor.email})`
                          : ""}
                      </p>
                      <ul className="mt-2 space-y-1 text-gray-700">
                        {(item.rawChanges ?? []).map((change) => (
                          <li key={`${change.surface}:${change.entityType}:${change.entityKey}`}>
                            {getAudienceLabel(change.surface)} ·{" "}
                            {change.label || change.entityKey} ({change.entityType}) —{" "}
                            {describeState(change.previousEnabled)} →{" "}
                            {describeState(change.nextEnabled)}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11px] text-gray-500">
                        Newly inaccessible: {hiddenCount} · Restored: {availableCount}
                      </p>
                    </article>
                  );
                })}
                {audit.totalPages > 1 && (
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={auditPage <= 1}
                      onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                      className="rounded border px-2 py-1 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-gray-500">
                      Page {audit.page} of {audit.totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={auditPage >= audit.totalPages}
                      onClick={() => setAuditPage((p) => p + 1)}
                      className="rounded border px-2 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {reviewOpen && review && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dashboard-access-review-heading"
          data-testid="dashboard-access-review-modal"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="dashboard-access-review-heading"
                  className="text-lg font-bold text-gray-900"
                >
                  Review dashboard access changes
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Version {baseline.version} → {baseline.version + 1} ·{" "}
                  {pendingChanges.length} change{pendingChanges.length === 1 ? "" : "s"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!saving) {
                    setReviewOpen(false);
                    setReview(null);
                  }
                }}
                aria-label="Close review dialog"
                className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              {AUDIENCES.map((audience) => {
                const changes = review.changes.filter((c) => c.surface === audience);
                if (changes.length === 0) return null;
                return (
                  <div key={audience} className="rounded-xl border border-gray-200 p-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                      {getAudienceLabel(audience)}
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-gray-700">
                      {changes.map((change) => (
                        <li key={`${change.surface}:${change.entityType}:${change.entityKey}`}>
                          <span className="font-semibold">{change.label}</span>{" "}
                          <span className="text-gray-500">({change.entityType})</span>:{" "}
                          {describeState(change.previousEnabled)} →{" "}
                          <span className="font-semibold">
                            {describeState(change.nextEnabled)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800">
                    Newly inaccessible ({review.impact.newlyHidden.length})
                  </h3>
                  {review.impact.newlyHidden.length === 0 ? (
                    <p className="mt-1 text-xs text-gray-600">None</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-xs text-gray-700">
                      {review.impact.newlyHidden.map((item) => (
                        <li key={`${item.surface}:${item.pageKey}`}>
                          {getAudienceLabel(item.surface)} · {item.label}
                          {item.inherited && item.inheritedFrom
                            ? ` (inherited from ${item.inheritedFrom.label})`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Newly available ({review.impact.newlyAvailable.length})
                  </h3>
                  {review.impact.newlyAvailable.length === 0 ? (
                    <p className="mt-1 text-xs text-gray-600">None</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-xs text-gray-700">
                      {review.impact.newlyAvailable.map((item) => (
                        <li key={`${item.surface}:${item.pageKey}`}>
                          {getAudienceLabel(item.surface)} · {item.label}
                          {item.inherited && item.inheritedFrom
                            ? ` (inherited from ${item.inheritedFrom.label})`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {review.noImmediateChange && (
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
                  No immediate visible change — the toggled items have no currently accessible
                  pages affected (for example, a parent is already off or the change only
                  applies to pages that are already blocked).
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
                <p>
                  <strong className="text-gray-800">Timing:</strong> changes apply immediately
                  after confirmation. Other active sessions pick them up on their next snapshot
                  refresh, navigation, focus/visibility refresh, or background poll.
                </p>
                <p>
                  <strong className="text-gray-800">Scope:</strong> disabled pages stay visible
                  in navigation. Clicking or opening them shows the “You can't access this page
                  for now” screen with Contact Account Manager; page-owned APIs return a typed
                  403.
                </p>
                <p>
                  <strong className="text-gray-800">Before you save:</strong> anyone with
                  unsaved work on a page that becomes inaccessible may lose that unsaved work
                  when the page is blocked.
                </p>
                <p>
                  Re-enabling a page does not override existing plan, role, ownership or
                  permission restrictions.
                </p>
              </div>
            </div>

            {reviewError && (
              <p className="mt-3 text-xs text-red-700">{reviewError}</p>
            )}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setReviewOpen(false);
                  setReview(null);
                }}
                disabled={saving}
                data-testid="dashboard-access-review-cancel"
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmSave()}
                disabled={saving}
                data-testid="dashboard-access-review-confirm"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {saving ? "Saving..." : "Confirm Save"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
