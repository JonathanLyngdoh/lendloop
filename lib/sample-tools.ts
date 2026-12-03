import type { ToolCondition } from "@/lib/tool-types";

/**
 * Realistic SAMPLE tool listings for the public landing page.
 *
 * These are NOT real backend data. They exist so the landing page is
 * attractive before any Convex deployment is connected. Once Convex is
 * configured, the dashboard renders real data from `api.tools.listPublic`.
 * Every surface that uses this data is clearly labeled "Sample".
 */
export interface SampleTool {
  id: string;
  name: string;
  description: string;
  category: string;
  condition: ToolCondition;
  ownerName: string;
  locationLabel: string;
  dailyRateCents?: number;
  image: string;
}

export const SAMPLE_TOOLS: SampleTool[] = [
  {
    id: "sample-cordless-drill",
    name: "Cordless drill & bit set",
    description:
      "18V brushless drill with 30-bit magnetic set. Great for hanging shelves or assembling flat-pack furniture.",
    category: "Power tools",
    condition: "like_new",
    ownerName: "Maya R.",
    locationLabel: "Maplewood",
    dailyRateCents: 500,
    image: "/samples/cordless-drill.svg",
  },
  {
    id: "sample-pressure-washer",
    name: "Electric pressure washer",
    description:
      "1600 PSI electric pressure washer with garden hose adapter. Perfect for cleaning a patio or driveway.",
    category: "Outdoor",
    condition: "good",
    ownerName: "Diego T.",
    locationLabel: "Riverside",
    dailyRateCents: 800,
    image: "/samples/pressure-washer.svg",
  },
  {
    id: "sample-ladder",
    name: "Fiberglass step ladder",
    description:
      "6-ft fiberglass step ladder, 225 lb capacity. Slip-resistant steps, folded storage in a shed.",
    category: "Home repair",
    condition: "good",
    ownerName: "Priya N.",
    locationLabel: "Oak Park",
    image: "/samples/ladder.svg",
  },
  {
    id: "sample-lawn-mower",
    name: "Push lawn mower",
    description:
      "21-inch rear-bag push mower, starts reliably. Includes spare blade. Come and pick it up.",
    category: "Outdoor",
    condition: "fair",
    ownerName: "Sam K.",
    locationLabel: "Cedar Heights",
    image: "/samples/lawn-mower.svg",
  },
  {
    id: "sample-tile-saw",
    name: "Wet tile saw",
    description:
      "10-inch diamond wet tile saw on rolling stand. Includes rip fence and a diamond blade.",
    category: "Power tools",
    condition: "good",
    ownerName: "Ana L.",
    locationLabel: "West End",
    dailyRateCents: 1200,
    image: "/samples/tile-saw.svg",
  },
  {
    id: "sample-kayak",
    name: "Two-person kayak",
    description:
      "Recreational sit-on-top kayak with paddles and dry bags. Paddle the lake on a weekend.",
    category: "Outdoor",
    condition: "like_new",
    ownerName: "Jordan P.",
    locationLabel: "Lakeshore",
    dailyRateCents: 2000,
    image: "/samples/kayak.svg",
  },
];
