import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import {
  CATALOG_VERSION,
  defaultStatesForAudience,
} from "@fundordonate/dashboard-access";
import type { PrismaService } from "@/prisma/prisma.service";
import type { AuthenticatedUser } from "@/auth/types/jwt-payload";
import { DashboardAccessService } from "./services/dashboard-access.service";
import { FakeDashboardAccessDb } from "./dashboard-access.test-helpers";

const ACCESS_SECRET = "test-access-secret-at-least-16-chars";

const businessUser: AuthenticatedUser = {
  id: "biz-1",
  email: "owner@example.com",
  username: "owner",
  role: "fundraiser",
  userType: "business",
  firstName: "Biz",
  lastName: "Owner",
};
const consumerUser: AuthenticatedUser = {
  id: "con-1",
  email: "customer@example.com",
  username: "customer",
  role: "donor",
  userType: "consumer",
  firstName: "Cus",
  lastName: "Tomer",
};
const adminUser: AuthenticatedUser = {
  id: "admin-1",
  email: "admin@example.com",
  username: "admin",
  role: "admin",
  userType: "admin",
  firstName: "Platform",
  lastName: "Admin",
};

function makeConfig(overrides: Record<string, unknown> = {}): ConfigService {
  const values: Record<string, unknown> = {
    "dashboardAccess.cacheTtlMs": 30000,
    "dashboardAccess.previewTokenTtlSeconds": 120,
    "dashboardAccess.previewUrl": "http://localhost:5023/dashboard-access-preview",
    "dashboardAccess.redisChannel": "dashboard-access:changed",
    "jwt.accessSecret": ACCESS_SECRET,
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function makeService(
  db: FakeDashboardAccessDb,
  configOverrides: Record<string, unknown> = {},
) {
  const jwt = new JwtService();
  const service = new DashboardAccessService(
    db as unknown as PrismaService,
    makeConfig(configOverrides),
    jwt,
  );
  return { service, jwt };
}

test("/me derives audience from the authenticated account and returns defaults", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);

  const business = await service.getMemberSnapshot(businessUser);
  assert.equal(business.surface, "business");
  assert.equal(business.version, 1);
  assert.equal(business.catalogVersion, CATALOG_VERSION);
  assert.equal(business.states.length, defaultStatesForAudience("business").length);
  assert.ok(business.states.every((state) => state.enabled));

  const consumer = await service.getMemberSnapshot(consumerUser);
  assert.equal(consumer.surface, "consumer");
  assert.equal(consumer.states.length, defaultStatesForAudience("consumer").length);
  assert.ok(consumer.states.every((state) => state.enabled));

  await assert.rejects(
    () => service.getMemberSnapshot(adminUser),
    (error: unknown) => {
      assert.ok(error instanceof ForbiddenException);
      const response = error.getResponse() as Record<string, unknown>;
      assert.equal(response.code, "AUDIENCE_NOT_SUPPORTED");
      return true;
    },
  );

  await assert.rejects(
    () =>
      service.getMemberSnapshot({
        ...consumerUser,
        role: "unknown-role",
        userType: "unknown-type",
      }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("snapshot cache coalesces misses, respects TTL and invalidates", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);

  await service.getCachedSnapshot();
  await service.getCachedSnapshot();
  assert.equal(db.transactionStarts, 1);

  service.invalidateCache();
  await service.getCachedSnapshot();
  assert.equal(db.transactionStarts, 2);

  // Coalesced concurrent load.
  db.reset();
  let release!: () => void;
  db.gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  service.invalidateCache();
  const p1 = service.getCachedSnapshot();
  const p2 = service.getCachedSnapshot();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(db.transactionStarts, 1);
  release();
  const [s1, s2] = await Promise.all([p1, p2]);
  assert.equal(s1.version, s2.version);
  assert.equal(db.transactionStarts, 1);

  // Bounded TTL fallback.
  const db2 = new FakeDashboardAccessDb();
  const { service: shortTtl } = makeService(db2, {
    "dashboardAccess.cacheTtlMs": 5,
  });
  await shortTtl.getCachedSnapshot();
  await new Promise((resolve) => setTimeout(resolve, 15));
  await shortTtl.getCachedSnapshot();
  assert.equal(db2.transactionStarts, 2);
});

test("snapshot load failures fail closed with 503 and are never cached", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);
  db.failTransactions = true;

  await assert.rejects(
    () => service.getCachedSnapshot(),
    (error: unknown) => {
      assert.ok(error instanceof ServiceUnavailableException);
      const response = error.getResponse() as Record<string, unknown>;
      assert.equal(response.code, "DASHBOARD_ACCESS_UNAVAILABLE");
      return true;
    },
  );
  await assert.rejects(
    () => service.getMemberSnapshot(consumerUser),
    (error: unknown) => error instanceof ServiceUnavailableException,
  );

  db.failTransactions = false;
  const snapshot = await service.getCachedSnapshot();
  assert.equal(snapshot.version, 1);
});

