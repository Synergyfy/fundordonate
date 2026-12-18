import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Prisma } from "@prisma/client";
import Redis from "ioredis";
import { createHmac } from "node:crypto";
import {
  applyChanges,
  buildStateRowKey,
  CATALOG_VERSION,
  computeEffectiveImpact,
  defaultStatesForAudience,
  getEntityInfo,
  resolveAudienceForUser,
  validateChanges,
  AUDIENCES,
  type Audience,
  type DashboardAccessState,
  type EffectiveImpact,
  type ProposedChange,
  type RawChange,
  type StatesByAudience,
} from "@fundordonate/dashboard-access";
import type { AuthenticatedUser } from "@/auth/types/jwt-payload";
import { PrismaService } from "@/prisma/prisma.service";
import { REDIS_CLIENT } from "@/redis/redis.constants";
import type { DashboardAccessAuditQueryDto } from "../dto/dashboard-access.dto";

export interface DashboardAccessActor {
  id: string;
  email: string;
  name: string;
}

export interface LoadedDashboardAccessSnapshot {
  version: number;
  updatedAt: Date;
  updatedBy: {
    id: string | null;
    name: string | null;
    email: string | null;
  };
  statesByAudience: StatesByAudience;
  loadedAt: number;
}

export interface PreviewTokenResult {
  token: string;
  expiresAt: string;
  expiresInSeconds: number;
  previewUrl: string;
}

const CONTROL_SINGLETON_ID = "singleton";
const PREVIEW_TOKEN_TYPE = "dashboard-access-preview";
const PREVIEW_TOKEN_PURPOSE = "preview";
const PREVIEW_TOKEN_AUDIENCE = "dashboard-access-preview";
const PREVIEW_TOKEN_ISSUER = "fundordonate-api";
const PREVIEW_SECRET_CONTEXT = "fundordonate.dashboard-access.preview-token.v1";

interface StateRowLike {
  surface: string;
  entityType: string;
  entityKey: string;
  enabled: boolean;
}

