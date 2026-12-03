import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { conditionLabel, formatRate, type ToolCardData } from "@/lib/tool-types";
import { cn } from "@/lib/utils";

/**
 * Premium tool listing card.
 * Used for sample data (clearly labeled) and real Convex listings.
 * Image-forward, clean typography, condition badge, price prominence.
 */
export function ToolCard({ tool, className }: { tool: ToolCardData; className?: string }) {
  return (
    <Card
      className={cn(
        "group flex flex-col overflow-hidden border-border bg-card transition-all duration-200 hover:-translate-y-1 hover:border-border hover:shadow-md",
        className,
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {tool.image ? (
          <Image
            src={tool.image}
            alt={tool.name}
            fill
            sizes="(max-width: 768px) 100vw, 25vw"
            className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <svg
              className="size-8 opacity-40"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
              />
            </svg>
          </div>
        )}
        {tool.sample ? (
          <Badge variant="outline" className="absolute left-2 top-2 text-xs">
            Sample
          </Badge>
        ) : null}
        <Badge
          variant="secondary"
          className="absolute right-2 top-2 text-xs bg-card/90 backdrop-blur"
        >
          {conditionLabel(tool.condition)}
        </Badge>
      </div>

      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-semibold leading-snug text-foreground group-hover:text-primary transition-colors">
            {tool.name}
          </h3>
        </div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {tool.category}
        </p>
      </CardHeader>

      <CardContent className="flex-1 pb-3">
        <p className="line-clamp-2 text-sm text-muted-foreground leading-relaxed">
          {tool.description}
        </p>
      </CardContent>

      <CardFooter className="flex items-center justify-between gap-3 border-t border-border/50 pt-3">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {tool.ownerName ? (
            <span className="truncate max-w-[120px]">{tool.ownerName}</span>
          ) : (
            <span className="text-muted-foreground/60">Neighbor</span>
          )}
          {tool.locationLabel && (
            <>
              <span className="mx-0.5">·</span>
              <span className="truncate">{tool.locationLabel}</span>
            </>
          )}
        </div>
        <span className="font-medium text-foreground">{formatRate(tool.dailyRateCents)}</span>
      </CardFooter>
    </Card>
  );
}
