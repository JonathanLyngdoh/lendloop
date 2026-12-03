import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";
import { ClerkSetupNotice } from "@/components/setup-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { isClerkConfigured } from "@/lib/env";

export const metadata = { title: "Sign up" };

export default function SignUpPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-12">
      {isClerkConfigured() ? (
        <Suspense fallback={<Skeleton className="h-96 w-full max-w-md rounded-xl" />}>
          <SignUp
            routing="path"
            path="/sign-up"
            signInUrl="/sign-in"
            fallbackRedirectUrl="/dashboard"
            signInFallbackRedirectUrl="/dashboard"
          />
        </Suspense>
      ) : (
        <ClerkSetupNotice />
      )}
    </main>
  );
}
