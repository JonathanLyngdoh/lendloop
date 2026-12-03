"use client";

import Link from "next/link";
import {
  Show,
  SignInButton,
  SignOutButton,
  SignUpButton,
  UserButton,
  useUser,
} from "@clerk/nextjs";
import { Button } from "@/components/ui/button";

/**
 * Sign-in / sign-up / sign-out controls.
 *
 * Current Clerk Core 3 components. `<Show>` reads request state, so callers
 * must render this inside a `<Suspense>` boundary when Cache Components are
 * enabled. Only rendered when Clerk is configured.
 */
export function AuthControls() {
  return (
    <div className="flex items-center gap-2">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <Button variant="ghost" size="sm">
            Sign in
          </Button>
        </SignInButton>
        <SignUpButton mode="modal">
          <Button variant="outline" size="sm">
            Sign up
          </Button>
        </SignUpButton>
      </Show>
      <Show when="signed-in">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard">Dashboard</Link>
        </Button>
        <UserButton />
        <SignOutButton>
          <Button variant="ghost" size="sm">
            Sign out
          </Button>
        </SignOutButton>
      </Show>
    </div>
  );
}

/**
 * Full-width auth block for the mobile navigation drawer. Signed-in users get
 * a profile summary, a Dashboard link and Sign out; signed-out users get
 * links to the dedicated auth pages (closing the drawer first).
 */
export function MobileAuthControls({
  onNavigate,
}: {
  onNavigate?: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Show when="signed-out">
        <Button
          asChild
          variant="outline"
          size="lg"
          className="w-full justify-center"
        >
          <Link href="/sign-in" onClick={onNavigate}>
            Sign in
          </Link>
        </Button>
        <Button asChild size="lg" className="w-full justify-center">
          <Link href="/sign-up" onClick={onNavigate}>
            Sign up
          </Link>
        </Button>
      </Show>
      <Show when="signed-in">
        <SignedInMobileProfile onNavigate={onNavigate} />
      </Show>
    </div>
  );
}

function SignedInMobileProfile({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useUser();
  const displayName = user?.fullName || user?.username || "Account";
  const email = user?.primaryEmailAddress?.emailAddress;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-lg border border-border/70 bg-muted/40 p-2.5">
        <UserButton />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">
            {displayName}
          </p>
          {email && (
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          )}
        </div>
      </div>
      <Button
        asChild
        variant="outline"
        size="lg"
        className="w-full justify-center"
      >
        <Link href="/dashboard" onClick={onNavigate}>
          Dashboard
        </Link>
      </Button>
      <SignOutButton>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="w-full justify-center"
          onClick={onNavigate}
        >
          Sign out
        </Button>
      </SignOutButton>
    </div>
  );
}

/** Fallback controls when Clerk is not configured — no fake auth. */
export function UnconfiguredAuthControls() {
  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="ghost" size="sm">
        <Link href="/sign-in">Sign in</Link>
      </Button>
      <Button asChild variant="outline" size="sm">
        <Link href="/sign-up">Sign up</Link>
      </Button>
    </div>
  );
}
