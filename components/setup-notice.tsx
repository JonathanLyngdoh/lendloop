import { AlertTriangleIcon } from "lucide-react";
import {
  CLERK_REQUIRED_ENV_VARS,
  CLERK_SETUP_DOCS_URL,
  CONVEX_CLERK_DOCS_URL,
  CONVEX_REQUIRED_ENV_VARS,
  CONVEX_SETUP_DOCS_URL,
} from "@/lib/env";

/**
 * Understandable setup instructions shown when required credentials are
 * missing. Never renders or leaks any secret values — only variable NAMES.
 */
function SetupNoticeShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="mx-auto my-8 max-w-2xl rounded-xl border border-amber-300/60 bg-amber-50 p-6 text-amber-950 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="space-y-3 text-sm leading-relaxed">
          <h2 className="text-base font-semibold">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}

export function ClerkSetupNotice() {
  return (
    <SetupNoticeShell title="Clerk authentication isn't configured yet">
      <p>
        This part of LendLoop requires Clerk, and no credentials are currently set.
        Nothing here is faked — authentication is simply disabled until you add keys.
      </p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          Create an application at{" "}
          <a className="underline" href="https://dashboard.clerk.com" target="_blank" rel="noreferrer">
            dashboard.clerk.com
          </a>
          .
        </li>
        <li>
          Copy your <strong>Publishable key</strong> and <strong>Secret key</strong> into a local{" "}
          <code className="rounded bg-amber-100 px-1">.env.local</code> file (see{" "}
          <code className="rounded bg-amber-100 px-1">.env.example</code>).
        </li>
        <li>Restart the dev server.</li>
      </ol>
      <p className="font-medium">Required environment variables:</p>
      <ul className="list-disc space-y-1 pl-5 font-mono text-xs">
        {CLERK_REQUIRED_ENV_VARS.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <p>
        Official setup:{" "}
        <a className="underline" href={CLERK_SETUP_DOCS_URL} target="_blank" rel="noreferrer">
          {CLERK_SETUP_DOCS_URL}
        </a>
      </p>
    </SetupNoticeShell>
  );
}

export function ConvexSetupNotice() {
  return (
    <SetupNoticeShell title="Convex database isn't configured yet">
      <p>
        LendLoop can render public pages without a backend, but this view needs a Convex
        deployment. No fake data is shown in its place.
      </p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>
          Run <code className="rounded bg-amber-100 px-1">npx convex dev</code> and follow the
          prompts to create or select a deployment.
        </li>
        <li>
          Convex writes <code className="rounded bg-amber-100 px-1">NEXT_PUBLIC_CONVEX_URL</code>{" "}
          to <code className="rounded bg-amber-100 px-1">.env.local</code>.
        </li>
        <li>
          For authenticated features, activate the{" "}
          <a className="underline" href="https://dashboard.clerk.com/apps/setup/convex" target="_blank" rel="noreferrer">
            Convex integration in Clerk
          </a>{" "}
          and run{" "}
          <code className="rounded bg-amber-100 px-1">
            npx convex env set CLERK_JWT_ISSUER_DOMAIN &lt;clerk-frontend-api-url&gt;
          </code>
          .
        </li>
      </ol>
      <p className="font-medium">Required environment variables:</p>
      <ul className="list-disc space-y-1 pl-5 font-mono text-xs">
        {CONVEX_REQUIRED_ENV_VARS.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <p>
        Official setup:{" "}
        <a className="underline" href={CONVEX_SETUP_DOCS_URL} target="_blank" rel="noreferrer">
          {CONVEX_SETUP_DOCS_URL}
        </a>
        {" · "}
        <a className="underline" href={CONVEX_CLERK_DOCS_URL} target="_blank" rel="noreferrer">
          Clerk + Convex auth
        </a>
      </p>
    </SetupNoticeShell>
  );
}
