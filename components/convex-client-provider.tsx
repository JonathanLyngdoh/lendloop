"use client";

import { useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { ReactNode } from "react";

/**
 * Convex + Clerk provider wrapper.
 *
 * Current official Convex + Clerk Next.js integration:
 *  - `<ClerkProvider>` must wrap this component (see app/layout.tsx),
 *  - a client-only wrapper creates `ConvexReactClient`,
 *  - `ConvexProviderWithClerk` receives Clerk's `useAuth`.
 *
 * When `enabled` is false (no `NEXT_PUBLIC_CONVEX_URL`, or Clerk not
 * configured), children render without a Convex provider and Convex-dependent
 * views show understandable setup instructions instead of crashing.
 * `enabled` is computed server-side in app/layout.tsx.
 */

// Created once, outside render (official Convex guidance). Only used when a
// Convex URL is configured; otherwise this component isn't rendered.
const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

export function ConvexClientProvider({
  children,
  enabled,
}: {
  children: ReactNode;
  enabled: boolean;
}) {
  if (!enabled || convex === null) {
    return <>{children}</>;
  }

  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}
