import { useEffect, useRef } from "react";
import { LockKeyhole, ArrowLeft, LifeBuoy } from "lucide-react";
import { getContactAccountManagerUrl } from "@/lib/account-manager";

export interface AccessDeniedProps {
  pageLabel: string;
  dashboardHref: string;
  /** Override resolved from env; primarily for tests. */
  accountManagerHref?: string;
}

/**
 * Restricted screen for an admin-disabled page/section. This exact component
 * is reused by the admin live simulator (isolated preview route).
 */
export function AccessDenied({
  pageLabel,
  dashboardHref,
  accountManagerHref,
}: AccessDeniedProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const contactHref = accountManagerHref ?? getContactAccountManagerUrl();

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      role="alert"
      aria-labelledby="dashboard-access-denied-heading"
      className="flex min-h-[55vh] items-center justify-center px-4 py-10"
      data-testid="access-denied"
    >
      <div className="fd-access-denied-panel w-full max-w-lg rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-50">
          <LockKeyhole className="h-8 w-8 text-amber-600" aria-hidden="true" />
        </div>
        <h1
          id="dashboard-access-denied-heading"
          ref={headingRef}
          tabIndex={-1}
          className="mt-5 text-2xl font-bold tracking-tight text-gray-900 outline-none"
        >
          You can't access this page for now
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          {pageLabel} is currently unavailable for your account. Please contact your
          account manager for assistance.
        </p>
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <a
            href={contactHref}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
            data-testid="contact-account-manager"
          >
            <LifeBuoy className="h-4 w-4" aria-hidden="true" />
            Contact Account Manager
          </a>
          <a
            href={dashboardHref}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-5 py-3 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
            data-testid="back-to-dashboard"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Dashboard
          </a>
        </div>
      </div>
    </section>
  );
}
