// =============================================================================
// @fundordonate/dashboard-access
// Single source of truth for dashboard audiences, navigation catalogs,
// effective-access resolution, change validation and impact calculation.
// Dependency-light and safe to import from both the NestJS API and the web app.
// =============================================================================

export type Audience = "business" | "consumer";
export type AdminAudience = "admin";
export type EntityType = "section" | "page";
export type DashboardStateEntityType = EntityType;

export interface CatalogViewDefinition {
  key: string;
  label: string;
  /** Query-string values that select this view of the owning page. Views are
   *  never independently gateable — the pathname owns the gate. */
  query: Record<string, string>;
}

export interface CatalogPageDefinition {
  key: string;
  label: string;
  icon: string;
  href: string;
  routePatterns: string[];
  aliases?: string[];
  children?: CatalogPageDefinition[];
  /** Always-on lockout-preventing page (or parent of one). */
  core?: boolean;
  hiddenInNav?: boolean;
  description?: string;
  views?: CatalogViewDefinition[];
}

export interface CatalogSectionDefinition {
  key: string;
  label: string;
  icon: string;
  pages: CatalogPageDefinition[];
  hiddenInNav?: boolean;
  description?: string;
}

export interface AudienceCatalog {
  audience: Audience;
  label: string;
  description: string;
  dashboardRoot: string;
  homePageKey: string;
  bottomNavKeys: string[];
  moreSheet: boolean;
  sections: CatalogSectionDefinition[];
}

export interface DashboardAccessState {
  entityType: DashboardStateEntityType;
  entityKey: string;
  enabled: boolean;
}

export type StatesByAudience = Record<Audience, DashboardAccessState[]>;

export interface AudienceSnapshot {
  surface: Audience;
  version: number;
  catalogVersion: string;
  states: DashboardAccessState[];
}

export interface ProposedChange {
  surface: Audience;
  entityType: EntityType;
  entityKey: string;
  enabled: boolean;
}

export interface RawChange {
  surface: Audience;
  entityType: EntityType;
  entityKey: string;
  label: string;
  previousEnabled: boolean;
  nextEnabled: boolean;
}

export interface ImpactPage {
  surface: Audience;
  pageKey: string;
  label: string;
  href: string;
  inherited: boolean;
  inheritedFrom?: {
    entityType: EntityType;
    entityKey: string;
    label: string;
  };
}

export interface EffectiveImpact {
  newlyHidden: ImpactPage[];
  newlyAvailable: ImpactPage[];
}

export interface AccessValidationError {
  code:
    | "DUPLICATE_CHANGE"
    | "UNKNOWN_ACCESS_KEY"
    | "SURFACE_MISMATCH"
    | "CORE_ITEM_LOCKED"
    | "SECTION_NOT_GATEABLE"
    | "INVALID_CHANGE";
  message: string;
  details: Record<string, unknown>;
}

export type ChangeValidationResult =
  | { valid: true }
  | { valid: false; errors: AccessValidationError[] };

export interface ResolvedPageDecision {
  pageKey: string;
  allowed: boolean;
  sectionAllowed: boolean;
  ancestorsAllowed: boolean;
  ownEnabled: boolean;
  reason: "allowed" | "core" | "page_disabled" | "section_disabled" | "ancestor_disabled";
  deniedBy?: {
    entityType: EntityType;
    entityKey: string;
    label: string;
    inherited: boolean;
  } | null;
}

export interface NavPageNode {
  key: string;
  label: string;
  href: string;
  icon: string;
  core: boolean;
  allowed: boolean;
  decision: ResolvedPageDecision;
  children: NavPageNode[];
}

export interface NavSectionNode {
  key: string;
  label: string;
  icon: string;
  locked: boolean;
  allowed: boolean;
  pages: NavPageNode[];
}

export interface ResolvedRoute {
  audience: Audience;
  pageKey: string;
  page: CatalogPageDefinition;
  section: CatalogSectionDefinition;
  ancestors: CatalogPageDefinition[];
  matchedPattern: string;
  isAlias: boolean;
}

export interface CatalogEntityInfo {
  audience: Audience;
  entityType: EntityType;
  entityKey: string;
  label: string;
  href?: string;
  locked: boolean;
  core: boolean;
  section?: CatalogSectionDefinition;
  page?: CatalogPageDefinition;
  ancestors: CatalogPageDefinition[];
}

// -----------------------------------------------------------------------------
// Canonical catalogs
// -----------------------------------------------------------------------------

