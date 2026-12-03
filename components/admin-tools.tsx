"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Trash2Icon } from "lucide-react";

type AdminTool = {
  _id: string;
  _creationTime: number;
  name: string;
  description: string;
  category: string;
  condition: string;
  photoStorageIds: string[];
  photoUrls: (string | null)[];
  ownerId: string;
  ownerName?: string;
  locationLabel?: string;
  dailyRateCents?: number;
  available: boolean;
  visibility: "public" | "private";
  createdAt: number;
  updatedAt: number;
};

export function AdminTools() {
  const tools = useQuery(api.tools.adminListAll, {}) as AdminTool[] | undefined;
  const removeMutation = useMutation(api.tools.adminRemove);

  if (tools === undefined) {
    return (
      <Card className="rounded-2xl border border-border bg-card">
        <CardHeader>
          <CardTitle className="text-lg font-semibold tracking-tight">All Tools</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const handleRemove = async (toolId: string) => {
    if (
      window.confirm(
        "Are you sure you want to remove this tool? This cannot be undone.",
      )
    ) {
      try {
        await removeMutation({ id: toolId as Id<"tools"> });
      } catch (err: unknown) {
        const e = err as { data?: { message?: string } };
        alert(e.data?.message || "Failed to remove tool");
      }
    }
  };

  return (
    <Card className="rounded-2xl border border-border bg-card">
      <CardHeader>
        <CardTitle className="text-lg font-semibold tracking-tight">All Tools</CardTitle>
        <CardDescription>
          Moderate every listing on LendLoop.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {tools.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-muted-foreground">No tools in the system.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {tools.map((tool) => (
              <div
                key={tool._id}
                className="flex flex-col gap-3 rounded-xl border bg-background/30 p-3 ll-card-hover sm:flex-row sm:items-center sm:justify-between sm:p-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                  <div className="relative aspect-square w-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {tool.photoUrls?.[0] ? (
                      <Image
                        src={tool.photoUrls[0]}
                        alt={tool.name}
                        fill
                        unoptimized
                        sizes="48px"
                        className="object-cover object-center"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted-foreground">
                        <svg className="size-5 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{tool.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {tool.category} · {tool.condition} · {tool.visibility}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">Owner: {tool.ownerName || tool.ownerId}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <Badge variant={tool.available ? "default" : "secondary"} className="text-xs">
                    {tool.available ? "Available" : "On Loan"}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-9 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => handleRemove(tool._id)}
                    aria-label={`Remove ${tool.name}`}
                  >
                    <Trash2Icon className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
