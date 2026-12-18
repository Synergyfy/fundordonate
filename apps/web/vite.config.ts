import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "path";

const PREVIEW_PATH = "/dashboard-access-preview";

function previewHeaders(env: Record<string, string>): Record<string, string> {
  const configured = (env.VITE_DASHBOARD_ACCESS_ADMIN_ORIGINS || env.CORS_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const ancestors = Array.from(new Set(["'self'", ...configured])).join(" ");
  return {
    "Content-Security-Policy": `frame-ancestors ${ancestors};`,
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname), "");
  const headers = previewHeaders(env);

  const applyPreviewHeaders = (
    req: { url?: string },
    res: { setHeader: (name: string, value: string) => void },
    next: () => void,
  ) => {
    if (req.url?.startsWith(PREVIEW_PATH)) {
      for (const [name, value] of Object.entries(headers)) {
        res.setHeader(name, value);
      }
    }
    next();
  };

  const accountManagerBase = (
    env.VITE_ACCOUNT_MANAGER_BASE_URL ||
    env.VITE_MCOM_CENTRAL_APP_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  return {
    define: {
      __ACCOUNT_MANAGER_URL__: JSON.stringify(
        `${accountManagerBase}/dashboard/account-manager`,
      ),
    },
    plugins: [
      {
        name: "dashboard-access-preview-headers",
        configureServer(server) {
          server.middlewares.use(applyPreviewHeaders);
        },
        configurePreviewServer(server) {
          server.middlewares.use(applyPreviewHeaders);
        },
      },
      react(),
      tsconfigPaths(),
    ],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: {
      port: 5023,
      proxy: {
        "/api": {
          target: "http://localhost:5024",
          changeOrigin: true,
        },
      },
    },
  };
});
