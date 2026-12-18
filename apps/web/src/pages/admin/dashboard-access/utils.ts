import {
  AUDIENCES,
  DASHBOARD_CATALOG,
  buildStateRowKey,
  findNavPage,
  flattenPages,
  getEntityInfo,
  type Audience,
  type CatalogPageDefinition,
  type CatalogSectionDefinition,
  type DashboardAccessState,
  type ProposedChange,
  type StatesByAudience,
} from "@fundordonate/dashboard-access";

export type AccessMap = Record<string, boolean>;
export type AccessDraft = Record<Audience, AccessMap>;

export function entityMapKey(entityType: "section" | "page", entityKey: string): string {
  return `${entityType}:${entityKey}`;
}

export function baselineFromSnapshot(
  states: StatesByAudience,
): AccessDraft {
  const draft = {} as AccessDraft;
  for (const audience of AUDIENCES) {
    const map: AccessMap = {};
    const catalog = DASHBOARD_CATALOG[audience];
    for (const section of catalog.sections) {
      map[entityMapKey("section", section.key)] = true;
      for (const flat of flattenPages({ ...catalog, sections: [section] })) {
        map[entityMapKey("page", flat.page.key)] = true;
      }
    }
    for (const state of states[audience] ?? []) {
      const info = getEntityInfo(audience, state.entityType, state.entityKey);
      if (!info) continue;
      map[entityMapKey(state.entityType, state.entityKey)] = info.locked
        ? true
        : Boolean(state.enabled);
    }
    draft[audience] = map;
  }
  return draft;
}

export function cloneDraft(draft: AccessDraft): AccessDraft {
  return {
    business: { ...draft.business },
    consumer: { ...draft.consumer },
  };
}

export function computePendingChanges(
  baseline: AccessDraft,
  draft: AccessDraft,
): ProposedChange[] {
  const changes: ProposedChange[] = [];
  for (const audience of AUDIENCES) {
    const catalog = DASHBOARD_CATALOG[audience];
    for (const section of catalog.sections) {
      const sectionKey = entityMapKey("section", section.key);
      if (
        Boolean(draft[audience][sectionKey]) !== Boolean(baseline[audience][sectionKey])
      ) {
        changes.push({
          surface: audience,
          entityType: "section",
          entityKey: section.key,
          enabled: Boolean(draft[audience][sectionKey]),
        });
      }
      for (const flat of flattenPages({ ...catalog, sections: [section] })) {
        const key = entityMapKey("page", flat.page.key);
        if (Boolean(draft[audience][key]) !== Boolean(baseline[audience][key])) {
          changes.push({
            surface: audience,
            entityType: "page",
            entityKey: flat.page.key,
            enabled: Boolean(draft[audience][key]),
          });
        }
      }
    }
  }
  return changes;
}

export function draftStatesForPreview(
  audience: Audience,
  draft: AccessDraft,
): DashboardAccessState[] {
  const catalog = DASHBOARD_CATALOG[audience];
  const states: DashboardAccessState[] = [];
  for (const section of catalog.sections) {
    states.push({
      entityType: "section",
      entityKey: section.key,
      enabled: Boolean(draft[audience][entityMapKey("section", section.key)]),
    });
    for (const flat of flattenPages({ ...catalog, sections: [section] })) {
      states.push({
        entityType: "page",
        entityKey: flat.page.key,
        enabled: Boolean(draft[audience][entityMapKey("page", flat.page.key)]),
      });
    }
  }
  return states;
}

export interface PageTreeContext {
  inheritedOff: boolean;
  inheritedOffBy: string | null;
}

export function pageChildren(
  page: CatalogPageDefinition,
): CatalogPageDefinition[] {
  return page.children ?? [];
}

function pageHasCore(page: CatalogPageDefinition): boolean {
  return Boolean(page.core) || (page.children ?? []).some(pageHasCore);
}

export function sectionContainsCore(section: CatalogSectionDefinition): boolean {
  return section.pages.some(pageHasCore);
}

export function flattenAudiencePageLabels(
  audience: Audience,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const flat of flattenPages(DASHBOARD_CATALOG[audience])) {
    map.set(flat.page.key, flat.page.label);
  }
  return map;
}

export function buildPreviewOrigin(previewUrl: string | undefined): string {
  if (previewUrl && /^https?:\/\//i.test(previewUrl)) {
    try {
      return new URL(previewUrl).origin;
    } catch {
      /* fall through */
    }
  }
  return window.location.origin;
}

export function buildPreviewIframeUrl(
  previewUrl: string | undefined,
  token: string,
): string {
  const rawBase =
    previewUrl ||
    import.meta.env.VITE_DASHBOARD_ACCESS_PREVIEW_URL ||
    `${window.location.origin}/dashboard-access-preview`;
  const absoluteBase = /^https?:\/\//i.test(rawBase)
    ? rawBase
    : `${window.location.origin}${rawBase.startsWith("/") ? "" : "/"}${rawBase}`;
  const base = absoluteBase.split("#")[0]?.split("?")[0] ?? absoluteBase;
  return `${base}#pt=${encodeURIComponent(token)}`;
}

export function getAudienceLabel(audience: Audience): string {
  return DASHBOARD_CATALOG[audience].label;
}

export function stateKey(...args: Parameters<typeof buildStateRowKey>): string {
  return buildStateRowKey(...args);
}

export function describeState(enabled: boolean): string {
  return enabled ? "accessible" : "blocked when opened";
}

export function lookupNavPageLabel(audience: Audience, key: string): string {
  const nav = flattenAudiencePageLabels(audience);
  return nav.get(key) ?? key;
}

export { findNavPage };
