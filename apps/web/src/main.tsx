import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./index.css";

const rootElement = document.getElementById("root")!;
const isPreviewRoute =
  window.location.pathname.replace(/\/+$/, "") === "/dashboard-access-preview";

if (isPreviewRoute) {
  // Isolated preview route: no auth store, query client or dashboard data hooks.
  void import("./pages/DashboardAccessPreviewPage").then(
    ({ DashboardAccessPreviewPage }) => {
      ReactDOM.createRoot(rootElement).render(
        <React.StrictMode>
          <DashboardAccessPreviewPage />
        </React.StrictMode>,
      );
    },
  );
} else {
  void Promise.all([
    import("./App"),
    import("./hooks/useDashboardAccess"),
  ]).then(([appModule, accessModule]) => {
    const App = appModule.default;
    const { DashboardAccessProvider } = accessModule;
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 5 * 60 * 1000,
          retry: 1,
        },
      },
    });

    ReactDOM.createRoot(rootElement).render(
      <React.StrictMode>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <DashboardAccessProvider>
              <App />
            </DashboardAccessProvider>
          </BrowserRouter>
        </QueryClientProvider>
      </React.StrictMode>,
    );
  });
}