test("loads defaults and ignores stale state rows for removed catalog keys", async () => {
  const db = new FakeDashboardAccessDb();
  db.seedState("business", "page", "business.rewards", false);
  db.seedState("business", "page", "business.removed-in-old-version", false);
  db.seedState("consumer", "page", "consumer.activity", false);
  const { service } = makeService(db);

  const business = await service.getMemberSnapshot(businessUser);
  assert.ok(
    business.states.some(
      (state) => state.entityKey === "business.rewards" && state.enabled === false,
    ),
  );
  assert.ok(
    !business.states.some((state) => state.entityKey.includes("removed")),
  );
  assert.ok(
    business.states.every((state) => !state.entityKey.startsWith("consumer.")),
  );

  const consumer = await service.getMemberSnapshot(consumerUser);
  assert.ok(
    consumer.states.some(
      (state) => state.entityKey === "consumer.activity" && state.enabled === false,
    ),
  );
  // Audience independence.
  assert.ok(
    consumer.states.every((state) => !state.entityKey.startsWith("business.")),
  );
});

test("preview validates change sets and computes impact without mutating", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);

  const result = await service.preview([
    {
      surface: "business",
      entityType: "section",
      entityKey: "business.section.grow",
      enabled: false,
    },
  ]);
  assert.equal(result.valid, true);
  assert.equal(result.changes.length, 1);
  assert.equal(result.impact.newlyHidden.length, 8);
  assert.equal(result.impact.newlyAvailable.length, 0);
  assert.equal(result.noChanges, false);
  assert.equal(db.control.version, 1);
  assert.equal(db.audits.length, 0);
  assert.equal(db.states.size, 0);
  assert.equal(db.notifyVersions.length, 0);

  await assert.rejects(
    () =>
      service.preview([
        {
          surface: "consumer",
          entityType: "page",
          entityKey: "business.rewards",
          enabled: false,
        },
      ]),
    (error: unknown) => {
      assert.ok(error instanceof BadRequestException);
      const response = error.getResponse() as Record<string, unknown>;
      assert.equal(response.code, "SURFACE_MISMATCH");
      assert.equal(
        (response.details as Record<string, unknown>).belongsTo,
        "business",
      );
      return true;
    },
  );

  await assert.rejects(
    () =>
      service.preview([
        {
          surface: "consumer",
          entityType: "page",
          entityKey: "consumer.you.profile",
          enabled: false,
        },
      ]),
    (error: unknown) => {
      const response = (error as BadRequestException).getResponse() as Record<
        string,
        unknown
      >;
      assert.equal(response.code, "CORE_ITEM_LOCKED");
      assert.equal(
        (response.details as Record<string, unknown>).pageKey,
        "consumer.you.profile",
      );
      return true;
    },
  );

  await assert.rejects(
    () =>
      service.preview([
        {
          surface: "business",
          entityType: "page",
          entityKey: "business.unknown-key",
          enabled: false,
        },
      ]),
    (error: unknown) => {
      const response = (error as BadRequestException).getResponse() as Record<
        string,
        unknown
      >;
      assert.equal(response.code, "UNKNOWN_ACCESS_KEY");
      return true;
    },
  );
});

