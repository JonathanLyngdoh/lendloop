"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { usePathname } from "next/navigation";
import { MenuIcon } from "lucide-react";
import {
  AuthControls,
  MobileAuthControls,
  UnconfiguredAuthControls,
} from "@/components/auth-controls";
import { SiteLogo } from "@/components/site-logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const NAV_LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#tools", label: "Tools" },
] as const;

export function SiteHeader({ clerkEnabled }: { clerkEnabled: boolean }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const authControls = clerkEnabled ? (
    <Suspense
      fallback={
        <span
          className="h-8 w-24 animate-pulse rounded-md bg-muted"
          aria-hidden="true"
        />
      }
    >
      <AuthControls />
    </Suspense>
  ) : (
    <UnconfiguredAuthControls />
  );

  const mobileAuthControls = clerkEnabled ? (
    <Suspense
      fallback={
        <span
          className="block h-9 w-full animate-pulse rounded-md bg-muted"
          aria-hidden="true"
        />
      }
    >
      <MobileAuthControls onNavigate={() => setMobileMenuOpen(false)} />
    </Suspense>
  ) : (
    <div className="[&>div]:flex-col [&>div]:items-stretch [&_a]:w-full">
      <UnconfiguredAuthControls />
    </div>
  );

  return (
    <header className="sticky top-0 z-50 border-b border-border/80 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-8">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            aria-label="LendLoop home"
          >
            <SiteLogo />
            <span className="truncate font-semibold tracking-tight text-foreground">
              LendLoop
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <Button
                key={link.href}
                asChild
                variant="ghost"
                size="sm"
                className="text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <Link href={link.href}>{link.label}</Link>
              </Button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="hidden md:flex">{authControls}</div>

          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-10 text-muted-foreground md:hidden"
                aria-label="Open main menu"
              >
                <MenuIcon className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-[min(20rem,85vw)] gap-0 p-0"
            >
              <SheetHeader className="border-b border-border/70 px-5 pb-4 pt-5">
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription className="sr-only">
                  LendLoop site navigation
                </SheetDescription>
              </SheetHeader>

              <nav
                className="flex flex-1 flex-col gap-1 overflow-y-auto p-3"
                aria-label="Mobile menu"
              >
                <Suspense fallback={<MobileNavLinks activePath={null} />}>
                  <MobileNavLinksWithPathname />
                </Suspense>
              </nav>

              <div className="mt-auto border-t border-border/70 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                {mobileAuthControls}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

const MOBILE_LINK_CLASS =
  "flex min-h-11 items-center rounded-lg px-3 text-base font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function MobileNavLinks({ activePath }: { activePath: string | null }) {
  return (
    <>
      <SheetClose asChild>
        <Link
          href="/"
          aria-current={activePath === "/" ? "page" : undefined}
          className={cn(
            MOBILE_LINK_CLASS,
            activePath === "/"
              ? "bg-accent text-foreground"
              : "text-muted-foreground",
          )}
        >
          Home
        </Link>
      </SheetClose>
      {NAV_LINKS.map((link) => (
        <SheetClose asChild key={link.href}>
          <Link
            href={link.href}
            className={cn(MOBILE_LINK_CLASS, "text-muted-foreground")}
          >
            {link.label}
          </Link>
        </SheetClose>
      ))}
    </>
  );
}

function MobileNavLinksWithPathname() {
  const pathname = usePathname();
  return <MobileNavLinks activePath={pathname} />;
}
