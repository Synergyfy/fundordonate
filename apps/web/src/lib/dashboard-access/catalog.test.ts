import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  CATALOG_VERSION,
  DASHBOARD_CATALOG,
  applyChanges,
  buildNavigationTree,
  computeEffectiveImpact,
  defaultStatesForAudience,
  evaluatePageDecision,
  findNavPage,
  flattenPages,
  getCatalog,
  getEntityInfo,
  normalizePathname,
  resolveAudienceForUser,
  resolveRoute,
  statesToMap,
  validateChanges,
  type DashboardAccessState,
  type ProposedChange,
} from "@fundordonate/dashboard-access";

function findPage(nav: ReturnType<typeof buildNavigationTree>, key: string) {
  return findNavPage(nav, key)?.page ?? null;
}

function disabledState(
  audience: "business" | "consumer",
  entityType: "section" | "page",
  entityKey: string,
): DashboardAccessState[] {
  return defaultStatesForAudience(audience).map((state) =>
    state.entityType === entityType && state.entityKey === entityKey
      ? { ...state, enabled: false }
      : state,
  );
}

describe("dashboard access catalog", () => {
  it("has stable catalog version derived from the catalog", () => {
    expect(CATALOG_VERSION).toMatch(/^v1-[0-9a-f]{16}$/);
    expect(CATALOG_VERSION).toBe(CATALOG_VERSION.trim());
  });

  it("defines exact navigation labels per audience", () => {
    const businessNav = buildNavigationTree(
      "business",
      defaultStatesForAudience("business"),
    );
    const consumerNav = buildNavigationTree(
      "consumer",
      defaultStatesForAudience("consumer"),
    );

    expect(businessNav.map((section) => section.label)).toEqual([
      "Home",
      "Grow",
      "Account",
    ]);
    expect(businessNav.flatMap((s) => s.pages.map((p) => p.label))).toEqual([
      "Overview",
      "Campaign Centre",
      "My Campaigns",
      "Contributions",
      "My Contributions",
      "Leaderboard",
      "Rewards",
      "Plan & Access",
      "My Business",
      "Settings",
    ]);

    expect(consumerNav.map((section) => section.label)).toEqual([
      "Home",
      "Discover",
      "Rewards",
      "Activity",
      "You",
    ]);
    expect(consumerNav.flatMap((s) => s.pages.map((p) => p.label))).toEqual([
      "Home",
      "Explore",
      "Rewards",
      "Activity",
      "You",
    ]);
    expect(
      consumerNav
        .flatMap((s) => s.pages)
        .find((page) => page.key === "consumer.you")?.children.map((c) => c.label),
    ).toEqual([
      "Profile",
      "Membership",
      "Founding Member",
      "Recognition",
      "Notifications",
      "Settings",
      "Help & Support",
    ]);
  });

  it("keeps disabled pages and sections in navigation with allowed:false, omitting only hiddenInNav pages", () => {
    const states: DashboardAccessState[] = defaultStatesForAudience("business").map(
      (state) => {
        if (state.entityType === "section" && state.entityKey === "business.section.grow") {
          return { ...state, enabled: false };
        }
        if (state.entityType === "page" && state.entityKey === "business.campaigns") {
          return { ...state, enabled: false };
        }
        return state;
      },
    );
    const nav = buildNavigationTree("business", states);
    const grow = nav.find((section) => section.key === "business.section.grow");
    expect(grow).toBeTruthy();
    expect(grow?.allowed).toBe(false);
    expect(grow?.pages.map((page) => page.key)).toContain("business.campaigns");
    expect(grow?.pages.map((page) => page.key)).not.toContain("business.onboarding");
    expect(findPage(nav, "business.campaigns")?.allowed).toBe(false);
    expect(findPage(nav, "business.campaign-centre")?.allowed).toBe(false);
    // Hidden internal pages stay out of nav.
    expect(findPage(nav, "business.campaign-setup")).toBeNull();
    // Core pages in locked sections remain visible and allowed.
    expect(findPage(nav, "business.overview")?.allowed).toBe(true);
    expect(findPage(nav, "business.my-business")?.allowed).toBe(true);
    const account = nav.find((section) => section.key === "business.section.account");
    expect(account?.locked).toBe(true);
    expect(account?.allowed).toBe(true);

    const consumerStates: DashboardAccessState[] = defaultStatesForAudience("consumer").map(
      (state) =>
        state.entityType === "page" && state.entityKey === "consumer.activity"
          ? { ...state, enabled: false }
          : state,
    );
    const consumerNav = buildNavigationTree("consumer", consumerStates);
    expect(findPage(consumerNav, "consumer.activity")?.allowed).toBe(false);
    expect(consumerNav.flatMap((s) => s.pages).map((p) => p.key)).toContain(
      "consumer.activity",
    );
    expect(findPage(consumerNav, "consumer.contribution-detail")).toBeNull();
    expect(findPage(consumerNav, "consumer.you.profile")?.allowed).toBe(true);
  });

  it("keeps business-only pages out of the consumer catalog", () => {
    for (const key of [
      "business.plan",
      "business.campaign-centre",
      "business.my-business",
      "business.leaderboard",
    ]) {
      expect(getEntityInfo("consumer", "page", key)).toBeNull();
      expect(getCatalog("consumer").sections.some((s) => s.pages.some((p) => p.key === key))).toBe(false);
    }
    expect(resolveRoute("consumer", "/dashboard/plan")).toBeNull();
    expect(resolveRoute("business", "/dashboard/plan")?.pageKey).toBe("business.plan");

    const result = validateChanges([
      {
        surface: "consumer",
        entityType: "page",
        entityKey: "business.plan",
        enabled: false,
      },
    ]);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors[0]?.code).toBe("SURFACE_MISMATCH");
      expect(result.errors[0]?.details).toMatchObject({ entityKey: "business.plan" });
    }
  });

  it("does not duplicate route ownership across audiences and only shares valid entries", () => {
    for (const audience of ["business", "consumer"] as const) {
      const ownerBySample = new Map<string, string>();
      for (const flat of flattenPages(getCatalog(audience))) {
        const routes = [
          ...flat.page.routePatterns.map((pattern) => ({
            pattern,
            alias: false,
          })),
          ...(flat.page.aliases ?? []).map((pattern) => ({
            pattern,
            alias: true,
          })),
        ];
        for (const { pattern } of routes) {
          const sample = pattern.replace(/:[A-Za-z0-9_]+/g, "sample-value");
          const resolved = resolveRoute(audience, sample);
          expect(resolved, `${audience} ${pattern} should resolve`).toBeTruthy();
          expect(resolved?.pageKey).toBe(flat.page.key);
          const existing = ownerBySample.get(sample);
          if (existing) expect(existing).toBe(flat.page.key);
          ownerBySample.set(sample, flat.page.key);
        }
      }
    }
    // No duplicate page keys globally.
    const keys = new Set<string>();
    for (const audience of ["business", "consumer"] as const) {
      for (const flat of flattenPages(getCatalog(audience))) {
        expect(keys.has(flat.page.key)).toBe(false);
        keys.add(flat.page.key);
      }
    }
  });

  it("protects core pages, locked parents and sections containing core pages", () => {
    for (const change of [
      { surface: "business", entityType: "page", entityKey: "business.overview", enabled: false },
      { surface: "business", entityType: "page", entityKey: "business.onboarding", enabled: false },
      { surface: "business", entityType: "page", entityKey: "business.my-business", enabled: false },
      { surface: "consumer", entityType: "page", entityKey: "consumer.home", enabled: false },
      { surface: "consumer", entityType: "page", entityKey: "consumer.you.profile", enabled: false },
      { surface: "consumer", entityType: "page", entityKey: "consumer.you", enabled: false },
    ] as ProposedChange[]) {
      const result = validateChanges([change]);
      expect(result.valid, JSON.stringify(change)).toBe(false);
      if (!result.valid) {
        expect(result.errors[0]?.code).toBe("CORE_ITEM_LOCKED");
        expect(result.errors[0]?.details.pageKey).toBe(change.entityKey);
      }
    }
    for (const change of [
      { surface: "business", entityType: "section", entityKey: "business.section.home", enabled: false },
      { surface: "business", entityType: "section", entityKey: "business.section.account", enabled: false },
      { surface: "consumer", entityType: "section", entityKey: "consumer.section.you", enabled: false },
    ] as ProposedChange[]) {
      const result = validateChanges([change]);
      expect(result.valid, JSON.stringify(change)).toBe(false);
      if (!result.valid) {
        expect(result.errors[0]?.code).toBe("SECTION_NOT_GATEABLE");
        expect(result.errors[0]?.details.sectionKey).toBe(change.entityKey);
      }
    }
    // Resolver ignores stale false rows for core/locked entities.
    const states = defaultStatesForAudience("consumer").map((state) =>
      state.entityKey === "consumer.you.profile" ||
      state.entityKey === "consumer.you" ||
      state.entityKey === "consumer.you.membership"
        ? { ...state, enabled: false }
        : state,
    );
    const map = statesToMap(states);
    expect(evaluatePageDecision("consumer", "consumer.you.profile", map).allowed).toBe(true);
    expect(evaluatePageDecision("consumer", "consumer.you", map).allowed).toBe(true);
    expect(evaluatePageDecision("consumer", "consumer.you.membership", map).allowed).toBe(false);
  });

  it("enforces section and ancestor inheritance and restores individual child settings", () => {
    // Turn one child page off, then turn its section off and back on.
    const step1 = applyChanges(
      {
        business: defaultStatesForAudience("business"),
        consumer: defaultStatesForAudience("consumer"),
      },
      [
        {
          surface: "business",
          entityType: "page",
          entityKey: "business.contributions",
          enabled: false,
        },
        {
          surface: "business",
          entityType: "page",
          entityKey: "business.campaign-centre",
          enabled: false,
        },
      ],
    );
    expect(step1.rawChanges).toHaveLength(2);
    const mapAfter1 = statesToMap(step1.statesByAudience.business);
    expect(evaluatePageDecision("business", "business.contributions", mapAfter1).allowed).toBe(false);
    expect(evaluatePageDecision("business", "business.campaign-setup", mapAfter1)).toMatchObject({
      allowed: false,
      reason: "ancestor_disabled",
    });

    const step2 = applyChanges(step1.statesByAudience, [
      {
        surface: "business",
        entityType: "section",
        entityKey: "business.section.grow",
        enabled: false,
      },
    ]);
    const mapAfter2 = statesToMap(step2.statesByAudience.business);
    expect(evaluatePageDecision("business", "business.rewards", mapAfter2)).toMatchObject({
      allowed: false,
      reason: "section_disabled",
    });
    // Individual settings are preserved in state while section is off.
    expect(mapAfter2.get("page:business.contributions")).toBe(false);
    expect(mapAfter2.get("page:business.rewards")).toBe(true);
    expect(mapAfter2.get("page:business.campaign-centre")).toBe(false);

    const step3 = applyChanges(step2.statesByAudience, [
      {
        surface: "business",
        entityType: "section",
        entityKey: "business.section.grow",
        enabled: true,
      },
    ]);
    const mapAfter3 = statesToMap(step3.statesByAudience.business);
    expect(evaluatePageDecision("business", "business.rewards", mapAfter3).allowed).toBe(true);
    expect(evaluatePageDecision("business", "business.campaigns", mapAfter3).allowed).toBe(true);
    expect(evaluatePageDecision("business", "business.contributions", mapAfter3)).toMatchObject({
      allowed: false,
      reason: "page_disabled",
    });
    expect(evaluatePageDecision("business", "business.campaign-centre", mapAfter3).allowed).toBe(false);
  });

  it("matches query variants, trailing slashes, aliases and dynamic routes", () => {
    expect(resolveRoute("business", "/dashboard/")?.pageKey).toBe("business.overview");
    expect(resolveRoute("business", "/dashboard/contributions/?tab=all#top")?.pageKey).toBe(
      "business.contributions",
    );
    expect(resolveRoute("business", "/dashboard/campaign-setup/tpl-123?campaign=c1")?.pageKey).toBe(
      "business.campaign-setup",
    );
    expect(resolveRoute("business", "/dashboard/my-campaigns/camp-1")?.pageKey).toBe(
      "business.campaign-detail",
    );
    expect(resolveRoute("consumer", "/consumer/")?.pageKey).toBe("consumer.home");
    expect(resolveRoute("consumer", "/consumer/explore/city/manchester")?.pageKey).toBe(
      "consumer.explore",
    );
    expect(
      resolveRoute("consumer", "/consumer/explore/city/manchester/area/nq/street/oldham")?.pageKey,
    ).toBe("consumer.explore");
    expect(resolveRoute("consumer", "/consumer/explore/campaign/my-campaign")?.pageKey).toBe(
      "consumer.explore.campaign",
    );
    expect(resolveRoute("consumer", "/consumer/rewards/abc")?.pageKey).toBe(
      "consumer.reward-detail",
    );
    expect(resolveRoute("consumer", "/consumer/rewards?tab=available")?.pageKey).toBe(
      "consumer.rewards",
    );
    expect(resolveRoute("consumer", "/consumer/activity/contributions/123")?.pageKey).toBe(
      "consumer.contribution-detail",
    );
    expect(resolveRoute("consumer", "/consumer/donations")?.pageKey).toBe("consumer.activity");
    expect(resolveRoute("consumer", "/consumer/you/rewards")).toMatchObject({
      pageKey: "consumer.rewards",
      isAlias: true,
    });
    expect(resolveRoute("consumer", "/consumer/profile")).toMatchObject({
      pageKey: "consumer.you.profile",
      isAlias: true,
    });
    expect(resolveRoute("consumer", "/consumer/not-a-page")).toBeNull();
    expect(normalizePathname("/consumer/activity/?tab=x#y")).toBe("/consumer/activity");
  });

  it("computes deduplicated effective impact with inherited flags", () => {
    const before = {
      business: defaultStatesForAudience("business"),
      consumer: defaultStatesForAudience("consumer"),
    };
    const { statesByAudience: after, rawChanges } = applyChanges(before, [
      {
        surface: "business",
        entityType: "section",
        entityKey: "business.section.grow",
        enabled: false,
      },
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.campaign-centre",
        enabled: false,
      },
    ]);
    expect(rawChanges).toHaveLength(2);
    const impact = computeEffectiveImpact(before, after);
    expect(impact.newlyAvailable).toHaveLength(0);
    const growPages = flattenPages(getCatalog("business")).filter(
      (flat) => flat.section.key === "business.section.grow",
    );
    expect(impact.newlyHidden).toHaveLength(growPages.length);
    expect(new Set(impact.newlyHidden.map((p) => p.pageKey)).size).toBe(growPages.length);
    const centre = impact.newlyHidden.find((p) => p.pageKey === "business.campaign-centre");
    expect(centre?.inherited).toBe(false); // direct page toggle also changed
    const rewards = impact.newlyHidden.find((p) => p.pageKey === "business.rewards");
    expect(rewards?.inherited).toBe(true);
    expect(rewards?.inheritedFrom?.entityKey).toBe("business.section.grow");

    // Toggling a page inside an already-off section causes no effective change.
    const offSectionOnly = applyChanges(before, [
      {
        surface: "business",
        entityType: "section",
        entityKey: "business.section.grow",
        enabled: false,
      },
    ]);
    const noVisibleChange = applyChanges(offSectionOnly.statesByAudience, [
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.rewards",
        enabled: false,
      },
    ]);
    expect(
      computeEffectiveImpact(offSectionOnly.statesByAudience, noVisibleChange.statesByAudience),
    ).toEqual({ newlyHidden: [], newlyAvailable: [] });

    // Re-enabling restores all individually-on pages as newly available.
    const restored = applyChanges(after, [
      {
        surface: "business",
        entityType: "section",
        entityKey: "business.section.grow",
        enabled: true,
      },
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.campaign-centre",
        enabled: true,
      },
    ]);
    const restoreImpact = computeEffectiveImpact(after, restored.statesByAudience);
    expect(restoreImpact.newlyAvailable).toHaveLength(growPages.length);
  });

  it("validates change sets: duplicates, unknown keys, audience mismatch and no-op filtering", () => {
    const duplicate = validateChanges([
      { surface: "business", entityType: "page", entityKey: "business.rewards", enabled: false },
      { surface: "business", entityType: "page", entityKey: "business.rewards", enabled: true },
    ]);
    expect(duplicate.valid).toBe(false);
    if (!duplicate.valid) expect(duplicate.errors[0]?.code).toBe("DUPLICATE_CHANGE");

    const unknown = validateChanges([
      { surface: "business", entityType: "page", entityKey: "business.does-not-exist", enabled: false },
    ]);
    expect(unknown.valid).toBe(false);
    if (!unknown.valid) {
      expect(unknown.errors[0]?.code).toBe("UNKNOWN_ACCESS_KEY");
      expect(unknown.errors[0]?.details.entityKey).toBe("business.does-not-exist");
    }

    const mismatch = validateChanges([
      { surface: "business", entityType: "section", entityKey: "consumer.section.activity", enabled: false },
    ]);
    expect(mismatch.valid).toBe(false);
    if (!mismatch.valid) {
      expect(mismatch.errors[0]?.code).toBe("SURFACE_MISMATCH");
      expect(mismatch.errors[0]?.details.belongsTo).toBe("consumer");
    }

    const before = { business: defaultStatesForAudience("business") };
    const noop = applyChanges(before, [
      { surface: "business", entityType: "page", entityKey: "business.rewards", enabled: true },
    ]);
    expect(noop.rawChanges).toHaveLength(0);
    expect(computeEffectiveImpact(before, noop.statesByAudience)).toEqual({
      newlyHidden: [],
      newlyAvailable: [],
    });
  });

  it("maps roles to audiences on the server", () => {
    expect(resolveAudienceForUser({ role: "admin", userType: "admin" })).toBe("admin");
    expect(resolveAudienceForUser({ role: "fundraiser", userType: "business" })).toBe("business");
    expect(resolveAudienceForUser({ role: "business", userType: "business" })).toBe("business");
    expect(resolveAudienceForUser({ role: "donor", userType: "consumer" })).toBe("consumer");
    expect(resolveAudienceForUser({ role: "backer", userType: "consumer" })).toBe("consumer");
    expect(resolveAudienceForUser({ role: "unknown", userType: "unknown" })).toBeNull();
  });
});

