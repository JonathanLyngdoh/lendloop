import Link from "next/link";
import { ArrowRightIcon, HandshakeIcon, RepeatIcon, MapPinIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToolCard } from "@/components/tool-card";
import { SAMPLE_TOOLS } from "@/lib/sample-tools";
import type { ToolCardData } from "@/lib/tool-types";

const FEATURES = [
  {
    icon: MapPinIcon,
    title: "Tools nearby",
    body: "Find what your neighbors are lending — just blocks away.",
  },
  {
    icon: HandshakeIcon,
    title: "Trust and transparency",
    body: "Clear terms, borrower and lender profiles, and straightforward approvals.",
  },
  {
    icon: RepeatIcon,
    title: "Share, don't buy",
    body: "Save money and reduce clutter by borrowing tools you only need occasionally.",
  },
] as const;

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Browse",
    body: "Discover tools your neighbors are happy to lend.",
  },
  {
    step: "2",
    title: "Request",
    body: "Pick dates and send a borrow request to the owner.",
  },
  {
    step: "3",
    title: "Pick up",
    body: "Meet locally, borrow the tool, and return it when you're done.",
  },
] as const;

export default function LandingPage() {
  const samples: ToolCardData[] = SAMPLE_TOOLS.map((tool) => ({
    id: tool.id,
    name: tool.name,
    description: tool.description,
    category: tool.category,
    condition: tool.condition,
    ownerName: tool.ownerName,
    locationLabel: tool.locationLabel,
    dailyRateCents: tool.dailyRateCents,
    image: tool.image,
    sample: true,
  }));

  return (
    <main className="flex-1">
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-border/60">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-24 lg:px-8 lg:py-32">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="secondary" className="mb-6 inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
              <span className="text-xs font-medium uppercase tracking-wider">Neighborhood tool lending</span>
            </Badge>
            <h1 className="text-balance text-4xl font-semibold leading-tight tracking-tight sm:text-6xl lg:text-7xl">
              Borrow what you need.<br />
              <span className="text-primary">Lend what you don&apos;t.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:mt-6 sm:text-lg">
              LendLoop is a modern community marketplace for borrowing and lending tools
              with the neighbors on your block — no clutter, no trip to the hardware store.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:mt-10 sm:flex-row sm:gap-4">
              <Button asChild size="lg" className="min-h-11 w-full px-8 sm:w-auto">
                <Link href="/sign-in">
                  Sign in to lend or borrow
                  <ArrowRightIcon className="ml-2 size-5" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="min-h-11 w-full px-8 sm:w-auto">
                <Link href="#tools">Browse tools</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="scroll-mt-20 border-b border-border/60 py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center sm:mb-12">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">Built for sharing</h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:mt-4 sm:text-lg">
              Everything you need to borrow and lend with confidence.
            </p>
          </div>
          <div className="grid gap-6 sm:grid-cols-3 lg:gap-12">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 ll-card-hover sm:p-8"
              >
                <div className="flex size-12 items-center justify-center rounded-xl bg-accent text-primary">
                  <feature.icon className="size-6" aria-hidden="true" />
                </div>
                <h3 className="text-lg font-semibold tracking-tight">{feature.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{feature.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="scroll-mt-20 py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center sm:mb-12">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:mt-4 sm:text-lg">
              A simple loop: borrow, lend, repeat.
            </p>
          </div>
          <div className="grid gap-6 sm:grid-cols-3 sm:gap-12">
            {HOW_IT_WORKS.map((step) => (
              <div
                key={step.step}
                className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card p-6 text-center ll-card-hover sm:p-8 sm:text-left"
              >
                <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <span className="text-sm font-semibold">{step.step}</span>
                </div>
                <h3 className="text-lg font-semibold tracking-tight">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURED TOOLS */}
      <section id="tools" className="scroll-mt-20 border-t border-border/60 py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="ll-section-header">
            <div>
              <h2 className="ll-section-title">Tools near you</h2>
              <p className="ll-section-subtitle">A preview of what neighbors share on LendLoop.</p>
            </div>
            <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
              Sample listings — not real data
            </Badge>
          </div>

          <div className="mt-6 grid gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {samples.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>

          <div className="mt-8 rounded-2xl border border-border bg-card p-6 text-center sm:mt-12 sm:p-12">
            <h3 className="text-lg font-semibold tracking-tight sm:text-2xl">
              Ready to share your tools?
            </h3>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground sm:mt-4">
              Sign in to start lending or borrowing. Your neighborhood, minus the clutter.
            </p>
            <Button asChild size="lg" className="mt-6 min-h-11 w-full px-8 sm:w-auto">
              <Link href="/sign-in">Sign in to lend or borrow</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-12 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-border bg-primary p-8 text-center text-primary-foreground sm:p-14">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-4xl">
              Join your neighborhood tool library
            </h2>
            <p className="mt-3 text-base leading-relaxed text-primary-foreground/90 sm:mt-4 sm:text-lg">
              Sign up to list your tools, borrow from neighbors, and build a more
              connected community — one tool at a time.
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:mt-8 sm:flex-row sm:gap-4">
              <Button
                asChild
                size="lg"
                className="min-h-11 w-full bg-primary-foreground px-10 text-primary hover:bg-primary-foreground/90 sm:w-auto"
              >
                <Link href="/sign-in">Get started</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="min-h-11 w-full border-primary-foreground/40 bg-transparent px-10 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground sm:w-auto"
              >
                <Link href="#tools">Browse tools</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