export const DASHBOARD_CATALOG: Record<Audience, AudienceCatalog> = {
  business: {
    audience: "business",
    label: "Business",
    description: "Business owner portal dashboard navigation.",
    dashboardRoot: "/dashboard",
    homePageKey: "business.overview",
    bottomNavKeys: [
      "business.overview",
      "business.campaign-centre",
      "business.campaigns",
      "business.rewards",
    ],
    moreSheet: true,
    sections: [
      {
        key: "business.section.home",
        label: "Home",
        icon: "home",
        pages: [
          {
            key: "business.overview",
            label: "Overview",
            icon: "home",
            href: "/dashboard",
            routePatterns: ["/dashboard"],
            core: true,
            description: "Business dashboard home and performance overview.",
          },
        ],
      },
      {
        key: "business.section.grow",
        label: "Grow",
        icon: "target",
        description: "Campaigns, contributions, rankings and rewards.",
        pages: [
          {
            key: "business.campaign-centre",
            label: "Campaign Centre",
            icon: "layout-grid",
            href: "/dashboard/campaign-centre",
            routePatterns: ["/dashboard/campaign-centre"],
            description: "Claim approved campaign templates and manage campaign setup.",
            children: [
              {
                key: "business.campaign-setup",
                label: "Campaign Setup",
                icon: "target",
                href: "/dashboard/campaign-setup/:templateId",
                routePatterns: ["/dashboard/campaign-setup/:templateId"],
                hiddenInNav: true,
                description: "Guided setup for a claimed campaign template.",
              },
            ],
          },
          {
            key: "business.campaigns",
            label: "My Campaigns",
            icon: "target",
            href: "/dashboard/campaigns",
            routePatterns: ["/dashboard/campaigns"],
            description: "All campaigns owned by the business.",
            children: [
              {
                key: "business.campaign-detail",
                label: "Campaign Detail",
                icon: "target",
                href: "/dashboard/my-campaigns/:campaignId",
                routePatterns: ["/dashboard/my-campaigns/:campaignId"],
                hiddenInNav: true,
                description: "Detail, answers and reward attachments for a campaign.",
              },
            ],
          },
          {
            key: "business.contributions",
            label: "Contributions",
            icon: "trending-up",
            href: "/dashboard/contributions",
            routePatterns: ["/dashboard/contributions"],
            description: "Contribution ledger received by the business.",
          },
          {
            key: "business.my-contributions",
            label: "My Contributions",
            icon: "heart",
            href: "/dashboard/my-contributions",
            routePatterns: ["/dashboard/my-contributions"],
            description: "Campaigns the signed-in business owner has backed.",
          },
          {
            key: "business.leaderboard",
            label: "Leaderboard",
            icon: "bar-chart",
            href: "/dashboard/leaderboard",
            routePatterns: ["/dashboard/leaderboard"],
            description: "Business rankings by city, local area and national scope.",
          },
          {
            key: "business.rewards",
            label: "Rewards",
            icon: "award",
            href: "/dashboard/rewards",
            routePatterns: ["/dashboard/rewards"],
            description: "Earned and locked business rewards.",
          },
        ],
      },
      {
        key: "business.section.account",
        label: "Account",
        icon: "store",
        description: "Plan, business profile and account preferences.",
        pages: [
          {
            key: "business.plan",
            label: "Plan & Access",
            icon: "credit-card",
            href: "/dashboard/plan",
            routePatterns: ["/dashboard/plan"],
            description: "Business-only membership plan and access-pass purchase page.",
          },
          {
            key: "business.my-business",
            label: "My Business",
            icon: "store",
            href: "/dashboard/my-business",
            routePatterns: ["/dashboard/my-business"],
            core: true,
            description: "Business profile and public directory presence.",
          },
          {
            key: "business.settings",
            label: "Settings",
            icon: "settings",
            href: "/dashboard/settings",
            routePatterns: ["/dashboard/settings"],
            description: "Business notification and account preferences.",
          },
          {
            key: "business.onboarding",
            label: "Business Onboarding",
            icon: "store",
            href: "/dashboard/onboarding",
            routePatterns: ["/dashboard/onboarding"],
            core: true,
            hiddenInNav: true,
            description: "Initial business setup wizard.",
          },
        ],
      },
    ],
  },
  consumer: {
    audience: "consumer",
    label: "Customer",
    description: "Customer / consumer portal dashboard navigation.",
    dashboardRoot: "/consumer",
    homePageKey: "consumer.home",
    bottomNavKeys: [
      "consumer.home",
      "consumer.explore",
      "consumer.rewards",
      "consumer.activity",
      "consumer.you",
    ],
    moreSheet: false,
    sections: [
      {
        key: "consumer.section.home",
        label: "Home",
        icon: "home",
        pages: [
          {
            key: "consumer.home",
            label: "Home",
            icon: "home",
            href: "/consumer",
            routePatterns: ["/consumer"],
            core: true,
            description: "Customer dashboard landing page.",
          },
        ],
      },
      {
        key: "consumer.section.discover",
        label: "Discover",
        icon: "compass",
        pages: [
          {
            key: "consumer.explore",
            label: "Explore",
            icon: "compass",
            href: "/consumer/explore",
            routePatterns: [
              "/consumer/explore",
              "/consumer/explore/city/:citySlug",
              "/consumer/explore/city/:citySlug/area/:areaSlug",
              "/consumer/explore/city/:citySlug/area/:areaSlug/street/:streetSlug",
            ],
            aliases: ["/consumer/campaigns", "/consumer/bookmarks"],
            description: "Discover campaigns and community hubs.",
            children: [
              {
                key: "consumer.explore.campaign",
                label: "Campaign Details",
                icon: "target",
                href: "/consumer/explore/campaign/:slug",
                routePatterns: ["/consumer/explore/campaign/:slug"],
                hiddenInNav: true,
                description: "Campaign detail explored from the customer portal.",
              },
            ],
          },
        ],
      },
      {
        key: "consumer.section.rewards",
        label: "Rewards",
        icon: "gift",
        pages: [
          {
            key: "consumer.rewards",
            label: "Rewards",
            icon: "gift",
            href: "/consumer/rewards",
            routePatterns: ["/consumer/rewards"],
            aliases: ["/consumer/you/rewards"],
            description: "Issued rewards and their lifecycle status.",
            views: [
              { key: "available", label: "Available", query: { tab: "available" } },
              { key: "processing", label: "Processing", query: { tab: "processing" } },
              { key: "redeemed", label: "Redeemed", query: { tab: "redeemed" } },
              { key: "expired", label: "Expired", query: { tab: "expired" } },
            ],
            children: [
              {
                key: "consumer.reward-detail",
                label: "Reward Details",
                icon: "gift",
                href: "/consumer/rewards/:id",
                routePatterns: ["/consumer/rewards/:id"],
                hiddenInNav: true,
                description: "Details for a single issued reward.",
              },
            ],
          },
        ],
      },
      {
        key: "consumer.section.activity",
        label: "Activity",
        icon: "activity",
        pages: [
          {
            key: "consumer.activity",
            label: "Activity",
            icon: "activity",
            href: "/consumer/activity",
            routePatterns: ["/consumer/activity"],
            aliases: ["/consumer/donations", "/consumer/pledges", "/consumer/receipts"],
            description: "Contributions and campaigns supported by the customer.",
            views: [
              { key: "contributions", label: "Contributions", query: { tab: "contributions" } },
            ],
            children: [
              {
                key: "consumer.contribution-detail",
                label: "Contribution Details",
                icon: "activity",
                href: "/consumer/activity/contributions/:id",
                routePatterns: ["/consumer/activity/contributions/:id"],
                hiddenInNav: true,
                description: "Details for a single contribution.",
              },
            ],
          },
        ],
      },
      {
        key: "consumer.section.you",
        label: "You",
        icon: "user",
        description: "Profile, membership, recognition and account preferences.",
        pages: [
          {
            key: "consumer.you",
            label: "You",
            icon: "user",
            href: "/consumer/you",
            routePatterns: ["/consumer/you"],
            description: "Account hub and shortcuts.",
            children: [
              {
                key: "consumer.you.profile",
                label: "Profile",
                icon: "user",
                href: "/consumer/you/profile",
                routePatterns: ["/consumer/you/profile"],
                aliases: ["/consumer/profile"],
                core: true,
                description: "Customer profile and account recovery details.",
              },
              {
                key: "consumer.you.membership",
                label: "Membership",
                icon: "crown",
                href: "/consumer/you/membership",
                routePatterns: ["/consumer/you/membership"],
                description: "Customer membership status.",
              },
              {
                key: "consumer.you.founding-member",
                label: "Founding Member",
                icon: "award",
                href: "/consumer/you/founding-member",
                routePatterns: ["/consumer/you/founding-member"],
                description: "Founding member status and memberships.",
              },
              {
                key: "consumer.you.recognition",
                label: "Recognition",
                icon: "medal",
                href: "/consumer/you/recognition",
                routePatterns: ["/consumer/you/recognition"],
                description: "Milestones and recognition earned.",
              },
              {
                key: "consumer.you.notifications",
                label: "Notifications",
                icon: "bell",
                href: "/consumer/you/notifications",
                routePatterns: ["/consumer/you/notifications"],
                description: "Notification inbox and preferences.",
              },
              {
                key: "consumer.you.settings",
                label: "Settings",
                icon: "settings",
                href: "/consumer/you/settings",
                routePatterns: ["/consumer/you/settings"],
                description: "Customer notification, privacy and communication settings.",
              },
              {
                key: "consumer.you.help",
                label: "Help & Support",
                icon: "help",
                href: "/consumer/you/help",
                routePatterns: ["/consumer/you/help"],
                description: "Help articles and support ticket form.",
              },
            ],
          },
        ],
      },
    ],
  },
};

