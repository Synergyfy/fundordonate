import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
  type ExecutionContext,
} from "@nestjs/common";
import type { Reflector } from "@nestjs/core";
import {
  defaultStatesForAudience,
  solveForTestStates,
  type DashboardAccessState,
} from "./dashboard-access.test-helpers";
import { DashboardAccessGuard } from "./guards/dashboard-access.guard";
import type { DashboardAccessService } from "./services/dashboard-access.service";

function contextWithUser(user: unknown): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

function makeGuard(options: {
  requiredKeys?: string[];
  business?: DashboardAccessState[];
  consumer?: DashboardAccessState[];
  fail?: boolean;
}) {
  const reflector = {
    getAllAndOverride: () => options.requiredKeys ?? [],
  } as unknown as Reflector;
  let calls = 0;
  const service = {
    getCachedSnapshot: async () => {
      calls += 1;
      if (options.fail) {
        throw new ServiceUnavailableException({
          code: "DASHBOARD_ACCESS_UNAVAILABLE",
          message: "unavailable",
        });
      }
      return {
        version: 1,
        updatedAt: new Date(),
        updatedBy: { id: null, name: null, email: null },
        statesByAudience: {
          business: options.business ?? defaultStatesForAudience("business"),
          consumer: options.consumer ?? defaultStatesForAudience("consumer"),
        },
        loadedAt: Date.now(),
      };
    },
  } as unknown as DashboardAccessService;
  return {
    guard: new DashboardAccessGuard(reflector, service),
    calls: () => calls,
  };
}

const businessUser = {
  id: "b1",
  email: "b@example.com",
  username: null,
  role: "fundraiser",
  userType: "business",
  firstName: "B",
  lastName: "Owner",
};
const consumerUser = {
  id: "c1",
  email: "c@example.com",
  username: null,
  role: "donor",
  userType: "consumer",
  firstName: "C",
  lastName: "Customer",
};
const adminUser = {
  id: "a1",
  email: "a@example.com",
  username: null,
  role: "admin",
  userType: "admin",
  firstName: "A",
  lastName: "Admin",
};

test("guard skips routes without @RequireDashboardPage metadata", async () => {
  const { guard, calls } = makeGuard({ requiredKeys: [] });
  assert.equal(await guard.canActivate(contextWithUser(consumerUser)), true);
  assert.equal(calls(), 0);
});

test("guard requires authentication after JwtAuthGuard", async () => {
  const { guard } = makeGuard({ requiredKeys: ["business.rewards"] });
  await assert.rejects(
    () => guard.canActivate(contextWithUser(undefined)),
    (error: unknown) => error instanceof UnauthorizedException,
  );
});

test("admin accounts bypass audience gates", async () => {
  const business = defaultStatesForAudience("business").map((state) =>
    state.entityKey === "business.rewards" ? { ...state, enabled: false } : state,
  );
  const { guard, calls } = makeGuard({
    requiredKeys: ["business.rewards"],
    business,
  });
  assert.equal(await guard.canActivate(contextWithUser(adminUser)), true);
  assert.equal(calls(), 0);
});

test("skips page gates when the key does not exist for the caller's audience", async () => {
  const { guard, calls } = makeGuard({
    requiredKeys: ["business.plan"],
  });
  // Consumer audience does not have business.plan in its catalog; shared
  // endpoints remain available.
  assert.equal(await guard.canActivate(contextWithUser(consumerUser)), true);
  assert.equal(calls(), 0);
});

test("denies disabled pages with typed 403 code, message and details.pageKey", async () => {
  const business = solveForTestStates("business", [
    { entityType: "page", entityKey: "business.rewards", enabled: false },
  ]);
  const { guard } = makeGuard({ requiredKeys: ["business.rewards"], business });
  await assert.rejects(
    () => guard.canActivate(contextWithUser(businessUser)),
    (error: unknown) => {
      assert.ok(error instanceof ForbiddenException);
      const response = error.getResponse() as Record<string, unknown>;
      assert.equal(response.code, "DASHBOARD_PAGE_DISABLED");
      assert.equal(
        (response.details as Record<string, unknown>).pageKey,
        "business.rewards",
      );
      assert.match(String(response.message), /Rewards is currently unavailable/);
      return true;
    },
  );
});

