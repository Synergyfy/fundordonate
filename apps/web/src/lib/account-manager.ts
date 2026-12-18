import { ACCOUNT_MANAGER_PATH } from "@fundordonate/dashboard-access";

/**
 * Base URL of the Central Hub / account app that hosts the account manager.
 * Configured via VITE_ACCOUNT_MANAGER_BASE_URL (falling back to the existing
 * Central Hub web app URL). Never hardcode localhost or production domains.
 */
export function getAccountManagerBaseUrl(): string {
  const configured =
    import.meta.env.VITE_ACCOUNT_MANAGER_BASE_URL ||
    import.meta.env.VITE_MCOM_CENTRAL_APP_URL ||
    "";
  return configured.trim().replace(/\/+$/, "");
}

/** Absolute (or same-origin relative when unset) Contact Account Manager URL. */
export function getContactAccountManagerUrl(): string {
  // Injected by Vite from VITE_ACCOUNT_MANAGER_BASE_URL at build/dev time so
  // the exact URL is present in the built client bundle.
  if (typeof __ACCOUNT_MANAGER_URL__ !== "undefined") {
    return __ACCOUNT_MANAGER_URL__;
  }
  const base = getAccountManagerBaseUrl();
  return `${base}${ACCOUNT_MANAGER_PATH}`;
}
