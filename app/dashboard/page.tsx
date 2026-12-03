import { Suspense } from "react";
import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AllTools } from "@/components/all-tools";
import { MyListings } from "@/components/my-listings";
import { MyRequests } from "@/components/my-requests";
import { IncomingRequests } from "@/components/incoming-requests";
import { MyLoans } from "@/components/my-loans";
import { Badge } from "@/components/ui/badge";
import { DashboardNav } from "@/components/dashboard-nav";
import { ClerkSetupNotice } from "@/components/setup-notice";
import { isClerkConfigured, isConvexProviderEnabled } from "@/lib/env";
import { AdminPanelClient } from "@/components/admin-panel";
import { UserSync } from "@/components/user-sync";
import { Skeleton } from "@/components/ui/skeleton";
import { ConvexErrorBoundary } from "@/components/convex-error-boundary";

export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <main
      id="dashboard"
      className="mx-auto w-full max-w-7xl flex-1 scroll-mt-24 px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-8 lg:px-8 lg:py-12"
    >
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent />
      </Suspense>
    </main>
  );
}

async function DashboardContent() {
  if (!isClerkConfigured()) {
    return <ClerkSetupNotice />;
  }

  const { userId } = await auth();
  if (!userId) {
    redirect(`/sign-in?redirect_url=${encodeURIComponent("/dashboard")}`);
  }

  const user = await currentUser();
  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "neighbor";

  const convexEnabled = isConvexProviderEnabled();

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
      <DashboardNav convexEnabled={convexEnabled} />

      <div className="flex min-w-0 flex-1 flex-col gap-8">
        {convexEnabled ? <UserSync /> : null}

        <header className="space-y-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="break-words text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                Welcome, {displayName}
              </h1>
              <p className="text-sm text-muted-foreground">
                Manage your tools, requests, and loans.
              </p>
            </div>
            <Badge variant="secondary" className="shrink-0">Active</Badge>
          </div>
          <div className="mt-6 border-t border-border/40" />
        </header>

        {/* ALL TOOLS */}
        <section id="all-tools" className="scroll-mt-32 space-y-4 lg:scroll-mt-24">
          {convexEnabled ? (
            <ConvexErrorBoundary>
              <AllTools />
            </ConvexErrorBoundary>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">All Tools</h2>
              <Badge variant="outline" className="text-muted-foreground">Setup needed</Badge>
            </div>
          )}
        </section>

        {/* MY LISTINGS */}
        <section id="my-listings" className="scroll-mt-32 space-y-4 lg:scroll-mt-24">
          <ConvexErrorBoundary>
            <MyListings />
          </ConvexErrorBoundary>
        </section>

        {/* MY REQUESTS */}
        <section id="my-requests" className="scroll-mt-32 space-y-4 lg:scroll-mt-24">
          <ConvexErrorBoundary>
            <MyRequests />
          </ConvexErrorBoundary>
        </section>

        {/* INCOMING REQUESTS */}
        <section id="incoming-requests" className="scroll-mt-32 space-y-4 lg:scroll-mt-24">
          <ConvexErrorBoundary>
            <IncomingRequests />
          </ConvexErrorBoundary>
        </section>

        {/* MY LOANS */}
        <section id="my-loans" className="scroll-mt-32 space-y-4 lg:scroll-mt-24">
          <ConvexErrorBoundary>
            <MyLoans />
          </ConvexErrorBoundary>
        </section>

        {/* ADMIN */}
        <section id="admin" className="scroll-mt-32 space-y-4 lg:scroll-mt-24">
          <AdminDashboardSection />
        </section>
      </div>
    </div>
  );
}

function AdminDashboardSection() {
  if (!isConvexProviderEnabled()) return null;
  return (
    <div className="space-y-4">
      <AdminPanelClient />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-8 lg:flex-row" aria-busy="true">
      <Skeleton className="h-64 w-60 rounded-2xl" />
      <div className="flex-1 space-y-6">
        <Skeleton className="h-8 w-3/4" />
        <div className="mt-6 border-t border-border/40" />
        <Skeleton className="h-48 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    </div>
  );
}
