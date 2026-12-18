import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5024),
  CORS_ORIGIN: z.string().default("http://localhost:5023"),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().or(z.literal("")),
  REDIS_DB: z.coerce.number().int().min(0).default(0),

  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET must be at least 16 characters"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET must be at least 16 characters"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),

  TOKEN_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "TOKEN_ENCRYPTION_KEY must be 32 bytes (64 hex characters)"),

  // ── MCOM Solutions Central Hub ──
  MCOM_SOLUTIONS_URL: z.string().url().default("http://localhost:3010"),
  MCOM_CLIENT_ID: z.string().min(1, "MCOM_CLIENT_ID is required"),
  MCOM_CLIENT_SECRET: z.string().min(1, "MCOM_CLIENT_SECRET is required"),
  MCOM_API_KEY: z.string().optional(),
  MCOM_SOLUTION_API_KEY: z.string().optional(),
  MCOM_HMAC_SECRET: z.string().optional(),
  MCOM_WEBHOOK_SECRET: z.string().optional(),
  MCOM_PLATFORM_SLUG: z.string().default("fundordonate"),
  MCOM_REDIRECT_URI: z.string().url("MCOM_REDIRECT_URI must be a valid URL"),
  MCOM_SCOPES: z.string().default("profile email business membership packages"),
  SSO_SECRET: z.string().optional().or(z.literal("")),

  MCOM_SERVICE_ENABLED: z
    .enum(["true", "false"])
    .default("false"),
  MCOM_SERVICE_BASE_URL: z.string().optional(),
  MCOM_SERVICE_SCOPES: z.string().optional(),

  // ── Ecosystem peer: MCOM Rewards (direct app-to-app) ──
  MCOM_REWARDS_BASE_URL: z.string().url().default("http://localhost:4000"),
  MCOM_REWARDS_AUDIENCE: z.string().default("mcom-rewards"),
  // Inbound lifecycle events are authenticated with an RS256 service token
  // (aud "fundordonate") verified offline via Central's JWKS.
  MCOM_REWARDS_EVENT_ISSUER: z.string().default("mcom-solutions"),
  MCOM_REWARDS_EVENT_AUDIENCE: z.string().default("fundordonate"),
  MCOM_SOLUTIONS_JWKS_URL: z.string().url().optional(),

  // ── Reward reconciliation safety net ──
  REWARDS_RECONCILE_ENABLED: z.enum(["true", "false"]).default("true"),
  REWARDS_RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(900000),
  // MCOM Rewards is the single source of truth. Flip to false only while
  // migrating legacy local rewards.
  REWARDS_MCOM_ONLY: z.enum(["true", "false"]).default("true"),
  // Ecosystem web URLs used in reward instructions/deep links. Required in
  // production; in development/test the app falls back to localhost so local
  // runs never emit production links.
  MALL_WEB_URL: z.string().url().optional(),
  CENTRAL_WEB_URL: z.string().url().optional(),

  // ── Ecosystem peer: 247GBS Audit (direct app-to-app, delegated reads) ──
  AUDIT_API_BASE_URL: z.string().url().default("http://localhost:9008"),
  AUDIT_WEB_URL: z.string().url().default("http://localhost:9009"),
  AUDIT_AUDIENCE: z.string().default("247gbs-audit"),
  AUDIT_SCOPES: z.string().default("preaudit:read audit:read"),
  AUDIT_EVENTS_ENABLED: z.enum(["true", "false"]).default("false"),
  AUDIT_EVENT_SCOPE: z.string().default("audit:write"),
  AUDIT_SNAPSHOT_TTL_MS: z.coerce.number().int().positive().default(300000),
  AUDIT_RECONCILE_ENABLED: z.enum(["true", "false"]).default("true"),
  AUDIT_RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(900000),

  // ── Dashboard navigation access control ──
  DASHBOARD_ACCESS_CACHE_TTL_MS: z.coerce.number().int().positive().default(30000),
  DASHBOARD_ACCESS_PREVIEW_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(120),
  DASHBOARD_ACCESS_PREVIEW_URL: z.string().url().optional(),
  DASHBOARD_ACCESS_PREVIEW_ALLOWED_ORIGINS: z.string().optional(),
  DASHBOARD_ACCESS_REDIS_CHANNEL: z.string().optional(),
}).superRefine((env, ctx) => {
  if (env.NODE_ENV !== "production") return;
  if (!env.MALL_WEB_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["MALL_WEB_URL"],
      message: "MALL_WEB_URL is required in production",
    });
  }
  if (!env.CENTRAL_WEB_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["CENTRAL_WEB_URL"],
      message: "CENTRAL_WEB_URL is required in production",
    });
  }
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validates process.env on boot. Throws a readable error listing every
 * missing/invalid variable instead of failing later at runtime.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${details}`);
  }

  return parsed.data;
}
