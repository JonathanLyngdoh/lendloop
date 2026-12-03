import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { NextFetchEvent, NextMiddleware, NextRequest } from "next/server";
import { isClerkConfigured } from "@/lib/env";

/**
 * Next.js 16 renamed `middleware.ts` to `proxy.ts`. This is Clerk's current
 * recommended Next.js proxy configuration.
 *
 * `clerkMiddleware()` (from `@clerk/nextjs/server`) makes auth state available
 * app-wide. We opt in to protection per-route with `createRouteMatcher` —
 * nothing is protected by default. `/dashboard` additionally re-checks
 * `auth()` server-side in `app/dashboard/page.tsx`; proxy alone is not
 * relied on for authorization.
 *
 * When Clerk isn't configured, proxy is a no-op AND protected routes render
 * setup instructions instead of content (no silent fail-open).
 */

const isProtectedRoute = createRouteMatcher(["/dashboard(.*)"]);

let cachedHandler: NextMiddleware | null = null;

function getClerkHandler(): NextMiddleware {
  if (cachedHandler === null) {
    cachedHandler = clerkMiddleware(async (auth, request) => {
      if (isProtectedRoute(request)) {
        await auth.protect();
      }
    });
  }
  return cachedHandler;
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!isClerkConfigured()) {
    return NextResponse.next();
  }
  return getClerkHandler()(request, event);
}

export const config = {
  matcher: [
    // Skip Next.js internals and static files, unless referenced in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes.
    "/(api|trpc)(.*)",
  ],
};
