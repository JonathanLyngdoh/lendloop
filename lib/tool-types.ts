export type ToolCondition = "new" | "like_new" | "good" | "fair" | "worn";

/** Normalized shape rendered by `ToolCard`, fed by samples or Convex docs. */
export interface ToolCardData {
  id: string;
  name: string;
  description: string;
  category: string;
  condition: ToolCondition;
  ownerName?: string;
  locationLabel?: string;
  dailyRateCents?: number;
  image?: string;
  /** True when rendering clearly-labeled sample data, not real backend data. */
  sample?: boolean;
}

export function formatRate(cents?: number): string {
  if (cents === undefined) return "Free to borrow";
  return `$${(cents / 100).toFixed(2)} / day`;
}

export function conditionLabel(condition: ToolCondition): string {
  switch (condition) {
    case "new":
      return "New";
    case "like_new":
      return "Like new";
    case "good":
      return "Good";
    case "fair":
      return "Fair";
    case "worn":
      return "Worn";
  }
}