test("inherits section and ancestor gates", async () => {
  const business = solveForTestStates("business", [
    { entityType: "section", entityKey: "business.section.grow", enabled: false },
  ]);
  const { guard } = makeGuard({
    requiredKeys: ["business.leaderboard"],
    business,
  });
  await assert.rejects(
    () => guard.canActivate(contextWithUser(businessUser)),
    (error: unknown) => {
      const response = (error as ForbiddenException).getResponse() as Record<string, unknown>;
      assert.equal(
        (response.details as Record<string, unknown>).pageKey,
        "business.leaderboard",
      );
      return true;
    },
  );

  const parentOff = solveForTestStates("business", [
    { entityType: "page", entityKey: "business.campaign-centre", enabled: false },
  ]);
  const { guard: guard2 } = makeGuard({
    requiredKeys: ["business.campaign-setup"],
    business: parentOff,
  });
  await assert.rejects(
    () => guard2.canActivate(contextWithUser(businessUser)),
    (error: unknown) =>
      (error as ForbiddenException).getResponse() !== undefined &&
      ((error as ForbiddenException).getResponse() as Record<string, unknown>).code ===
        "DASHBOARD_PAGE_DISABLED",
  );
});

test("shared endpoints with multiple owning keys are allowed when any applicable page is enabled", async () => {
  const business = solveForTestStates("business", [
    { entityType: "page", entityKey: "business.campaign-centre", enabled: false },
  ]);
  const { guard } = makeGuard({
    requiredKeys: ["business.campaign-centre", "business.campaigns"],
    business,
  });
  assert.equal(await guard.canActivate(contextWithUser(businessUser)), true);

  const bothOff = solveForTestStates("business", [
    { entityType: "page", entityKey: "business.campaign-centre", enabled: false },
    { entityType: "page", entityKey: "business.campaigns", enabled: false },
  ]);
  const { guard: guard2 } = makeGuard({
    requiredKeys: ["business.campaign-centre", "business.campaigns"],
    business: bothOff,
  });
  await assert.rejects(
    () => guard2.canActivate(contextWithUser(businessUser)),
    (error: unknown) => {
      const response = (error as ForbiddenException).getResponse() as Record<string, unknown>;
      const details = response.details as Record<string, unknown>;
      assert.equal(details.pageKey, "business.campaign-centre");
      assert.deepEqual(details.pageKeys, [
        "business.campaign-centre",
        "business.campaigns",
      ]);
      return true;
    },
  );
});

test("consumer audience derives from server identity and enforces its own keys", async () => {
  const consumer = solveForTestStates("consumer", [
    { entityType: "page", entityKey: "consumer.activity", enabled: false },
  ]);
  const { guard } = makeGuard({
    requiredKeys: ["consumer.activity"],
    consumer,
  });
  await assert.rejects(
    () => guard.canActivate(contextWithUser(consumerUser)),
    (error: unknown) => {
      const response = (error as ForbiddenException).getResponse() as Record<string, unknown>;
      assert.equal(response.code, "DASHBOARD_PAGE_DISABLED");
      return true;
    },
  );
  // Business account using the same key: key doesn't exist for business → skip.
  assert.equal(await guard.canActivate(contextWithUser(businessUser)), true);
});

test("admin-disabled rows for core pages are ignored (always-on)", async () => {
  const consumer = solveForTestStates("consumer", [
    { entityType: "page", entityKey: "consumer.home", enabled: false },
  ]);
  const { guard } = makeGuard({ requiredKeys: ["consumer.home"], consumer });
  assert.equal(await guard.canActivate(contextWithUser(consumerUser)), true);
});

test("service unavailability fails closed with 503", async () => {
  const { guard } = makeGuard({ requiredKeys: ["business.rewards"], fail: true });
  await assert.rejects(
    () => guard.canActivate(contextWithUser(businessUser)),
    (error: unknown) => error instanceof ServiceUnavailableException,
  );
});
