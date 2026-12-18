import { describe, expect, it } from "vitest";
import { parseDashboardAccessDenied } from "../dashboard-access-events";

describe("dashboard access 403 handling", () => {
  it("detects typed DASHBOARD_PAGE_DISABLED 403s and preserves pageKey(s)", () => {
    expect(
      parseDashboardAccessDenied({
        response: {
          status: 403,
          data: {
            code: "DASHBOARD_PAGE_DISABLED",
            details: {
              pageKey: "business.rewards",
              pageKeys: ["business.rewards", "business.campaigns"],
            },
          },
        },
      }),
    ).toEqual({
      pageKey: "business.rewards",
      pageKeys: ["business.rewards", "business.campaigns"],
    });
  });

  it("ignores generic authorization 403s and 401s", () => {
    expect(
      parseDashboardAccessDenied({
        response: { status: 403, data: { message: "Administrative access required" } },
      }),
    ).toBeNull();
    expect(
      parseDashboardAccessDenied({
        response: { status: 401, data: { code: "DASHBOARD_PAGE_DISABLED" } },
      }),
    ).toBeNull();
    expect(parseDashboardAccessDenied(new Error("network"))).toBeNull();
  });
});
