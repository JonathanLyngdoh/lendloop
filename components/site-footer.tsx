import Link from "next/link";
import { CopyrightYear } from "@/components/copyright-year";
import { SiteLogo } from "@/components/site-logo";

const FOOTER_LINKS = [
  { label: "How it works", href: "/#how-it-works" },
  { label: "Tools", href: "/#tools" },
  { label: "Sign in", href: "/sign-in" },
  { label: "Sign up", href: "/sign-up" },
] as const;

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-14">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4 lg:grid-cols-5">
          <div className="col-span-2 md:col-span-1">
            <div className="mb-4 flex items-center gap-2">
              <SiteLogo className="text-primary" />
              <span className="font-semibold tracking-tight text-foreground">LendLoop</span>
            </div>
            <p className="max-w-xs text-sm text-muted-foreground">
              Borrow what you need. Lend what you don&apos;t. A neighborhood
              tool-lending marketplace built on trust and community.
            </p>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold tracking-tight text-foreground">Platform</h3>
            <ul className="space-y-3 text-sm text-muted-foreground">
              {FOOTER_LINKS.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="transition-colors hover:text-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold tracking-tight text-foreground">Community</h3>
            <ul className="space-y-3 text-sm text-muted-foreground">
              {["How to list", "Borrowing guide", "Safety tips", "Community guidelines"].map((label) => (
                <li key={label}>
                  <span title="Coming soon" aria-disabled="true" className="cursor-default text-muted-foreground/70">
                    {label}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-4 text-sm font-semibold tracking-tight text-foreground">Company</h3>
            <ul className="space-y-3 text-sm text-muted-foreground">
              {["About", "Contact", "Privacy", "Terms"].map((label) => (
                <li key={label}>
                  <span title="Coming soon" aria-disabled="true" className="cursor-default text-muted-foreground/70">
                    {label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-4 border-t border-border/50 pt-6 text-xs text-muted-foreground sm:mt-12 sm:flex-row sm:items-center sm:pt-8">
          <p>© <CopyrightYear /> LendLoop. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            {["Twitter", "Instagram", "Email"].map((label) => (
              <span key={label} title="Coming soon" aria-disabled="true" className="cursor-default text-muted-foreground/70">
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