describe("dashboard route and navigation coverage", () => {
  const webSrc = fileURLToPath(new URL("../../", import.meta.url));
  const appSource = readFileSync(path.join(webSrc, "App.tsx"), "utf8");

  const routePaths = Array.from(appSource.matchAll(/path="([^"]+)"/g))
    .map((match) => match[1]!)
    .filter(
      (routePath) =>
        (routePath.startsWith("/dashboard") || routePath.startsWith("/consumer")) &&
        !routePath.endsWith("/*"),
    );

  it("owns every dashboard route in App.tsx with no unmapped route", () => {
    expect(routePaths.length).toBeGreaterThan(20);
    for (const routePath of routePaths) {
      const audience = routePath.startsWith("/dashboard") ? "business" : "consumer";
      const sample = routePath.replace(/:[A-Za-z0-9_]+/g, "sample-value");
      const resolved = resolveRoute(audience, sample);
      expect(resolved, `Unmapped dashboard route: ${routePath}`).toBeTruthy();
    }
    // Every catalog pattern/alias is backed by a real route in App.tsx.
    const normalizeRoute = (value: string) =>
      value.split("?")[0]!.replace(/\/+$/, "") || "/";
    const appRoutes = new Set(routePaths.map(normalizeRoute));
    for (const audience of ["business", "consumer"] as const) {
      for (const flat of flattenPages(getCatalog(audience))) {
        for (const pattern of [
          ...flat.page.routePatterns,
          ...(flat.page.aliases ?? []),
        ]) {
          expect(
            appRoutes.has(normalizeRoute(pattern)),
            `Catalog route not found in App.tsx: ${audience} ${pattern}`,
          ).toBe(true);
        }
      }
    }
  });

  it("only uses owned dashboard links across dashboard navigation surfaces", () => {
    const linkRoots = [
      path.join(webSrc, "components/layout"),
      path.join(webSrc, "pages/business-owner"),
      path.join(webSrc, "pages/dashboard"),
      path.join(webSrc, "pages/admin/DashboardAccessPage.tsx"),
    ];
    const files: string[] = [];
    const visit = (target: string) => {
      const stat = statSync(target);
      if (stat.isDirectory()) {
        for (const entry of readdirSync(target)) {
          visit(path.join(target, entry));
        }
      } else if (/\.(tsx|ts)$/.test(target) && !target.endsWith(".test.ts")) {
        files.push(target);
      }
    };
    for (const root of linkRoots) visit(root);

    const hrefRegex =
      /\/(?:dashboard|consumer)(?![A-Za-z0-9_-])(?:\/[A-Za-z0-9_:/\-${}.*]*)?(?:\?[A-Za-z0-9_=&%${}.-]*)?/g;
    const allowedPreceding = new Set(['"', "'", "`", "(", "="]);

    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(hrefRegex)) {
        const raw = match[0];
        const index = match.index ?? 0;
        const previousChar = index > 0 ? source[index - 1] : "";
        if (previousChar && !allowedPreceding.has(previousChar)) continue;
        if (raw.startsWith("/dashboard-access")) continue;
        const pathname = raw.split("?")[0]!;
        const sample = pathname
          .replace(/\$\{[^}]*\}/g, "sample-value")
          .replace(/\/+$/, "") || "/";
        const audience = pathname.startsWith("/dashboard") ? "business" : "consumer";
        if (!resolveRoute(audience, sample)) {
          offenders.push(`${path.relative(webSrc, file)}: ${raw}`);
        }
        // Paths owned by one audience must not be used by the other.
        if (audience === "consumer" && resolveRoute("business", sample) && !resolveRoute("consumer", sample)) {
          offenders.push(`${path.relative(webSrc, file)}: cross-audience ${raw}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