interface ControlRow {
  id: string;
  version: number;
  updatedById: string | null;
  updatedByName: string | null;
  updatedByEmail: string | null;
  updatedAt: Date;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Synthesizes the full explicit state list for both audiences from stored
 * rows. Missing rows mean enabled; stale rows for removed catalog keys are
 * ignored; core/locked items are always treated as enabled.
 */
function synthesizeStates(rows: StateRowLike[]): StatesByAudience {
  const overrides = new Map<string, boolean>();
  for (const row of rows) {
    if (row.surface !== "business" && row.surface !== "consumer") continue;
    if (row.entityType !== "section" && row.entityType !== "page") continue;
    const info = getEntityInfo(row.surface, row.entityType, row.entityKey);
    if (!info) continue; // stale key for a removed catalog entry — ignore
    overrides.set(
      buildStateRowKey(row.surface, row.entityType, row.entityKey),
      Boolean(row.enabled),
    );
  }

  const out: StatesByAudience = { business: [], consumer: [] };
  for (const audience of AUDIENCES) {
    const defaults = defaultStatesForAudience(audience);
    const states: DashboardAccessState[] = [];
    for (const state of defaults) {
      const info = getEntityInfo(audience, state.entityType, state.entityKey);
      if (info?.locked) {
        states.push({ ...state, enabled: true });
        continue;
      }
      const stored = overrides.get(
        buildStateRowKey(audience, state.entityType, state.entityKey),
      );
      states.push({ ...state, enabled: stored ?? true });
    }
    out[audience] = states;
  }
  return out;
}

function actorFromUser(user: AuthenticatedUser): DashboardAccessActor {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return {
    id: user.id,
    email: user.email,
    name: name || user.username || user.email,
  };
}

@Injectable()
export class DashboardAccessService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DashboardAccessService.name);
  private cache: LoadedDashboardAccessSnapshot | null = null;
  private loadingPromise: Promise<LoadedDashboardAccessSnapshot> | null = null;
  private subscriber: Redis | null = null;
  private readonly cacheTtlMs: number;
  private readonly previewTokenTtlSeconds: number;
  private readonly previewUrl: string;
  private readonly redisChannel: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {
    const configuredTtl = Number(
      this.config.get<number>("dashboardAccess.cacheTtlMs") ?? 30000,
    );
    this.cacheTtlMs =
      Number.isFinite(configuredTtl) && configuredTtl > 0 ? configuredTtl : 30000;
    const configuredPreviewTtl = Number(
      this.config.get<number>("dashboardAccess.previewTokenTtlSeconds") ?? 120,
    );
    this.previewTokenTtlSeconds =
      Number.isFinite(configuredPreviewTtl) && configuredPreviewTtl > 0
        ? configuredPreviewTtl
        : 120;
    this.previewUrl =
      this.config.get<string>("dashboardAccess.previewUrl") ??
      "/dashboard-access-preview";
    this.redisChannel =
      this.config.get<string>("dashboardAccess.redisChannel") ??
      "dashboard-access:changed";
  }

  // ── Lifecycle / cross-instance invalidation ────────────────────────────────

  onModuleInit(): void {
    if (!this.redis) return;
    try {
      const subscriber = this.redis.duplicate({
        lazyConnect: true,
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        retryStrategy: (times: number) => Math.min(times * 500, 5000),
      });
      subscriber.on("error", (error: Error) => {
        this.logger.warn(
          `Dashboard access Redis subscriber unavailable (TTL fallback active): ${error.message}`,
        );
      });
      subscriber.on("message", (channel: string) => {
        if (channel === this.redisChannel) {
          this.invalidateCache();
        }
      });
      this.subscriber = subscriber;
      void subscriber
        .connect()
        .then(() => subscriber.subscribe(this.redisChannel))
        .catch((error: Error) => {
          this.logger.warn(
            `Dashboard access Redis subscription failed (TTL fallback active): ${error.message}`,
          );
        });
    } catch (error) {
      this.logger.warn(
        `Dashboard access Redis subscriber could not start (TTL fallback active): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    const subscriber = this.subscriber;
    this.subscriber = null;
    if (!subscriber) return;
    try {
      await subscriber.quit();
    } catch {
      subscriber.disconnect();
    }
  }

  invalidateCache(): void {
    this.cache = null;
  }

  getCacheTtlMs(): number {
    return this.cacheTtlMs;
  }

  // ── Snapshot loading / cache ───────────────────────────────────────────────

  private async loadSnapshotFromDb(): Promise<LoadedDashboardAccessSnapshot> {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const control = await tx.dashboardAccessControl.findUnique({
          where: { id: CONTROL_SINGLETON_ID },
        });
        const rows = await tx.dashboardAccessState.findMany();
        return { control, rows };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    if (!result.control) {
      throw new Error("Dashboard access control singleton is missing");
    }
    const control = result.control as ControlRow;
    return {
      version: control.version,
      updatedAt: control.updatedAt,
      updatedBy: {
        id: control.updatedById,
        name: control.updatedByName,
        email: control.updatedByEmail,
      },
      statesByAudience: synthesizeStates(result.rows as StateRowLike[]),
      loadedAt: Date.now(),
    };
  }

  private unavailableException(cause?: unknown): ServiceUnavailableException {
    if (cause instanceof Error) {
      this.logger.error(`Dashboard access snapshot load failed: ${cause.message}`);
    }
    return new ServiceUnavailableException({
      statusCode: 503,
      error: "ServiceUnavailable",
      code: "DASHBOARD_ACCESS_UNAVAILABLE",
      message:
        "Dashboard access configuration is temporarily unavailable. Please try again later.",
    });
  }

  /**
   * Returns the process-local snapshot, refreshing it when older than the
   * bounded TTL. Concurrent misses are coalesced. Errors are never cached and
   * expired snapshots are never served — callers fail closed with 503.
   */
  async getCachedSnapshot(): Promise<LoadedDashboardAccessSnapshot> {
    const now = Date.now();
    if (
      this.cache &&
      now - this.cache.loadedAt <= this.cacheTtlMs
    ) {
      return this.cache;
    }
    if (this.loadingPromise) return this.loadingPromise;

    const promise = this.loadSnapshotFromDb()
      .then((snapshot) => {
        this.cache = snapshot;
        return snapshot;
      })
      .catch((error) => {
        this.cache = null;
        throw this.unavailableException(error);
      })
      .finally(() => {
        this.loadingPromise = null;
      });
    this.loadingPromise = promise;
    return promise;
  }

  async getFreshSnapshot(): Promise<LoadedDashboardAccessSnapshot> {
    try {
      const snapshot = await this.loadSnapshotFromDb();
      this.cache = snapshot;
      return snapshot;
    } catch (error) {
      this.cache = null;
      throw this.unavailableException(error);
    }
  }

  private primeCache(snapshot: LoadedDashboardAccessSnapshot): void {
    this.cache = snapshot;
  }

  // ── Member endpoint ───────────────────────────────────────────────────────

  async getMemberSnapshot(user: AuthenticatedUser) {
    const resolution = resolveAudienceForUser({
      role: user.role,
      userType: user.userType,
    });
    if (resolution !== "business" && resolution !== "consumer") {
      throw new ForbiddenException({
        statusCode: 403,
        error: "Forbidden",
        code: "AUDIENCE_NOT_SUPPORTED",
        message: "This account does not have a dashboard audience.",
      });
    }
    const audience: Audience = resolution;
    const snapshot = await this.getCachedSnapshot();
    return {
      surface: audience,
      version: snapshot.version,
      catalogVersion: CATALOG_VERSION,
      states: snapshot.statesByAudience[audience],
    };
  }

  // ── Admin snapshot / preview / save / audit ───────────────────────────────

  async getAdminSnapshot() {
    const snapshot = await this.getFreshSnapshot();
    return this.serializeSnapshot(snapshot);
  }

  private serializeSnapshot(snapshot: LoadedDashboardAccessSnapshot) {
    return {
      version: snapshot.version,
      catalogVersion: CATALOG_VERSION,
      updatedAt: toIso(snapshot.updatedAt),
      updatedBy: snapshot.updatedBy,
      states: snapshot.statesByAudience,
    };
  }

  private throwValidationError(errors: Extract<ReturnType<typeof validateChanges>, { valid: false }>["errors"]): never {
    const first = errors[0]!;
    throw new BadRequestException({
      statusCode: 400,
      error: "BadRequest",
      code: first.code,
      message: first.message,
      details: {
        ...first.details,
        errors: errors.map((error) => ({
          code: error.code,
          message: error.message,
          details: error.details,
        })),
      },
    });
  }

  async preview(changes: ProposedChange[]) {
    const validation = validateChanges(changes);
    if (!validation.valid) this.throwValidationError(validation.errors);

    const snapshot = await this.getFreshSnapshot();
    const before = snapshot.statesByAudience;
    const { statesByAudience: after, rawChanges } = applyChanges(before, changes);
    // Impact must compare only real diffs; applyChanges already filtered no-ops
    // out of rawChanges, but statesByAudience matches those diffs.
    const impact = computeEffectiveImpact(before, after);
    return {
      valid: true,
      version: snapshot.version,
      catalogVersion: CATALOG_VERSION,
      changes: rawChanges,
      impact,
      noChanges: rawChanges.length === 0,
      noImmediateChange:
        impact.newlyHidden.length === 0 && impact.newlyAvailable.length === 0,
    };
  }

  async save(
    user: AuthenticatedUser,
    input: {
      expectedVersion: number;
      catalogVersion: string;
      changes: ProposedChange[];
    },
  ) {
    if (input.catalogVersion !== CATALOG_VERSION) {
      throw new ConflictException({
        statusCode: 409,
        error: "Conflict",
        code: "CATALOG_VERSION_MISMATCH",
        message:
          "The dashboard catalog has changed since this editor was opened. Reload the page and try again.",
        details: {
          clientCatalogVersion: input.catalogVersion,
          currentCatalogVersion: CATALOG_VERSION,
        },
      });
    }
    const validation = validateChanges(input.changes);
    if (!validation.valid) this.throwValidationError(validation.errors);

    const actor = actorFromUser(user);

    type SaveTransactionResult =
      | {
          noop: true;
          snapshot: LoadedDashboardAccessSnapshot;
        }
      | {
          noop: false;
          version: number;
          updatedAt: Date;
          statesByAudience: StatesByAudience;
          rawChanges: RawChange[];
          impact: EffectiveImpact;
        };

    const txResult = await this.prisma.$transaction(
      async (tx): Promise<SaveTransactionResult> => {
        const lockedRows = await tx.$queryRaw<ControlRow[]>`
          SELECT "id", "version", "updatedById", "updatedByName", "updatedByEmail", "updatedAt"
          FROM "dashboard_access_control"
          WHERE "id" = ${CONTROL_SINGLETON_ID}
          FOR UPDATE
        `;
        const control = lockedRows[0];
        if (!control) {
          throw new Error("Dashboard access control singleton is missing");
        }
        if (control.version !== input.expectedVersion) {
          throw new ConflictException({
            statusCode: 409,
            error: "Conflict",
            code: "VERSION_CONFLICT",
            message:
              "Dashboard access was updated by another administrator. Reload the latest baseline before saving.",
            details: {
              expectedVersion: input.expectedVersion,
              currentVersion: control.version,
              updatedAt: toIso(control.updatedAt),
              updatedBy: {
                id: control.updatedById,
                name: control.updatedByName,
                email: control.updatedByEmail,
              },
            },
          });
        }

        const currentRows = await tx.dashboardAccessState.findMany();
        const beforeStates = synthesizeStates(currentRows as StateRowLike[]);
        const { statesByAudience: afterStates, rawChanges } = applyChanges(
          beforeStates,
          input.changes,
        );

        if (rawChanges.length === 0) {
          return {
            noop: true,
            snapshot: {
              version: control.version,
              updatedAt: control.updatedAt,
              updatedBy: {
                id: control.updatedById,
                name: control.updatedByName,
                email: control.updatedByEmail,
              },
              statesByAudience: beforeStates,
              loadedAt: Date.now(),
            },
          };
        }

        const impact = computeEffectiveImpact(beforeStates, afterStates);
        const newVersion = control.version + 1;
        const now = new Date();

        for (const change of rawChanges) {
          await tx.dashboardAccessState.upsert({
            where: {
              surface_entityType_entityKey: {
                surface: change.surface,
                entityType: change.entityType,
                entityKey: change.entityKey,
              },
            },
            create: {
              surface: change.surface,
              entityType: change.entityType,
              entityKey: change.entityKey,
              enabled: change.nextEnabled,
              updatedById: actor.id,
              updatedAt: now,
            },
            update: {
              enabled: change.nextEnabled,
              updatedById: actor.id,
              updatedAt: now,
            },
          });
        }

        await tx.dashboardAccessControl.update({
          where: { id: CONTROL_SINGLETON_ID },
          data: {
            version: newVersion,
            updatedById: actor.id,
            updatedByName: actor.name,
            updatedByEmail: actor.email,
            updatedAt: now,
          },
        });

        await tx.dashboardAccessAuditLog.create({
          data: {
            version: newVersion,
            actorId: actor.id,
            actorName: actor.name,
            actorEmail: actor.email,
            catalogVersion: CATALOG_VERSION,
            rawChanges: rawChanges as unknown as Prisma.InputJsonValue,
            effectiveSummary: impact as unknown as Prisma.InputJsonValue,
          },
        });

        // Delivered only if the transaction commits. Cast void→text because
        // Prisma cannot deserialize a `void` column from $queryRaw.
        await tx.$queryRaw`SELECT pg_notify('dashboard_access_changed', ${String(newVersion)})::text AS notified`;

        return {
          noop: false,
          version: newVersion,
          updatedAt: now,
          statesByAudience: afterStates,
          rawChanges,
          impact,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    if (txResult.noop) {
      this.primeCache(txResult.snapshot);
      const snapshot = txResult.snapshot;
      return {
        noop: true,
        version: snapshot.version,
        catalogVersion: CATALOG_VERSION,
        updatedAt: toIso(snapshot.updatedAt),
        updatedBy: snapshot.updatedBy,
        states: snapshot.statesByAudience,
        rawChanges: [] as RawChange[],
        impact: { newlyHidden: [], newlyAvailable: [] } as EffectiveImpact,
      };
    }

    const snapshot: LoadedDashboardAccessSnapshot = {
      version: txResult.version,
      updatedAt: txResult.updatedAt,
      updatedBy: { id: actor.id, name: actor.name, email: actor.email },
      statesByAudience: txResult.statesByAudience,
      loadedAt: Date.now(),
    };
    this.primeCache(snapshot);
    this.publishInvalidation(txResult.version);

    return {
      noop: false,
      version: txResult.version,
      catalogVersion: CATALOG_VERSION,
      updatedAt: toIso(txResult.updatedAt),
      updatedBy: snapshot.updatedBy,
      states: txResult.statesByAudience,
      rawChanges: txResult.rawChanges,
      impact: txResult.impact,
    };
  }

  private publishInvalidation(version: number): void {
    if (!this.redis) return;
    try {
      void Promise.resolve(
        this.redis.publish(this.redisChannel, String(version)),
      ).catch((error: Error) => {
        this.logger.warn(
          `Dashboard access cache invalidation publish failed: ${error.message}`,
        );
      });
    } catch (error) {
      this.logger.warn(
        `Dashboard access cache invalidation publish failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async getAudit(query: DashboardAccessAuditQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [total, rows] = await Promise.all([
      this.prisma.dashboardAccessAuditLog.count(),
      this.prisma.dashboardAccessAuditLog.findMany({
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        version: row.version,
        actor: {
          id: row.actorId,
          name: row.actorName,
          email: row.actorEmail,
        },
        catalogVersion: row.catalogVersion,
        rawChanges: row.rawChanges,
        effectiveSummary: row.effectiveSummary,
        createdAt: toIso(row.createdAt),
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  // ── Preview token ─────────────────────────────────────────────────────────

  private previewSecret(): string {
    const accessSecret = this.config.get<string>("jwt.accessSecret") ?? "";
    return createHmac("sha256", accessSecret)
      .update(PREVIEW_SECRET_CONTEXT)
      .digest("hex");
  }

  async mintPreviewToken(user: AuthenticatedUser): Promise<PreviewTokenResult> {
    const actor = actorFromUser(user);
    const ttlSeconds = this.previewTokenTtlSeconds;
    const token = await this.jwt.signAsync(
      {
        typ: PREVIEW_TOKEN_TYPE,
        purpose: PREVIEW_TOKEN_PURPOSE,
        actorId: actor.id,
        actorEmail: actor.email,
        actorName: actor.name,
      },
      {
        secret: this.previewSecret(),
        expiresIn: ttlSeconds,
        audience: PREVIEW_TOKEN_AUDIENCE,
        issuer: PREVIEW_TOKEN_ISSUER,
        algorithm: "HS256",
      },
    );
    return {
      token,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
      expiresInSeconds: ttlSeconds,
      previewUrl: this.previewUrl,
    };
  }

  async verifyPreviewToken(token: string) {
    try {
      const payload = await this.jwt.verifyAsync<Record<string, unknown>>(token, {
        secret: this.previewSecret(),
        audience: PREVIEW_TOKEN_AUDIENCE,
        issuer: PREVIEW_TOKEN_ISSUER,
        algorithms: ["HS256"],
      });
      if (
        payload.typ !== PREVIEW_TOKEN_TYPE ||
        payload.purpose !== PREVIEW_TOKEN_PURPOSE
      ) {
        throw new Error("Not a preview token");
      }
      return {
        valid: true,
        scope: "preview",
        actor: {
          id: (payload.actorId as string) ?? null,
          email: (payload.actorEmail as string) ?? null,
          name: (payload.actorName as string) ?? null,
        },
        expiresAt:
          typeof payload.exp === "number"
            ? new Date(payload.exp * 1000).toISOString()
            : null,
      };
    } catch {
      throw new ForbiddenException({
        statusCode: 403,
        error: "Forbidden",
        code: "INVALID_PREVIEW_TOKEN",
        message: "Preview token is invalid or has expired.",
      });
    }
  }
}