test("save is atomic across audiences, bumps version, writes state rows, audit and pg_notify", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);

  const result = await service.save(adminUser, {
    expectedVersion: 1,
    catalogVersion: CATALOG_VERSION,
    changes: [
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.rewards",
        enabled: false,
      },
      {
        surface: "consumer",
        entityType: "page",
        entityKey: "consumer.activity",
        enabled: false,
      },
    ],
  });

  assert.equal(result.noop, false);
  assert.equal(result.version, 2);
  assert.equal(result.rawChanges.length, 2);
  assert.equal(result.impact.newlyHidden.length, 3); // rewards + activity + contribution-detail
  assert.equal(db.control.version, 2);
  assert.equal(db.control.updatedById, adminUser.id);
  assert.equal(db.control.updatedByEmail, adminUser.email);
  assert.equal(db.control.updatedByName, "Platform Admin");
  assert.equal(db.getState("business", "page", "business.rewards")?.enabled, false);
  assert.equal(db.getState("consumer", "page", "consumer.activity")?.enabled, false);
  assert.equal(db.audits.length, 1);
  assert.equal(db.audits[0]?.version, 2);
  assert.equal(db.audits[0]?.catalogVersion, CATALOG_VERSION);
  assert.deepEqual(db.notifyVersions, [2]);
  assert.equal(
    result.states.consumer.find(
      (state) => state.entityKey === "consumer.activity",
    )?.enabled,
    false,
  );
  // Local save primes the cache immediately.
  const me = await service.getMemberSnapshot(consumerUser);
  assert.equal(me.version, 2);
  assert.ok(
    me.states.some(
      (state) => state.entityKey === "consumer.activity" && state.enabled === false,
    ),
  );
  // Local save primed the cache, so the member snapshot served without a DB load.
  assert.equal(db.transactionStarts, 1);

  // Member snapshot after save reflects state.
  assert.ok(
    me.states.some(
      (state) => state.entityKey === "consumer.contribution-detail" && state.enabled === true,
    ),
  );
});

test("no-op saves do not increment version, audit or notify", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);
  const result = await service.save(adminUser, {
    expectedVersion: 1,
    catalogVersion: CATALOG_VERSION,
    changes: [
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.rewards",
        enabled: true,
      },
    ],
  });
  assert.equal(result.noop, true);
  assert.equal(result.version, 1);
  assert.equal(result.rawChanges.length, 0);
  assert.equal(db.control.version, 1);
  assert.equal(db.audits.length, 0);
  assert.equal(db.notifyVersions.length, 0);
  assert.equal(db.states.size, 0);
});

test("optimistic concurrency returns 409 conflict and preserves state on version mismatch", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);
  db.control.version = 3;
  db.control.updatedById = "other-admin";
  db.control.updatedByName = "Other Admin";
  db.control.updatedByEmail = "other@example.com";

  await assert.rejects(
    () =>
      service.save(adminUser, {
        expectedVersion: 2,
        catalogVersion: CATALOG_VERSION,
        changes: [
          {
            surface: "business",
            entityType: "page",
            entityKey: "business.rewards",
            enabled: false,
          },
        ],
      }),
    (error: unknown) => {
      assert.ok(error instanceof ConflictException);
      const response = error.getResponse() as Record<string, unknown>;
      assert.equal(response.code, "VERSION_CONFLICT");
      const details = response.details as Record<string, unknown>;
      assert.equal(details.currentVersion, 3);
      assert.equal(details.expectedVersion, 2);
      return true;
    },
  );
  assert.equal(db.control.version, 3);
  assert.equal(db.states.size, 0);
  assert.equal(db.audits.length, 0);
  assert.equal(db.notifyVersions.length, 0);

  await assert.rejects(
    () =>
      service.save(adminUser, {
        expectedVersion: 3,
        catalogVersion: "outdated-catalog-version",
        changes: [
          {
            surface: "business",
            entityType: "page",
            entityKey: "business.rewards",
            enabled: false,
          },
        ],
      }),
    (error: unknown) => {
      assert.ok(error instanceof ConflictException);
      const response = error.getResponse() as Record<string, unknown>;
      assert.equal(response.code, "CATALOG_VERSION_MISMATCH");
      return true;
    },
  );
});

