"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ToolCard } from "@/components/tool-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BorrowRequestDialogTrigger } from "@/components/borrow-request-dialog";
import { SearchIcon } from "lucide-react";
import type { ToolCardData, ToolCondition } from "@/lib/tool-types";

const CATEGORIES = [
  "All",
  "Power tools",
  "Hand tools",
  "Gardening",
  "Cleaning",
  "Automotive",
  "Construction",
  "Measuring",
  "Safety",
  "Electrical",
  "Plumbing",
  "Painting",
  "Other",
] as const;

type PublicTool = FunctionReturnType<typeof api.tools.listPublic>[number];

export function AllTools() {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("All");

  const tools = useQuery(api.tools.listPublic, {});
  const myTools = useQuery(api.tools.listMine, {});
  const myToolIds = new Set((myTools ?? []).map((tool) => tool._id));

  const isLoading = tools === undefined;

  const filteredTools = tools
    ? tools.filter((tool) => {
        const matchesSearch =
          searchQuery === "" ||
          tool.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          tool.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
          tool.category.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesCategory =
          categoryFilter === "All" || tool.category === categoryFilter;
        return matchesSearch && matchesCategory;
      })
    : [];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">All Tools</h2>
          <p className="text-sm text-muted-foreground">
            Browse tools available to borrow from neighbors near you.
          </p>
        </div>

        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-nowrap">
          <div className="relative w-full sm:w-72">
            <SearchIcon
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              placeholder="Search tools by name or category…"
              aria-label="Search tools"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              disabled={isLoading}
              className="w-full pl-10 text-sm"
            />
          </div>
          <Select
            value={categoryFilter}
            onValueChange={setCategoryFilter}
            disabled={isLoading}
          >
            <SelectTrigger className="w-full sm:w-[200px]" aria-label="Filter by category">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : filteredTools.length === 0 ? (
        <EmptyState searchQuery={searchQuery} categoryFilter={categoryFilter} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTools.map((tool) => (
            <div key={tool._id} className="flex flex-col gap-3">
              <ToolCard tool={toCardData(tool)} />
              {myToolIds.has(tool._id) ? (
                <Button className="w-full" variant="secondary" disabled>
                  Your listing
                </Button>
              ) : (
                <BorrowRequestDialogTrigger
                  toolId={tool._id as Id<"tools">}
                  toolName={tool.name}
                >
                  <Button className="w-full" variant="outline">
                    Request to borrow
                  </Button>
                </BorrowRequestDialogTrigger>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">All Tools</h2>
          <p className="text-sm text-muted-foreground">
            Browse tools available to borrow from neighbors near you.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-nowrap">
          <div className="relative w-full sm:w-72">
            <SearchIcon
              className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              placeholder="Search tools…"
              aria-label="Search tools"
              disabled
              className="w-full pl-10 text-sm"
            />
          </div>
          <Select disabled>
            <SelectTrigger className="w-full sm:w-[200px]" aria-label="Filter by category">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>{cat}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="space-y-3">
            <Skeleton className="h-56 w-full rounded-2xl" />
            <div className="h-4 w-32 rounded bg-muted animate-pulse" />
            <div className="h-4 w-24 rounded bg-muted/50 animate-pulse" />
            <div className="h-4 w-full rounded bg-muted animate-pulse" />
            <div className="h-10 w-full rounded-full bg-muted animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyState({ searchQuery, categoryFilter }: { searchQuery: string; categoryFilter: string }) {
  const hasFilters = searchQuery !== "" || categoryFilter !== "All";
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center sm:p-16">
      <div className="flex size-16 items-center justify-center rounded-xl bg-accent mx-auto mb-4 text-primary">
        <SearchIcon className="size-6" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-semibold text-foreground">{hasFilters ? "No tools match your filters" : "No public tools yet"}</h3>
      <p className="mt-2 text-sm text-muted-foreground max-w-xs mx-auto">
        {hasFilters
          ? "Try adjusting your search or category to find what you're looking for."
          : "Once neighbors publish listings, they'll appear here."}
      </p>
    </div>
  );
}

function toCardData(tool: PublicTool): ToolCardData {
  return {
    id: tool._id,
    name: tool.name,
    description: tool.description,
    category: tool.category,
    condition: tool.condition as ToolCondition,
    ownerName: tool.ownerName,
    locationLabel: tool.locationLabel,
    dailyRateCents: tool.dailyRateCents,
    image: (tool.photoUrls ?? []).find((url): url is string => url !== null),
  };
}
