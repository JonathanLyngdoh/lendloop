"use client";

import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { SignOutButton, UserButton, useUser } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  CreditCardIcon,
  ClipboardListIcon,
  InboxIcon,
  LayoutDashboardIcon,
  MenuIcon,
  PackageIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import { ConvexErrorBoundary } from "@/components/convex-error-boundary";

const BASE_NAV_ITEMS = [
  { id: "dashboard", href: "#dashboard", label: "Dashboard", icon: LayoutDashboardIcon },
  { id: "all-tools", href: "#all-tools", label: "Browse Tools", icon: PackageIcon },
  { id: "my-listings", href: "#my-listings", label: "My Listings", icon: WrenchIcon },
  { id: "my-requests", href: "#my-requests", label: "My Requests", icon: ClipboardListIcon },
  { id: "incoming-requests", href: "#incoming-requests", label: "Incoming Requests", icon: InboxIcon },
  { id: "my-loans", href: "#my-loans", label: "My Loans", icon: CreditCardIcon },
] as const;

const ADMIN_NAV_ITEM = {
  id: "admin",
  href: "#admin",
  label: "Admin panel",
  icon: ShieldCheckIcon,
} as const;

export function DashboardNav({ convexEnabled = false }: { convexEnabled?: boolean }) {
  if (!convexEnabled) {
    return <DashboardNavView isAdmin={false} />;
  }
  return <DashboardNavWithRole />;
}

function DashboardNavWithRole() {
  return (
    <ConvexErrorBoundary>
      <DashboardNavWithRoleInner />
    </ConvexErrorBoundary>
  );
}

function DashboardNavWithRoleInner() {
  const me = useQuery(api.users.getMeOrNull, {});
  return <DashboardNavView isAdmin={me?.role === "admin"} />;
}

function DashboardNavView({ isAdmin }: { isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>("all-tools");
  const { user } = useUser();

  const items = isAdmin ? [...BASE_NAV_ITEMS, ADMIN_NAV_ITEM] : [...BASE_NAV_ITEMS];
  const activeItem = items.find((item) => item.id === activeSection);

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.replace("#", "");
      if (hash) setActiveSection(hash);
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  const handleNavigate = (id: string) => {
    setActiveSection(id);
    setOpen(false);
  };

  const displayName =
    user?.fullName || user?.username || "Neighbor";
  const email = user?.primaryEmailAddress?.emailAddress;

  return (
    <>
      {/* Mobile trigger + current section */}
      <div className="sticky top-14 z-30 -mx-4 mb-1 border-b border-border/70 bg-background/95 px-4 py-2 backdrop-blur-md sm:top-16 lg:hidden">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-9 gap-2 px-3"
            onClick={() => setOpen(true)}
            aria-label="Open dashboard menu"
            aria-expanded={open}
            aria-controls="dashboard-menu"
          >
            <MenuIcon className="size-4" aria-hidden="true" />
            <span className="text-sm font-medium">Menu</span>
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            {activeItem?.label ?? "Dashboard"}
          </span>
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          id="dashboard-menu"
          className="w-[min(20rem,86vw)] gap-0 p-0"
        >
          <SheetHeader className="border-b border-border/70 px-5 pb-4 pt-5">
            <SheetTitle>Dashboard</SheetTitle>
            <SheetDescription className="sr-only">
              Jump to a dashboard section
            </SheetDescription>
          </SheetHeader>

          <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3" aria-label="Dashboard sections">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;

              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => handleNavigate(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </a>
              );
            })}
          </nav>

          <div className="mt-auto border-t border-border/70 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-3">
              <UserButton />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
                {email && (
                  <p className="truncate text-xs text-muted-foreground">{email}</p>
                )}
              </div>
            </div>
            <SignOutButton redirectUrl="/">
              <Button type="button" variant="outline" className="mt-3 w-full justify-center">
                Sign out
              </Button>
            </SignOutButton>
          </div>
        </SheetContent>
      </Sheet>

      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-24 lg:block lg:w-64 lg:shrink-0 lg:self-start">
        <div className="rounded-2xl border border-border bg-card p-3">
          <p className="px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Workspace
          </p>
          <nav className="space-y-0.5" aria-label="Dashboard sections">
            {BASE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;

              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => handleNavigate(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </nav>

          {isAdmin && (
            <div className="mt-4 border-t border-border pt-4">
              <a
                href={ADMIN_NAV_ITEM.href}
                onClick={() => handleNavigate(ADMIN_NAV_ITEM.id)}
                aria-current={activeSection === ADMIN_NAV_ITEM.id ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeSection === ADMIN_NAV_ITEM.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <ADMIN_NAV_ITEM.icon className="size-4 shrink-0" aria-hidden="true" />
                Admin panel
              </a>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