test("second concurrent save with a stale version gets conflict after the first commits", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);
  const first = await service.save(adminUser, {
    expectedVersion: 1,
    catalogVersion: CATALOG_VERSION,
    changes: [
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.rewards",
        enabled: false,
      },
    ],
  });
  assert.equal(first.version, 2);

  await assert.rejects(
    () =>
      service.save(adminUser, {
        expectedVersion: 1,
        catalogVersion: CATALOG_VERSION,
        changes: [
          {
            surface: "business",
            entityType: "page",
            entityKey: "business.leaderboard",
            enabled: false,
          },
        ],
      }),
    (error: unknown) => error instanceof ConflictException,
  );
  assert.equal(db.audits.length, 1);
  assert.equal(db.control.version, 2);
  assert.equal(db.getState("business", "page", "business.leaderboard"), undefined);
});

test("audit endpoint returns paginated human-readable change records", async () => {
  const db = new FakeDashboardAccessDb();
  const { service } = makeService(db);
  await service.save(adminUser, {
    expectedVersion: 1,
    catalogVersion: CATALOG_VERSION,
    changes: [
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.rewards",
        enabled: false,
      },
    ],
  });
  await service.save(adminUser, {
    expectedVersion: 2,
    catalogVersion: CATALOG_VERSION,
    changes: [
      {
        surface: "business",
        entityType: "page",
        entityKey: "business.rewards",
        enabled: true,
      },
    ],
  });

  const page1 = await service.getAudit({ page: 1, limit: 1 });
  assert.equal(page1.total, 2);
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.items.length, 1);
  assert.equal(page1.items[0]?.version, 3);
  assert.equal(page1.items[0]?.actor.email, adminUser.email);
  assert.equal(page1.items[0]?.actor.name, "Platform Admin");
  const raw = page1.items[0]?.rawChanges as Array<Record<string, unknown>>;
  assert.equal(raw[0]?.entityKey, "business.rewards");
  assert.equal(raw[0]?.label, "Rewards");
  assert.equal(raw[0]?.previousEnabled, false);
  assert.equal(raw[0]?.nextEnabled, true);
  const summary = page1.items[0]?.effectiveSummary as {
    newlyAvailable: unknown[];
  };
  assert.equal(summary.newlyAvailable.length, 1);

  const page2 = await service.getAudit({ page: 2, limit: 1 });
  assert.equal(page2.items[0]?.version, 2);
});

test("preview tokens are short-lived, derived-secret scoped and rejected by normal auth", async () => {
  const db = new FakeDashboardAccessDb();
  const { service, jwt } = makeService(db);

  const minted = await service.mintPreviewToken(adminUser);
  assert.equal(minted.expiresInSeconds, 120);
  assert.match(minted.token, /^[^.]+\.[^.]+\.[^.]+$/);
  const decoded = jwt.decode(minted.token) as Record<string, unknown>;
  assert.equal(decoded.typ, "dashboard-access-preview");
  assert.equal(decoded.purpose, "preview");
  assert.equal(decoded.aud, "dashboard-access-preview");
  assert.equal(
    (decoded.exp as number) - (decoded.iat as number),
    120,
  );

  const verified = await service.verifyPreviewToken(minted.token);
  assert.equal(verified.valid, true);
  assert.equal(verified.scope, "preview");
  assert.equal(verified.actor.email, adminUser.email);

  // Normal access token signed with the normal secret is rejected by verify.
  const normalAccessToken = await jwt.signAsync(
    { sub: adminUser.id, email: adminUser.email, role: adminUser.role, userType: adminUser.userType },
    { secret: ACCESS_SECRET, expiresIn: "5m" },
  );
  await assert.rejects(
    () => service.verifyPreviewToken(normalAccessToken),
    (error: unknown) => {
      assert.ok(error instanceof ForbiddenException);
      assert.equal(
        (error.getResponse() as Record<string, unknown>).code,
        "INVALID_PREVIEW_TOKEN",
      );
      return true;
    },
  );

  // Preview token cannot be verified with the normal access-token secret.
  await assert.rejects(() =>
    jwt.verifyAsync(minted.token, { secret: ACCESS_SECRET }),
  );

  // Tampered token rejected.
  await assert.rejects(
    () => service.verifyPreviewToken(`${minted.token}tampered`),
    (error: unknown) => error instanceof ForbiddenException,
  );
});
