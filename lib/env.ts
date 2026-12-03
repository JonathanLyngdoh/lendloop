/**
 * Centralized environment checks.
 *
 * The app must fail with *understandable* setup instructions when Clerk or
 * Convex are not configured, rather than crashing with confusing runtime
 * errors deep inside a provider. No credentials are read from anywhere other
 * than environment variables; nothing secret is ever hardcoded.
 */

export const CLERK_SETUP_DOCS_URL = "https://clerk.com/docs/nextjs/getting-started/quickstart";
export const CONVEX_SETUP_DOCS_URL = "https://docs.convex.dev/quickstart/nextjs";
export const CONVEX_CLERK_DOCS_URL = "https://docs.convex.dev/auth/clerk";

/** True when both halves of Clerk auth are configured. */
export function isClerkConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
  );
}

/** True when a Convex deployment URL is configured. */
export function isConvexConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_CONVEX_URL);
}

/** Convex provider needs both Convex and Clerk. */
export function isConvexProviderEnabled(): boolean {
  return isConvexConfigured() && isClerkConfigured();
}

export const CLERK_REQUIRED_ENV_VARS = [
  "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "CLERK_SECRET_KEY",
] as const;

export const CONVEX_REQUIRED_ENV_VARS = ["NEXT_PUBLIC_CONVEX_URL"] as const;
