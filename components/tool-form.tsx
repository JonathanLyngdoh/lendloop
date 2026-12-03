"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { FunctionReturnType } from "convex/server";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Upload, X, Loader2 } from "lucide-react";
import { useAuth } from "@clerk/nextjs";
import { cn } from "@/lib/utils";

interface ToolFormProps {
  toolId?: string;
  onSuccess?: () => void;
  onCancel?: () => void;
  /** Render without the outer card surface (used inside a dialog). */
  embedded?: boolean;
  /** Hide the built-in title/description (the dialog supplies its own heading). */
  hideHeader?: boolean;
}

const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "like_new", label: "Like new" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "worn", label: "Worn" },
] as const;

const CATEGORIES = [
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

type ExistingTool = NonNullable<FunctionReturnType<typeof api.tools.getMine>>;

export function ToolForm({ toolId, onSuccess, onCancel, embedded, hideHeader }: ToolFormProps) {
  const existingTool = useQuery(
    api.tools.getMine,
    toolId ? { id: toolId as Id<"tools"> } : "skip",
  );

  if (toolId && existingTool === undefined) {
    return (
      <Card className="w-full max-w-2xl rounded-2xl border border-border">
        <CardContent className="p-12 text-center">
          <Loader2 className="mx-auto mb-4 h-5 w-5 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Loading listing…</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <ToolFormInner
      key={existingTool?._id ?? "new-tool"}
      toolId={toolId}
      initial={existingTool ?? null}
      onSuccess={onSuccess}
      onCancel={onCancel}
      embedded={embedded}
      hideHeader={hideHeader}
    />
  );
}

function ToolFormInner({
  toolId,
  initial,
  onSuccess,
  onCancel,
  embedded,
  hideHeader,
}: {
  toolId?: string;
  initial: ExistingTool | null;
  onSuccess?: () => void;
  onCancel?: () => void;
  embedded?: boolean;
  hideHeader?: boolean;
}) {
  const router = useRouter();
  const { getToken } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>(() => initial?.photoStorageIds ?? []);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initial) {
      (initial.photoStorageIds ?? []).forEach((id, index) => {
        const url = initial.photoUrls?.[index];
        if (url) map[id] = url;
      });
    }
    return map;
  });
  const objectUrls = useRef<string[]>([]);
  useEffect(() => {
    const urls = objectUrls.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);
  const [uploadingPhotos, setUploadingPhotos] = useState<string[]>([]);
  const [formData, setFormData] = useState(() => ({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    category: initial?.category ?? undefined,
    condition: (initial?.condition ?? "good") as "new" | "like_new" | "good" | "fair" | "worn",
    locationLabel: initial?.locationLabel ?? "",
    dailyRateCents: initial?.dailyRateCents?.toString() ?? "",
    visibility: initial?.visibility ?? "public",
  }));

  const createMutation = useMutation(api.tools.create);
  const updateMutation = useMutation(api.tools.update);
  const generateUploadUrlMutation = useMutation(api.tools.generateUploadUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const dailyRateCents = formData.dailyRateCents
        ? Math.round(parseFloat(formData.dailyRateCents) * 100)
        : undefined;

      if (!formData.name.trim()) {
        throw new Error("Tool name is required");
      }
      if (!formData.description.trim()) {
        throw new Error("Description is required");
      }
      if (!formData.category) {
        throw new Error("Category is required");
      }

      const payload = {
        name: formData.name,
        description: formData.description,
        category: formData.category,
        condition: formData.condition,
        photoStorageIds: photos,
        locationLabel: formData.locationLabel || undefined,
        dailyRateCents,
        visibility: formData.visibility,
      };

      if (toolId) {
        await updateMutation({
          id: toolId as Id<"tools">,
          ...payload,
          locationLabel: formData.locationLabel.trim() || null,
          dailyRateCents: dailyRateCents ?? null,
        });
      } else {
        await createMutation(payload);
      }
      onSuccess?.();
      router.refresh();
    } catch (err) {
      const e = err as { data?: { message?: string } };
      setError(e.data?.message || "Failed to save tool");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePhotoUpload = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("File must be smaller than 5MB");
      return;
    }

    const tempId = `temp-${Date.now()}`;
    setUploadingPhotos((prev) => [...prev, tempId]);

    try {
      const uploadUrl = await generateUploadUrlMutation();
      const token = await getToken();
      const response = await fetch(uploadUrl, {
        method: "POST",
        body: file,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const { storageId } = await response.json();
      const previewUrl = URL.createObjectURL(file);
      objectUrls.current.push(previewUrl);
      setPhotos((prev) => [...prev, storageId]);
      setPhotoUrls((prev) => ({ ...prev, [storageId]: previewUrl }));
    } catch {
      setError("Failed to upload photo");
    } finally {
      setUploadingPhotos((prev) => prev.filter((id) => id !== tempId));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      Array.from(files).forEach(handlePhotoUpload);
    }
  };

  const removePhoto = (storageId: string) => {
    setPhotos((prev) => prev.filter((id) => id !== storageId));
    setPhotoUrls((prev) => {
      const next = { ...prev };
      delete next[storageId];
      return next;
    });
  };

  const isEditing = !!toolId;

  return (
    <Card
      className={cn(
        "w-full max-w-2xl rounded-2xl border border-border bg-card shadow-sm",
        embedded && "max-w-none rounded-none border-0 bg-transparent shadow-none",
      )}
    >
      {!hideHeader && (
        <CardHeader className={embedded ? "px-0 pr-10 pt-0" : undefined}>
          <CardTitle className="text-lg font-semibold tracking-tight">
            {isEditing ? "Edit Tool" : "Create New Listing"}
          </CardTitle>
          <CardDescription>
            Fill in the details below to {isEditing ? "update" : "create"} your tool listing.
          </CardDescription>
        </CardHeader>
      )}

      {error && (
        <Alert className={cn("mt-4", embedded ? "mx-0" : "mx-6")} variant="destructive">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className={cn("space-y-6", embedded ? "pt-6" : "p-6")}>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name" className="text-sm font-semibold text-foreground">
              Tool Name *
            </Label>
            <Input
              id="name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., Cordless Drill"
              required
              maxLength={80}
              className="text-sm"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="category" className="text-sm font-semibold text-foreground">
              Category *
            </Label>
            <Select
              value={formData.category ?? ""}
              onValueChange={(value) =>
                setFormData({ ...formData, category: value || undefined })
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Select category" />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="description" className="text-sm font-semibold text-foreground">
            Description *
          </Label>
          <Textarea
            id="description"
            value={formData.description}
            onChange={(e) =>
              setFormData({ ...formData, description: e.target.value })
            }
            placeholder="Describe the tool&apos;s features, condition, and any included accessories…"
            required
            maxLength={1000}
            rows={4}
            className="text-sm"
          />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="condition" className="text-sm font-semibold text-foreground">
              Condition
            </Label>
            <Select
              value={formData.condition}
              onValueChange={(value) =>
                setFormData({
                  ...formData,
                  condition: value as "new" | "like_new" | "good" | "fair" | "worn",
                })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONDITIONS.map((cond) => (
                  <SelectItem key={cond.value} value={cond.value}>
                    {cond.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dailyRateCents" className="text-sm font-semibold text-foreground">
              Daily Rate
            </Label>
            <span className="text-xs text-muted-foreground">Optional — leave blank for free</span>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <Input
                id="dailyRateCents"
                type="number"
                step="0.01"
                min="0"
                max="1000"
                className="pl-7 text-sm"
                value={formData.dailyRateCents}
                onChange={(e) =>
                  setFormData({ ...formData, dailyRateCents: e.target.value })
                }
                placeholder="0.00"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="locationLabel" className="text-sm font-semibold text-foreground">
            Location Label
          </Label>
          <span className="text-xs text-muted-foreground">Coarse neighborhood only</span>
          <Input
            id="locationLabel"
            value={formData.locationLabel}
            onChange={(e) => setFormData({ ...formData, locationLabel: e.target.value })}
            placeholder="e.g., Downtown, Near Main St"
            maxLength={60}
            className="text-sm"
          />
          <p className="text-xs text-muted-foreground">
            No exact addresses — neighborhood only.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="visibility" className="text-sm font-semibold text-foreground">
            Visibility *
          </Label>
          <Select
            value={formData.visibility}
            onValueChange={(value) =>
              setFormData({ ...formData, visibility: value as "public" | "private" })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="public">Public — visible to everyone</SelectItem>
              <SelectItem value="private">Private — direct link only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label className="text-sm font-semibold text-foreground">Photos</Label>
          <span className="text-xs text-muted-foreground">Max 6 images</span>
          <div className="flex flex-wrap gap-2">
            {photos.map((storageId, index) => {
              const previewUrl = photoUrls[storageId];
              return (
                <div key={storageId} className="relative aspect-square w-20 rounded-lg overflow-hidden bg-muted">
                  {previewUrl ? (
                    <Image
                      src={previewUrl}
                      alt={`Photo ${index + 1}`}
                      fill
                      unoptimized
                      sizes="80px"
                      className="object-cover object-center"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <Upload className="size-5 opacity-40" aria-hidden="true" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removePhoto(storageId)}
                    className="absolute top-1 right-1 rounded-full bg-destructive p-1 text-white hover:bg-destructive/90 transition-colors"
                    aria-label="Remove photo"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              );
            })}
            {uploadingPhotos.map((id) => (
              <div key={id} className="relative aspect-square w-20 rounded-lg overflow-hidden bg-muted animate-pulse">
                <Loader2 className="size-6 mx-auto my-auto text-muted-foreground" />
              </div>
            ))}
            {photos.length + uploadingPhotos.length < 6 && (
              <label
                className="relative aspect-square w-20 rounded-lg border-2 border-dashed border-border bg-muted/50 flex items-center justify-center cursor-pointer hover:bg-accent transition-colors group"
              >
                <Upload className="size-5 text-muted-foreground group-hover:text-primary" />
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleFileChange}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
              </label>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {photos.length + uploadingPhotos.length}/6 photos • JPEG, PNG, WebP • Max 5MB each
          </p>
        </div>

        <CardFooter className="flex flex-col-reverse gap-2 border-t border-border/50 pt-5 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => (onCancel ? onCancel() : router.back())}
            disabled={isSubmitting}
            className="min-h-10 w-full px-6 sm:w-auto"
          >
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting} className="min-h-10 w-full px-6 sm:w-auto">            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving…
              </>
            ) : (
              isEditing ? "Save Changes" : "Create Listing"
            )}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
