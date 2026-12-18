import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findEntityAnyAudience } from "@fundordonate/dashboard-access";

const srcRoot = fileURLToPath(new URL("../../../", import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const target = path.join(dir, entry);
    const stat = statSync(target);
    if (stat.isDirectory()) walk(target, out);
    else if (target.endsWith(".ts") && !target.endsWith(".spec.ts")) out.push(target);
  }
  return out;
}

const allApiSourceFiles = walk(srcRoot);
const controllerFiles = allApiSourceFiles.filter((file) =>
  file.includes(`${path.sep}controllers${path.sep}`) ||
  file.endsWith(".controller.ts"),
);

test("every @RequireDashboardPage key valid in at least one audience catalog", () => {
  const decorated: Array<{ file: string; key: string }> = [];
  for (const file of allApiSourceFiles) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(
      /@RequireDashboardPage\(([^)]*)\)/g,
    )) {
      const keys = Array.from(match[1]!.matchAll(/"([^"]+)"/g)).map(
        (keyMatch) => keyMatch[1]!,
      );
      assert.ok(keys.length > 0, `Empty @RequireDashboardPage in ${file}`);
      for (const key of keys) {
        assert.ok(
          findEntityAnyAudience("page", key),
          `Unknown dashboard page key '${key}' in ${path.relative(srcRoot, file)}`,
        );
        decorated.push({ file, key });
      }
    }
  }
  assert.ok(
    decorated.length >= 20,
    `Expected page-exclusive endpoints to be decorated, found ${decorated.length}`,
  );
});

test("guard order is authenticate → role/entitlement → dashboard navigation access", () => {
  let guardedControllerCount = 0;
  for (const file of controllerFiles) {
    const source = readFileSync(file, "utf8");
    if (!source.includes("DashboardAccessGuard")) continue;
    guardedControllerCount += 1;
    const useGuardsCalls = Array.from(source.matchAll(/@UseGuards\(([^)]*)\)/g)).map(
      (match) => match[1]!.split(",").map((token) => token.trim()),
    );
    assert.ok(
      useGuardsCalls.some((guards) => guards.includes("JwtAuthGuard")),
      `${file} must authenticate before navigation-access checks`,
    );
    const classGuard = Array.from(
      source.matchAll(/@UseGuards\(([^)]*)\)[\s\S]{0,500}?@Controller/g),
    );
    const hasClassJwt = classGuard.some((match) =>
      match[1]!.includes("JwtAuthGuard"),
    );
    for (const guards of useGuardsCalls) {
      const dashboardIndex = guards.indexOf("DashboardAccessGuard");
      if (dashboardIndex === -1) continue;
      const jwtIndex = guards.indexOf("JwtAuthGuard");
      if (jwtIndex !== -1) {
        assert.ok(
          jwtIndex < dashboardIndex,
          `${file}: JwtAuthGuard must run before DashboardAccessGuard`,
        );
      } else {
        assert.ok(
          hasClassJwt,
          `${file}: DashboardAccessGuard must run after JwtAuthGuard`,
        );
      }
      const businessOwnerIndex = guards.indexOf("BusinessOwnerGuard");
      if (businessOwnerIndex !== -1) {
        assert.ok(
          businessOwnerIndex < dashboardIndex,
          `${file}: BusinessOwnerGuard must run before DashboardAccessGuard`,
        );
      }
      const adminIndex = guards.indexOf("AdminGuard");
      if (adminIndex !== -1) {
        assert.ok(
          adminIndex < dashboardIndex,
          `${file}: AdminGuard must run before DashboardAccessGuard`,
        );
      }
    }
    assert.ok(
      useGuardsCalls.some((guards) => guards.includes("DashboardAccessGuard")),
      `${file} must attach DashboardAccessGuard`,
    );
  }
  assert.ok(guardedControllerCount >= 8);
});

test("admin routes are exempt and shared/public controllers are not page-gated", () => {
  for (const file of controllerFiles) {
    const source = readFileSync(file, "utf8");
    const relative = path.relative(srcRoot, file);
    if (relative.includes("dashboard-access")) continue;
    if (
      relative.includes(`${path.sep}admin${path.sep}`) ||
      file.endsWith("admin-dashboard.controller.ts") ||
      file.endsWith("admin-plans.controller.ts") ||
      file.endsWith("admin-founding.controller.ts") ||
      relative.endsWith("support.controller.ts") ||
      relative.endsWith("hub.controller.ts") ||
      relative.endsWith("plans.controller.ts") ||
      relative.endsWith("access-pass-catalogue.controller.ts") ||
      relative.endsWith("system-plans.controller.ts")
    ) {
      assert.ok(
        !source.includes("@RequireDashboardPage"),
        `${relative} must not be gated by dashboard navigation access`,
      );
    }
  }
});
