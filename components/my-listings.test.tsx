import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MyListings } from "@/components/my-listings";

// Mock convex/react hooks so the component renders in isolation.
vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(() => vi.fn()),
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ refresh: vi.fn() })),
}));

vi.mock("next/image", () => {
  // eslint-disable-next-line react/display-name
  const Image = React.forwardRef<
    HTMLImageElement,
    React.ComponentProps<"img"> & { src: string; alt?: string }
  >((props, ref) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} {...props} alt={props.alt ?? ""} />
  ));
  return { default: Image };
});

vi.mock("@clerk/nextjs", () => ({
  useAuth: vi.fn(() => ({ getToken: vi.fn(async () => null) })),
}));

const { useQuery, useMutation } = vi.mocked(
  (await import("convex/react")) as unknown as {
    useQuery: ReturnType<typeof vi.fn>;
    useMutation: ReturnType<typeof vi.fn>;
  },
);

describe("MyListings Create Listing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Empty state: no existing listings.
    useQuery.mockReturnValue([]);
    useMutation.mockReturnValue(vi.fn());
  });

  afterEach(() => {
    cleanup();
  });

  it("opens the listing form when clicking Create Listing in the empty state", () => {
    render(<MyListings />);

    // Initially no create form is present.
    expect(screen.queryByText("Create New Listing")).not.toBeInTheDocument();

    // The top-right "Create Listing" button (exact text match),
    // filtered out from any inside the empty-state card.
    const createButton = screen
      .getAllByRole("button", { name: /^Create Listing$/ })
      .filter((b) => b.closest('[data-slot="card"]') === null)[0];
    fireEvent.click(createButton);

    // The create listing form modal should open.
    expect(screen.getByText("Create New Listing")).toBeInTheDocument();
    expect(screen.getByText("Tool Name *")).toBeInTheDocument();
    expect(screen.getByText("Category *")).toBeInTheDocument();
    expect(screen.getByText("Visibility *")).toBeInTheDocument();
  });

  it("opens the listing form when clicking 'Create Your First Listing' card button", () => {
    render(<MyListings />);

    const cardBtn = Array.from(
      document.querySelectorAll("button"),
    ).find((b) => b.textContent?.includes("Create Your First Listing"));
    if (!cardBtn) throw new Error("Card button not found");
    fireEvent.click(cardBtn);

    expect(screen.getByText("Create New Listing")).toBeInTheDocument();
  });

  it("closes the form when clicking the close button", () => {
    render(<MyListings />);

    const createButton = screen
      .getAllByRole("button", { name: /^Create Listing$/ })
      .filter((b) => b.closest('[data-slot="card"]') === null)[0];
    fireEvent.click(createButton);
    expect(screen.getByText("Create New Listing")).toBeInTheDocument();

    const closeBtn = screen.getByRole("button", { name: "Close" });
    fireEvent.click(closeBtn);

    expect(screen.queryByText("Create New Listing")).not.toBeInTheDocument();
  });
});
