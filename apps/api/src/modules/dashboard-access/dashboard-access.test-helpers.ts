import {
  AUDIENCES,
  buildStateRowKey,
  defaultStatesForAudience,
  type Audience,
  type DashboardAccessState,
} from "@fundordonate/dashboard-access";

export { defaultStatesForAudience };
export type { DashboardAccessState };

/** Test helper that applies partial overrides to the default all-enabled states. */
export function solveForTestStates(
  audience: Audience,
  overrides: Array<{
    entityType: "section" | "page";
    entityKey: string;
    enabled: boolean;
  }>,
): DashboardAccessState[] {
  return defaultStatesForAudience(audience).map((state) => {
    const override = overrides.find(
      (entry) =>
        entry.entityType === state.entityType &&
        entry.entityKey === state.entityKey,
    );
    return override ? { ...state, enabled: override.enabled } : state;
  });
}

export interface FakeStateRow {
  surface: string;
  entityType: string;
  entityKey: string;
  enabled: boolean;
  updatedById?: string | null;
  updatedAt: Date;
}

export interface FakeAuditRow {
  id: string;
  version: number;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  catalogVersion: string;
  rawChanges: unknown;
  effectiveSummary: unknown;
  createdAt: Date;
}

export interface FakeDbOptions {
  cacheTtlMs?: number;
}

/**
 * Minimal in-memory Prisma stand-in for unit-testing DashboardAccessService
 * transaction semantics, cache behaviour and failure handling.
 */
export class FakeDashboardAccessDb {
  control = {
    id: "singleton",
    version: 1,
    updatedById: null as string | null,
    updatedByName: null as string | null,
    updatedByEmail: null as string | null,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };

  states = new Map<string, FakeStateRow>();
  audits: FakeAuditRow[] = [];
  notifyVersions: number[] = [];
  readTransactions = 0;
  saveTransactions = 0;
  transactionStarts = 0;
  failTransactions = false;
  gate: Promise<void> | null = null;
  private auditSeq = 0;
  // Top-level Prisma delegates used outside interactive transactions (audit).
  dashboardAccessAuditLog = {
    count: async () => this.audits.length,
    findMany: async ({
      skip = 0,
      take = 20,
    }: {
      skip?: number;
      take?: number;
    }) =>
      [...this.audits]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(skip, skip + take)
        .map((row) => ({ ...row })),
  };


  reset(): void {
    this.control = {
      id: "singleton",
      version: 1,
      updatedById: null,
      updatedByName: null,
      updatedByEmail: null,
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    this.states.clear();
    this.audits = [];
    this.notifyVersions = [];
    this.readTransactions = 0;
    this.saveTransactions = 0;
    this.transactionStarts = 0;
    this.failTransactions = false;
    this.gate = null;
  }

  private txClient() {
    return {
      dashboardAccessControl: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === this.control.id ? { ...this.control } : null,
        update: async ({
          data,
        }: {
          data: Partial<{
            id: string;
            version: number;
            updatedById: string | null;
            updatedByName: string | null;
            updatedByEmail: string | null;
            updatedAt: Date;
          }>;
        }) => {
          this.control = { ...this.control, ...data };
          return { ...this.control };
        },
      },
      dashboardAccessState: {
        findMany: async () =>
          Array.from(this.states.values()).map((row) => ({ ...row })),
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: {
            surface_entityType_entityKey: {
              surface: string;
              entityType: string;
              entityKey: string;
            };
          };
          create: FakeStateRow;
          update: Partial<FakeStateRow>;
        }) => {
          const key = where.surface_entityType_entityKey;
          const id = `${key.surface}:${key.entityType}:${key.entityKey}`;
          const existing = this.states.get(id);
          const next = existing
            ? { ...existing, ...update }
            : { ...create };
          this.states.set(id, next);
          return { ...next };
        },
      },
      dashboardAccessAuditLog: {
        create: async ({
          data,
        }: {
          data: Omit<FakeAuditRow, "id" | "createdAt">;
        }) => {
          this.auditSeq += 1;
          const row: FakeAuditRow = {
            id: `audit-${this.auditSeq}`,
            ...data,
            createdAt: new Date(`2026-01-01T00:00:0${this.auditSeq}.000Z`),
          };
          this.audits.push(row);
          return { ...row };
        },
        count: async () => this.audits.length,
        findMany: async ({
          skip = 0,
          take = 20,
        }: {
          skip?: number;
          take?: number;
        }) =>
          [...this.audits]
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(skip, skip + take)
            .map((row) => ({ ...row })),
      },
      $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join("?");
        if (sql.includes("pg_notify")) {
          this.notifyVersions.push(Number(values[0]));
          return [];
        }
        if (sql.includes("dashboard_access_control")) {
          return [{ ...this.control }];
        }
        return [];
      },
    };
  }

  $transaction = async (
    arg:
      | ((tx: ReturnType<FakeDashboardAccessDb["txClient"]>) => Promise<unknown>)
      | unknown[],
    _options?: unknown,
  ): Promise<unknown> => {
    if (typeof arg !== "function") return arg;
    this.transactionStarts += 1;
    if (this.gate) await this.gate;
    if (this.failTransactions) throw new Error("database unavailable");
    const tx = this.txClient();
    // Determine read vs save by whether callback references writes. Save
    // callbacks are longer and use $queryRaw; simpler: count transactions
    // separately inside methods via flags set by service tests is brittle, so
    // track every transaction and let tests inspect control/audit changes.
    const beforeVersion = this.control.version;
    const beforeAudits = this.audits.length;
    const result = await arg(tx);
    if (this.control.version === beforeVersion && this.audits.length === beforeAudits) {
      this.readTransactions += 1;
    } else {
      this.saveTransactions += 1;
    }
    return result;
  };

  seedState(
    surface: Audience,
    entityType: "section" | "page",
    entityKey: string,
    enabled: boolean,
  ): void {
    const id = buildStateRowKey(surface, entityType, entityKey);
    this.states.set(id, {
      surface,
      entityType,
      entityKey,
      enabled,
      updatedById: null,
      updatedAt: new Date(),
    });
  }

  getState(surface: Audience, entityType: "section" | "page", entityKey: string) {
    return this.states.get(buildStateRowKey(surface, entityType, entityKey));
  }

  hasAllAudiencesSeeded(): boolean {
    return AUDIENCES.every((audience) => defaultStatesForAudience(audience).length > 0);
  }
}