export const AUDIENCES: Audience[] = ["business", "consumer"];

export const ACCOUNT_MANAGER_PATH = "/dashboard/account-manager";

// -----------------------------------------------------------------------------
// Deterministic catalog version / hash
// -----------------------------------------------------------------------------

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries
    .map(([key, v]) => `${JSON.stringify(key)}:${stableStringify(v)}`)
    .join(",")}}`;
}

function hashString(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ code, 2246822519) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export const CATALOG_VERSION = `v1-${hashString(stableStringify(DASHBOARD_CATALOG))}`;

// -----------------------------------------------------------------------------
// Catalog indexing
// -----------------------------------------------------------------------------

export interface PageIndexEntry {
  audience: Audience;
  page: CatalogPageDefinition;
  section: CatalogSectionDefinition;
  ancestors: CatalogPageDefinition[];
  patterns: Array<{ pattern: string; segments: string[] }>;
  aliases: string[];
}

function compilePattern(pattern: string): string[] {
  const normalized = normalizePathname(pattern);
  return normalized === "/" ? [] : normalized.slice(1).split("/");
}

function buildIndex(): {
  pagesByAudience: Record<Audience, Map<string, PageIndexEntry>>;
  pagesByKey: Map<string, PageIndexEntry>;
  routes: Record<Audience, PageIndexEntry[]>;
  entities: Record<Audience, Map<string, CatalogEntityInfo>>;
  sectionById: Map<string, { audience: Audience; section: CatalogSectionDefinition }>;
} {
  const pagesByAudience: Record<Audience, Map<string, PageIndexEntry>> = {
    business: new Map(),
    consumer: new Map(),
  };
  const pagesByKey = new Map<string, PageIndexEntry>();
  const routes: Record<Audience, PageIndexEntry[]> = {
    business: [],
    consumer: [],
  };
  const entities: Record<Audience, Map<string, CatalogEntityInfo>> = {
    business: new Map(),
    consumer: new Map(),
  };
  const sectionById = new Map<string, { audience: Audience; section: CatalogSectionDefinition }>();

  for (const audience of AUDIENCES) {
    const catalog = DASHBOARD_CATALOG[audience];
    for (const section of catalog.sections) {
      if (sectionById.has(section.key)) {
        throw new Error(`Duplicate section key in dashboard catalog: ${section.key}`);
      }
      if (entities[audience].has(`section:${section.key}`)) {
        throw new Error(`Duplicate section key in ${audience} catalog: ${section.key}`);
      }
      sectionById.set(section.key, { audience, section });

      const lockedSection = section.pages.some((page) => pageContainsCore(page));
      entities[audience].set(`section:${section.key}`, {
        audience,
        entityType: "section",
        entityKey: section.key,
        label: section.label,
        locked: lockedSection,
        core: lockedSection,
        section,
        ancestors: [],
      });

      const visit = (
        page: CatalogPageDefinition,
        ancestors: CatalogPageDefinition[],
      ): void => {
        if (pagesByKey.has(page.key)) {
          throw new Error(`Duplicate page key in dashboard catalog: ${page.key}`);
        }
        if (entities[audience].has(`page:${page.key}`)) {
          throw new Error(`Duplicate page key in ${audience} catalog: ${page.key}`);
        }
        const entry: PageIndexEntry = {
          audience,
          page,
          section,
          ancestors,
          patterns: page.routePatterns.map((pattern) => ({
            pattern,
            segments: compilePattern(pattern),
          })),
          aliases: (page.aliases ?? []).map((alias) => normalizePathname(alias)),
        };
        pagesByAudience[audience].set(page.key, entry);
        pagesByKey.set(page.key, entry);
        routes[audience].push(entry);

        const locked = Boolean(page.core) || pageContainsCore(page);
        entities[audience].set(`page:${page.key}`, {
          audience,
          entityType: "page",
          entityKey: page.key,
          label: page.label,
          href: page.href,
          locked,
          core: Boolean(page.core),
          page,
          section,
          ancestors,
        });

        for (const child of page.children ?? []) {
          visit(child, [...ancestors, page]);
        }
      };

      for (const page of section.pages) {
        visit(page, []);
      }
    }
  }

  return { pagesByAudience, pagesByKey, routes, entities, sectionById };
}

const INDEX = buildIndex();

export function pageContainsCore(page: CatalogPageDefinition): boolean {
  if (page.core) return true;
  return (page.children ?? []).some((child) => pageContainsCore(child));
}

export function normalizePathname(pathname: string): string {
  let path = (pathname || "/").split("?")[0]?.split("#")[0] ?? "/";
  if (!path.startsWith("/")) path = `/${path}`;
  path = path.replace(/\/{2,}/g, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
}

function patternSpecificity(entry: PageIndexEntry, segments: string[]): number {
  let staticCount = 0;
  let dynamicCount = 0;
  for (const segment of segments) {
    if (segment.startsWith(":")) dynamicCount += 1;
    else if (segment !== "*") staticCount += 1;
  }
  return staticCount * 1000 + segments.length * 10 - dynamicCount;
}

function matchSegments(patternSegments: string[], pathSegments: string[]): boolean {
  for (let i = 0; i < patternSegments.length; i += 1) {
    const pattern = patternSegments[i];
    if (pattern === "*") return true;
    const actual = pathSegments[i];
    if (actual === undefined) return false;
    if (pattern.startsWith(":")) {
      if (!actual) return false;
    } else if (pattern !== actual) {
      return false;
    }
  }
  return patternSegments.length === pathSegments.length;
}

export function resolveRoute(audience: Audience, pathname: string): ResolvedRoute | null {
  const normalized = normalizePathname(pathname);
  const pathSegments = normalized === "/" ? [] : normalized.slice(1).split("/");
  const catalog = DASHBOARD_CATALOG[audience];

  // Aliases/legacy redirects resolve to the owning page so a redirect cannot
  // bypass an access gate.
  for (const page of flattenPages(catalog)) {
    const entry = INDEX.pagesByAudience[audience].get(page.page.key);
    if (!entry) continue;
    if (entry.aliases.includes(normalized)) {
      return {
        audience,
        pageKey: entry.page.key,
        page: entry.page,
        section: entry.section,
        ancestors: entry.ancestors,
        matchedPattern: normalized,
        isAlias: true,
      };
    }
  }

  let best: { entry: PageIndexEntry; pattern: string; score: number } | null = null;
  for (const entry of INDEX.routes[audience]) {
    for (const compiled of entry.patterns) {
      if (matchSegments(compiled.segments, pathSegments)) {
        const score = patternSpecificity(entry, compiled.segments);
        if (
          !best ||
          score > best.score ||
          (score === best.score && compiled.pattern.length > best.pattern.length)
        ) {
          best = { entry, pattern: compiled.pattern, score };
        }
      }
    }
  }

  if (!best) return null;
  return {
    audience,
    pageKey: best.entry.page.key,
    page: best.entry.page,
    section: best.entry.section,
    ancestors: best.entry.ancestors,
    matchedPattern: best.pattern,
    isAlias: false,
  };
}

export interface FlattenedPage {
  page: CatalogPageDefinition;
  section: CatalogSectionDefinition;
  ancestors: CatalogPageDefinition[];
}

export function flattenPages(catalog: AudienceCatalog): FlattenedPage[] {
  const out: FlattenedPage[] = [];
  const visit = (
    page: CatalogPageDefinition,
    section: CatalogSectionDefinition,
    ancestors: CatalogPageDefinition[],
  ) => {
    out.push({ page, section, ancestors });
    for (const child of page.children ?? []) {
      visit(child, section, [...ancestors, page]);
    }
  };
  for (const section of catalog.sections) {
    for (const page of section.pages) visit(page, section, []);
  }
  return out;
}

export function getCatalog(audience: Audience): AudienceCatalog {
  return DASHBOARD_CATALOG[audience];
}

export function getEntityInfo(
  audience: Audience,
  entityType: EntityType,
  entityKey: string,
): CatalogEntityInfo | null {
  return INDEX.entities[audience].get(`${entityType}:${entityKey}`) ?? null;
}

export function findEntityAnyAudience(
  entityType: EntityType,
  entityKey: string,
): CatalogEntityInfo | null {
  for (const audience of AUDIENCES) {
    const found = INDEX.entities[audience].get(`${entityType}:${entityKey}`);
    if (found) return found;
  }
  return null;
}

export function pageExistsInAudience(audience: Audience, pageKey: string): boolean {
  return INDEX.pagesByAudience[audience].has(pageKey);
}

export function getPageLabel(audience: Audience, pageKey: string): string | null {
  return INDEX.pagesByAudience[audience].get(pageKey)?.page.label ?? null;
}

export function listCatalogEntityKeys(audience: Audience): {
  sections: string[];
  pages: string[];
} {
  const sections: string[] = [];
  const pages: string[] = [];
  for (const section of DASHBOARD_CATALOG[audience].sections) {
    sections.push(section.key);
    for (const flat of flattenPages({ ...DASHBOARD_CATALOG[audience], sections: [section] })) {
      pages.push(flat.page.key);
    }
  }
  return { sections, pages };
}

// -----------------------------------------------------------------------------
// Role -> audience mapping (server authoritative)
// -----------------------------------------------------------------------------

export type AudienceResolution = Audience | AdminAudience | null;

export function roleToAudience(role: string | null | undefined): AudienceResolution {
  if (!role) return null;
  const normalized = role.trim().toLowerCase();
  if (normalized === "admin") return "admin";
  if (normalized === "business" || normalized === "fundraiser") return "business";
  if (
    normalized === "donor" ||
    normalized === "backer" ||
    normalized === "collaborator" ||
    normalized === "consumer" ||
    normalized === "customer"
  ) {
    return "consumer";
  }
  return null;
}

export function resolveAudienceForUser(identity: {
  role?: string | null;
  userType?: string | null;
}): AudienceResolution {
  const userType = identity.userType?.trim().toLowerCase();
  const roleAudience = roleToAudience(identity.role);
  if (userType === "admin" || roleAudience === "admin") return "admin";
  if (userType === "business") return "business";
  if (userType === "consumer" || userType === "customer") return "consumer";
  return roleAudience;
}

export function dashboardHomeForAudience(audience: Audience): string {
  return DASHBOARD_CATALOG[audience].dashboardRoot;
}

// -----------------------------------------------------------------------------
// State maps and effective decisions
// -----------------------------------------------------------------------------

export function stateMapKey(entityType: EntityType, entityKey: string): string {
  return `${entityType}:${entityKey}`;
}

export function statesToMap(states: readonly DashboardAccessState[]): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const state of states) {
    if (state && (state.entityType === "section" || state.entityType === "page")) {
      map.set(stateMapKey(state.entityType, state.entityKey), Boolean(state.enabled));
    }
  }
  return map;
}

function stateEnabled(map: Map<string, boolean>, entityType: EntityType, entityKey: string): boolean {
  return map.get(stateMapKey(entityType, entityKey)) !== false;
}

function pageLocked(page: CatalogPageDefinition): boolean {
  return Boolean(page.core) || pageContainsCore(page);
}

function sectionLocked(section: CatalogSectionDefinition): boolean {
  return section.pages.some((page) => pageContainsCore(page));
}

export function evaluatePageDecision(
  audience: Audience,
  pageKey: string,
  statesInput: readonly DashboardAccessState[] | Map<string, boolean>,
): ResolvedPageDecision {
  const entry = INDEX.pagesByAudience[audience].get(pageKey);
  if (!entry) {
    return {
      pageKey,
      allowed: false,
      sectionAllowed: false,
      ancestorsAllowed: false,
      ownEnabled: false,
      reason: "page_disabled",
      deniedBy: null,
    };
  }
  const states = statesInput instanceof Map ? statesInput : statesToMap(statesInput);
  const { page, section, ancestors } = entry;

  if (page.core) {
    return {
      pageKey,
      allowed: true,
      sectionAllowed: true,
      ancestorsAllowed: true,
      ownEnabled: true,
      reason: "core",
      deniedBy: null,
    };
  }

  const ownEnabled = pageLocked(page)
    ? true
    : stateEnabled(states, "page", page.key);
  const sectionEnabled = sectionLocked(section)
    ? true
    : stateEnabled(states, "section", section.key);

  let ancestorsAllowed = true;
  let blockedAncestor: CatalogPageDefinition | null = null;
  for (const ancestor of ancestors) {
    if (pageLocked(ancestor)) continue;
    if (!stateEnabled(states, "page", ancestor.key)) {
      ancestorsAllowed = false;
      blockedAncestor = ancestor;
      break;
    }
  }

  // A page that contains a core child is always-on so the core child can never
  // be locked out through its parent.
  if (pageLocked(page)) {
    return {
      pageKey,
      allowed: true,
      sectionAllowed: sectionEnabled,
      ancestorsAllowed,
      ownEnabled: true,
      reason: "core",
      deniedBy: null,
    };
  }

  if (!sectionEnabled) {
    return {
      pageKey,
      allowed: false,
      sectionAllowed: false,
      ancestorsAllowed,
      ownEnabled,
      reason: "section_disabled",
      deniedBy: {
        entityType: "section",
        entityKey: section.key,
        label: section.label,
        inherited: true,
      },
    };
  }

  if (!ancestorsAllowed && blockedAncestor) {
    return {
      pageKey,
      allowed: false,
      sectionAllowed: true,
      ancestorsAllowed: false,
      ownEnabled,
      reason: "ancestor_disabled",
      deniedBy: {
        entityType: "page",
        entityKey: blockedAncestor.key,
        label: blockedAncestor.label,
        inherited: true,
      },
    };
  }

  if (!ownEnabled) {
    return {
      pageKey,
      allowed: false,
      sectionAllowed: true,
      ancestorsAllowed: true,
      ownEnabled: false,
      reason: "page_disabled",
      deniedBy: {
        entityType: "page",
        entityKey: page.key,
        label: page.label,
        inherited: false,
      },
    };
  }

  return {
    pageKey,
    allowed: true,
    sectionAllowed: true,
    ancestorsAllowed: true,
    ownEnabled: true,
    reason: "allowed",
    deniedBy: null,
  };
}

export function buildNavigationTree(
  audience: Audience,
  statesInput: readonly DashboardAccessState[] | Map<string, boolean>,
): NavSectionNode[] {
  const catalog = DASHBOARD_CATALOG[audience];
  const states = statesInput instanceof Map ? statesInput : statesToMap(statesInput);

  const buildPage = (
    page: CatalogPageDefinition,
    ancestors: CatalogPageDefinition[],
  ): NavPageNode | null => {
    if (page.hiddenInNav) return null;
    const decision = evaluatePageDecision(audience, page.key, states);
    const children = (page.children ?? [])
      .map((child) => buildPage(child, [...ancestors, page]))
      .filter((node): node is NavPageNode => node !== null);
    return {
      key: page.key,
      label: page.label,
      href: page.href,
      icon: page.icon,
      core: pageLocked(page),
      allowed: decision.allowed,
      decision,
      children,
    };
  };

  return catalog.sections
    .filter((section) => !section.hiddenInNav)
    .map((section) => {
      const locked = sectionLocked(section);
      const allowed = locked ? true : stateEnabled(states, "section", section.key);
      const pages = section.pages
        .map((page) => buildPage(page, []))
        .filter((node): node is NavPageNode => node !== null);
      return {
        key: section.key,
        label: section.label,
        icon: section.icon,
        locked,
        allowed,
        pages,
      };
    });
}

export function findNavPage(
  sections: NavSectionNode[],
  pageKey: string,
): { section: NavSectionNode; page: NavPageNode } | null {
  const visit = (
    section: NavSectionNode,
    page: NavPageNode,
  ): { section: NavSectionNode; page: NavPageNode } | null => {
    if (page.key === pageKey) return { section, page };
    for (const child of page.children) {
      const found = visit(section, child);
      if (found) return found;
    }
    return null;
  };
  for (const section of sections) {
    for (const page of section.pages) {
      const found = visit(section, page);
      if (found) return found;
    }
  }
  return null;
}

// -----------------------------------------------------------------------------
// Change validation, diffing and impact
// -----------------------------------------------------------------------------

export function validateChanges(changes: readonly ProposedChange[]): ChangeValidationResult {
  const errors: AccessValidationError[] = [];
  const seen = new Set<string>();

  for (const change of changes) {
    if (!change || typeof change !== "object") {
      errors.push({
        code: "INVALID_CHANGE",
        message: "Change entries must be objects",
        details: {},
      });
      continue;
    }
    const { surface, entityType, entityKey, enabled } = change;
    if (
      (surface !== "business" && surface !== "consumer") ||
      (entityType !== "section" && entityType !== "page") ||
      typeof entityKey !== "string" ||
      !entityKey ||
      typeof enabled !== "boolean"
    ) {
      errors.push({
        code: "INVALID_CHANGE",
        message: "Change entry is malformed",
        details: {
          surface,
          entityType,
          entityKey,
        },
      });
      continue;
    }

    const keyId = `${surface}:${entityType}:${entityKey}`;
    if (seen.has(keyId)) {
      errors.push({
        code: "DUPLICATE_CHANGE",
        message: `Duplicate change for ${entityType} '${entityKey}' on ${surface}`,
        details: { surface, entityType, entityKey },
      });
      continue;
    }
    seen.add(keyId);

    const info = getEntityInfo(surface, entityType, entityKey);
    if (!info) {
      const other = findEntityAnyAudience(entityType, entityKey);
      if (other && other.audience !== surface) {
        errors.push({
          code: "SURFACE_MISMATCH",
          message: `'${entityKey}' does not belong to the ${surface} catalog`,
          details: {
            surface,
            entityType,
            entityKey,
            belongsTo: other.audience,
          },
        });
      } else {
        errors.push({
          code: "UNKNOWN_ACCESS_KEY",
          message: `Unknown ${entityType} key '${entityKey}' for ${surface}`,
          details: { surface, entityType, entityKey },
        });
      }
      continue;
    }

    if (entityType === "page") {
      if (info.locked) {
        const pageHasCoreChild =
          !info.page?.core && Boolean(info.page && pageContainsCore(info.page));
        errors.push({
          code: "CORE_ITEM_LOCKED",
          message: pageHasCoreChild
            ? `'${info.label}' contains always-on pages and cannot be disabled`
            : `'${info.label}' is always-on and cannot be disabled`,
          details: {
            surface,
            entityType,
            entityKey,
            pageKey: entityKey,
            reason: pageHasCoreChild ? "contains_core" : "core",
          },
        });
      }
    } else if (info.locked) {
      errors.push({
        code: "SECTION_NOT_GATEABLE",
        message: `Section '${info.label}' contains always-on pages and cannot be disabled`,
        details: {
          surface,
          entityType,
          entityKey,
          sectionKey: entityKey,
          reason: "contains_core",
        },
      });
    }
  }

  return errors.length === 0 ? { valid: true } : { valid: false, errors };
}

export function defaultStatesForAudience(audience: Audience): DashboardAccessState[] {
  const states: DashboardAccessState[] = [];
  const catalog = DASHBOARD_CATALOG[audience];
  for (const section of catalog.sections) {
    states.push({ entityType: "section", entityKey: section.key, enabled: true });
    for (const flat of flattenPages({ ...catalog, sections: [section] })) {
      states.push({ entityType: "page", entityKey: flat.page.key, enabled: true });
    }
  }
  return states;
}

export function normalizeStatesByAudience(
  input?: Partial<StatesByAudience> | null,
): StatesByAudience {
  return {
    business: Array.isArray(input?.business) ? input!.business! : [],
    consumer: Array.isArray(input?.consumer) ? input!.consumer! : [],
  };
}

function currentEnabled(
  maps: Record<Audience, Map<string, boolean>>,
  surface: Audience,
  entityType: EntityType,
  entityKey: string,
): boolean {
  return stateEnabled(maps[surface], entityType, entityKey);
}

export function applyChanges(
  current: Partial<StatesByAudience> | null | undefined,
  changes: readonly ProposedChange[],
): {
  statesByAudience: StatesByAudience;
  rawChanges: RawChange[];
} {
  const normalized = normalizeStatesByAudience(current);
  const maps: Record<Audience, Map<string, boolean>> = {
    business: statesToMap(normalized.business),
    consumer: statesToMap(normalized.consumer),
  };
  const rawChanges: RawChange[] = [];

  for (const change of changes) {
    const previous = currentEnabled(
      maps,
      change.surface,
      change.entityType,
      change.entityKey,
    );
    if (previous === change.enabled) continue;
    maps[change.surface].set(
      stateMapKey(change.entityType, change.entityKey),
      change.enabled,
    );
    const info = getEntityInfo(change.surface, change.entityType, change.entityKey);
    rawChanges.push({
      surface: change.surface,
      entityType: change.entityType,
      entityKey: change.entityKey,
      label: info?.label ?? change.entityKey,
      previousEnabled: previous,
      nextEnabled: change.enabled,
    });
  }

  const statesByAudience: StatesByAudience = {
    business: [],
    consumer: [],
  };
  for (const audience of AUDIENCES) {
    for (const [mapKey, enabled] of maps[audience].entries()) {
      const separator = mapKey.indexOf(":");
      const entityType = mapKey.slice(0, separator) as EntityType;
      const entityKey = mapKey.slice(separator + 1);
      statesByAudience[audience].push({ entityType, entityKey, enabled });
    }
  }
  return { statesByAudience, rawChanges };
}

export function computeEffectiveImpact(
  before: Partial<StatesByAudience> | null | undefined,
  after: Partial<StatesByAudience> | null | undefined,
): EffectiveImpact {
  const beforeNormalized = normalizeStatesByAudience(before);
  const afterNormalized = normalizeStatesByAudience(after);
  const beforeMaps: Record<Audience, Map<string, boolean>> = {
    business: statesToMap(beforeNormalized.business),
    consumer: statesToMap(beforeNormalized.consumer),
  };
  const afterMaps: Record<Audience, Map<string, boolean>> = {
    business: statesToMap(afterNormalized.business),
    consumer: statesToMap(afterNormalized.consumer),
  };

  const newlyHidden: ImpactPage[] = [];
  const newlyAvailable: ImpactPage[] = [];

  for (const audience of AUDIENCES) {
    const catalog = DASHBOARD_CATALOG[audience];
    for (const flat of flattenPages(catalog)) {
      const page = flat.page;
      const beforeDecision = evaluatePageDecision(audience, page.key, beforeMaps[audience]);
      const afterDecision = evaluatePageDecision(audience, page.key, afterMaps[audience]);
      if (beforeDecision.allowed === afterDecision.allowed) continue;

      const locked = pageLocked(page);
      const ownBefore = locked
        ? true
        : currentEnabled(beforeMaps, audience, "page", page.key);
      const ownAfter = locked
        ? true
        : currentEnabled(afterMaps, audience, "page", page.key);
      const inherited = ownBefore === ownAfter;
      const cause = beforeDecision.allowed
        ? afterDecision.deniedBy
        : beforeDecision.deniedBy;

      const item: ImpactPage = {
        surface: audience,
        pageKey: page.key,
        label: page.label,
        href: page.href,
        inherited,
        ...(inherited && cause
          ? {
              inheritedFrom: {
                entityType: cause.entityType,
                entityKey: cause.entityKey,
                label: cause.label,
              },
            }
          : {}),
      };

      if (beforeDecision.allowed && !afterDecision.allowed) {
        newlyHidden.push(item);
      } else {
        newlyAvailable.push(item);
      }
    }
  }

  return { newlyHidden, newlyAvailable };
}

export function buildStateRowKey(surface: Audience, entityType: EntityType, entityKey: string): string {
  return `${surface}:${entityType}:${entityKey}`;
}
