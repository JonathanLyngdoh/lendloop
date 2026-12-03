import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { shadcn } from "@clerk/ui/themes";
import { ConvexClientProvider } from "@/components/convex-client-provider";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { isClerkConfigured, isConvexProviderEnabled } from "@/lib/env";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: {
    default: "LendLoop",
    template: "%s · LendLoop",
  },
  description:
    "Borrow what you need. Lend what you don't. A neighborhood tool-lending marketplace.",
  openGraph: {
    siteName: "LendLoop",
    title: "LendLoop — Borrow what you need. Lend what you don't.",
    description:
      "A neighborhood tool-lending marketplace. Share tools with neighbors, borrow what you need, and build community.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fbfaf8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const clerkEnabled = isClerkConfigured();
  const convexEnabled = isConvexProviderEnabled();

  const app = (
    <ConvexClientProvider enabled={convexEnabled}>
      <div className="flex min-h-full flex-1 flex-col">
        <SiteHeader clerkEnabled={clerkEnabled} />
        {children}
        <SiteFooter />
      </div>
    </ConvexClientProvider>
  );

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        {clerkEnabled ? (
          <ClerkProvider appearance={{ theme: shadcn }}>{app}</ClerkProvider>
        ) : (
          app
        )}
      </body>
    </html>
  );
}
