import { ArrowLeft, Compass } from "lucide-react";

/** Generic unavailable state for role-mismatched or unmapped routes. */
export function RouteUnavailable({ dashboardHref }: { dashboardHref: string }) {
  return (
    <section
      aria-labelledby="dashboard-route-unavailable-heading"
      className="flex min-h-[55vh] items-center justify-center px-4 py-10"
      data-testid="route-unavailable"
    >
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gray-100">
          <Compass className="h-7 w-7 text-gray-500" aria-hidden="true" />
        </div>
        <h1
          id="dashboard-route-unavailable-heading"
          className="mt-4 text-xl font-bold text-gray-900"
        >
          This page isn't available for your account
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          The page you're looking for isn't available in this dashboard. Check the
          address or return to your dashboard.
        </p>
        <a
          href={dashboardHref}
          className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Dashboard
        </a>
      </div>
    </section>
  );
}
