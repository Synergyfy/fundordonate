/**
 * Ecosystem web links must never leak a production URL into a local/staging
 * run. In production the configured value is mandatory (validated on boot); in
 * every other environment we fall back to the local dev server.
 */
function resolveEcosystemWebUrl(
  configured: string | undefined,
  localDefault: string,
  productionDefault: string,
): string {
  if (configured && configured.trim()) return configured.trim();
  return process.env.NODE_ENV === "production"
    ? productionDefault
    : localDefault;
}

export default () => ({
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: parseInt(process.env.PORT ?? "5024", 10),
  cors: {
    origin: process.env.CORS_ORIGIN ?? "http://localhost:5023",
  },
  stripe: {
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  redis: {
    host: process.env.REDIS_HOST ?? "localhost",
    port: parseInt(process.env.REDIS_PORT ?? "6379", 10),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB ?? "0", 10),
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m",
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? "7d",
  },
  encryption: {
    key: process.env.TOKEN_ENCRYPTION_KEY,
  },
  mcom: {
    baseUrl: process.env.MCOM_SOLUTIONS_URL ?? "http://localhost:3010",
    clientId: process.env.MCOM_CLIENT_ID,
    clientSecret: process.env.MCOM_CLIENT_SECRET,
    // Accept the partner-doc alias as a fallback.
    apiKey: process.env.MCOM_API_KEY ?? process.env.MCOM_SOLUTION_API_KEY,
    hmacSecret: process.env.MCOM_HMAC_SECRET,
    webhookSecret: process.env.MCOM_WEBHOOK_SECRET,
    platformSlug: process.env.MCOM_PLATFORM_SLUG ?? "fundordonate",
    redirectUri: process.env.MCOM_REDIRECT_URI,
    scopes: process.env.MCOM_SCOPES ?? "profile email business membership packages",
    ssoSecret: process.env.SSO_SECRET || undefined,
    service: {
      enabled: (process.env.MCOM_SERVICE_ENABLED ?? "false") === "true",
      baseUrl: process.env.MCOM_SERVICE_BASE_URL,
      scopes: process.env.MCOM_SERVICE_SCOPES ?? "",
    },
    // Ecosystem peer: MCOM Rewards provider API (direct app-to-app, service mesh).
    rewardsBaseUrl: process.env.MCOM_REWARDS_BASE_URL ?? "http://localhost:4000",
    rewardsAudience: process.env.MCOM_REWARDS_AUDIENCE ?? "mcom-rewards",
    // Inbound lifecycle events: MCOM Rewards calls FundOrDonate with an RS256
    // service token (audience "fundordonate"), verified offline via Central's
    // JWKS. No shared HMAC secret is used between the apps.
    eventIssuer: process.env.MCOM_REWARDS_EVENT_ISSUER ?? "mcom-solutions",
    eventAudience: process.env.MCOM_REWARDS_EVENT_AUDIENCE ?? "fundordonate",
    jwksUrl: process.env.MCOM_SOLUTIONS_JWKS_URL,
  },
  // Ecosystem peer: 247GBS Audit (direct app-to-app, delegated reads).
  audit: {
    apiBaseUrl: process.env.AUDIT_API_BASE_URL ?? "http://localhost:9008",
    webUrl: process.env.AUDIT_WEB_URL ?? "http://localhost:9009",
    audience: process.env.AUDIT_AUDIENCE ?? "247gbs-audit",
    scopes: process.env.AUDIT_SCOPES ?? "preaudit:read audit:read",
    eventsEnabled: (process.env.AUDIT_EVENTS_ENABLED ?? "false") === "true",
    eventScope: process.env.AUDIT_EVENT_SCOPE ?? "audit:write",
    // How long a snapshot is trusted before a user-present read refreshes it.
    snapshotTtlMs: parseInt(process.env.AUDIT_SNAPSHOT_TTL_MS ?? "300000", 10),
    reconcileEnabled:
      (process.env.AUDIT_RECONCILE_ENABLED ?? "true") === "true",
    reconcileIntervalMs: parseInt(
      process.env.AUDIT_RECONCILE_INTERVAL_MS ?? "900000",
      10,
    ),
  },
  dashboardAccess: {
    // Bounded staleness fallback when cross-instance pub/sub is unavailable.
    cacheTtlMs: parseInt(
      process.env.DASHBOARD_ACCESS_CACHE_TTL_MS ?? "30000",
      10,
    ),
    previewTokenTtlSeconds: parseInt(
      process.env.DASHBOARD_ACCESS_PREVIEW_TOKEN_TTL_SECONDS ?? "120",
      10,
    ),
    previewUrl:
      process.env.DASHBOARD_ACCESS_PREVIEW_URL?.trim() ||
      (process.env.NODE_ENV === "production"
        ? ""
        : "http://localhost:5023/dashboard-access-preview"),
    previewAllowedOrigins:
      process.env.DASHBOARD_ACCESS_PREVIEW_ALLOWED_ORIGINS?.trim() ||
      process.env.CORS_ORIGIN?.trim() ||
      "http://localhost:5023",
    redisChannel:
      process.env.DASHBOARD_ACCESS_REDIS_CHANNEL ?? "dashboard-access:changed",
  },
  rewards: {
    // Periodic reconciliation safety net (mirror drift repair).
    reconcileEnabled: (process.env.REWARDS_RECONCILE_ENABLED ?? "true") === "true",
    reconcileIntervalMs: parseInt(
      process.env.REWARDS_RECONCILE_INTERVAL_MS ?? "900000",
      10,
    ),
    // When true (the default), campaign rewards are issued through MCOM Rewards
    // only. The legacy FundOrDonate-local issuance path stays available behind
    // this flag for migration only.
    mcomOnly: (process.env.REWARDS_MCOM_ONLY ?? "true") === "true",
    mallWebUrl: resolveEcosystemWebUrl(
      process.env.MALL_WEB_URL,
      "http://localhost:3003",
      "https://mall.mcom.com",
    ),
    centralWebUrl: resolveEcosystemWebUrl(
      process.env.CENTRAL_WEB_URL,
      "http://localhost:3000",
      "https://auth.mcomsolutions.com",
    ),
  },
});
