/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_APP_NAME: string;
  readonly VITE_APP_URL: string;
  readonly VITE_MCOM_CENTRAL_URL: string;
  readonly VITE_MCOM_CENTRAL_APP_URL: string;
  readonly VITE_MCOM_CLIENT_ID: string;
  readonly VITE_MCOM_REDIRECT_URI: string;
  readonly VITE_ACCOUNT_MANAGER_BASE_URL?: string;
  readonly VITE_DASHBOARD_ACCESS_PREVIEW_URL?: string;
  readonly VITE_DASHBOARD_ACCESS_ADMIN_ORIGINS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare const __ACCOUNT_MANAGER_URL__: string;
