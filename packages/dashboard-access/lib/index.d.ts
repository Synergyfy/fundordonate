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
    code: "DUPLICATE_CHANGE" | "UNKNOWN_ACCESS_KEY" | "SURFACE_MISMATCH" | "CORE_ITEM_LOCKED" | "SECTION_NOT_GATEABLE" | "INVALID_CHANGE";
    message: string;
    details: Record<string, unknown>;
}
export type ChangeValidationResult = {
    valid: true;
} | {
    valid: false;
    errors: AccessValidationError[];
};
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
export declare const DASHBOARD_CATALOG: Record<Audience, AudienceCatalog>;
export declare const AUDIENCES: Audience[];
export declare const ACCOUNT_MANAGER_PATH = "/dashboard/account-manager";
export declare const CATALOG_VERSION: string;
export interface PageIndexEntry {
    audience: Audience;
    page: CatalogPageDefinition;
    section: CatalogSectionDefinition;
    ancestors: CatalogPageDefinition[];
    patterns: Array<{
        pattern: string;
        segments: string[];
    }>;
    aliases: string[];
}
export declare function pageContainsCore(page: CatalogPageDefinition): boolean;
export declare function normalizePathname(pathname: string): string;
export declare function resolveRoute(audience: Audience, pathname: string): ResolvedRoute | null;
export interface FlattenedPage {
    page: CatalogPageDefinition;
    section: CatalogSectionDefinition;
    ancestors: CatalogPageDefinition[];
}
export declare function flattenPages(catalog: AudienceCatalog): FlattenedPage[];
export declare function getCatalog(audience: Audience): AudienceCatalog;
export declare function getEntityInfo(audience: Audience, entityType: EntityType, entityKey: string): CatalogEntityInfo | null;
export declare function findEntityAnyAudience(entityType: EntityType, entityKey: string): CatalogEntityInfo | null;
export declare function pageExistsInAudience(audience: Audience, pageKey: string): boolean;
export declare function getPageLabel(audience: Audience, pageKey: string): string | null;
export declare function listCatalogEntityKeys(audience: Audience): {
    sections: string[];
    pages: string[];
};
export type AudienceResolution = Audience | AdminAudience | null;
export declare function roleToAudience(role: string | null | undefined): AudienceResolution;
export declare function resolveAudienceForUser(identity: {
    role?: string | null;
    userType?: string | null;
}): AudienceResolution;
export declare function dashboardHomeForAudience(audience: Audience): string;
export declare function stateMapKey(entityType: EntityType, entityKey: string): string;
export declare function statesToMap(states: readonly DashboardAccessState[]): Map<string, boolean>;
export declare function evaluatePageDecision(audience: Audience, pageKey: string, statesInput: readonly DashboardAccessState[] | Map<string, boolean>): ResolvedPageDecision;
export declare function buildNavigationTree(audience: Audience, statesInput: readonly DashboardAccessState[] | Map<string, boolean>): NavSectionNode[];
export declare function findNavPage(sections: NavSectionNode[], pageKey: string): {
    section: NavSectionNode;
    page: NavPageNode;
} | null;
export declare function validateChanges(changes: readonly ProposedChange[]): ChangeValidationResult;
export declare function defaultStatesForAudience(audience: Audience): DashboardAccessState[];
export declare function normalizeStatesByAudience(input?: Partial<StatesByAudience> | null): StatesByAudience;
export declare function applyChanges(current: Partial<StatesByAudience> | null | undefined, changes: readonly ProposedChange[]): {
    statesByAudience: StatesByAudience;
    rawChanges: RawChange[];
};
export declare function computeEffectiveImpact(before: Partial<StatesByAudience> | null | undefined, after: Partial<StatesByAudience> | null | undefined): EffectiveImpact;
export declare function buildStateRowKey(surface: Audience, entityType: EntityType, entityKey: string): string;
