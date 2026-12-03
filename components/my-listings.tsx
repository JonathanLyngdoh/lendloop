"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ToolCard } from "@/components/tool-card";
import { ToolForm } from "@/components/tool-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PlusIcon, PencilIcon, Trash2Icon } from "lucide-react";
import type { ToolCondition } from "@/lib/tool-types";

type OwnerTool = {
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

function toCardData(tool: OwnerTool) {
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

export function MyListings() {
  const [showForm, setShowForm] = useState(false);
  const [editingToolId, setEditingToolId] = useState<string | null>(null);

  const tools = useQuery(api.tools.listMine, {}) as OwnerTool[] | undefined;
  const removeMutation = useMutation(api.tools.remove);

  const closeForm = () => {
    setShowForm(false);
    setEditingToolId(null);
  };

  const createListingModal = (
    <Dialog
      open={showForm}
      onOpenChange={(open) => {
        if (!open) closeForm();
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6 sm:pb-6">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-lg font-semibold tracking-tight">
            {editingToolId ? "Edit Tool" : "Create New Listing"}
          </DialogTitle>
          <DialogDescription>
            {editingToolId
              ? "Update the details for this listing."
              : "Fill in the details below to create your tool listing."}
          </DialogDescription>
        </DialogHeader>
        <ToolForm
          toolId={editingToolId ?? undefined}
          embedded
          hideHeader
          onSuccess={closeForm}
          onCancel={closeForm}
        />
      </DialogContent>
    </Dialog>
  );

  if (tools === undefined) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">My Listings</h2>
            <p className="text-sm text-muted-foreground">Tools you&apos;re lending to neighbors</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-64 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  const handleDelete = async (toolId: string) => {
    if (
      window.confirm(
        "Are you sure you want to delete this listing? This cannot be undone.",
      )
    ) {
      try {
        await removeMutation({ id: toolId as Id<"tools"> });
      } catch (err: unknown) {
        const e = err as { data?: { message?: string } };
        alert(e.data?.message || "Failed to delete tool");
      }
    }
  };

  const sectionHeader = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">My Listings</h2>
        <p className="text-sm text-muted-foreground">Tools you&apos;re lending to neighbors</p>
      </div>
      <Button
        onClick={() => {
          setEditingToolId(null);
          setShowForm(true);
        }}
        className="min-h-10 w-full px-6 sm:w-auto"
      >
        <PlusIcon className="mr-2 h-4 w-4" />
        Create Listing
      </Button>
    </div>
  );

  if (tools.length === 0) {
    return (
      <div className="space-y-6">
        {sectionHeader}
        <Card className="rounded-2xl border-2 border-dashed bg-card/50 p-8 text-center sm:p-16">
          <CardContent>
            <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-xl bg-accent text-primary">
              <PlusIcon className="size-6" aria-hidden="true" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">No listings yet</h3>
            <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
              Create your first listing to start sharing tools with neighbors.
            </p>
            <Button
              className="mt-6 min-h-10 w-full px-6 sm:w-auto"
              onClick={() => {
                setEditingToolId(null);
                setShowForm(true);
              }}
            >
              <PlusIcon className="mr-2 h-4 w-4" />
              Create Your First Listing
            </Button>
          </CardContent>
        </Card>
        {createListingModal}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {sectionHeader}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tools.map((tool: OwnerTool) => (
          <div key={tool._id} className="flex flex-col gap-3">
            <ToolCard tool={toCardData(tool)} />
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="sm"
                className="min-h-9 px-4"
                onClick={() => {
                  setEditingToolId(tool._id);
                  setShowForm(true);
                }}
              >
                <PencilIcon className="mr-1 h-3 w-3" />
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="min-h-9 px-4 text-xs"
                onClick={() => handleDelete(tool._id)}
              >
                <Trash2Icon className="mr-1 h-3 w-3" />
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>

      {createListingModal}
    </div>
  );
}
