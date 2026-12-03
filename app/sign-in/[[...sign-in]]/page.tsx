import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import { ClerkSetupNotice } from "@/components/setup-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { isClerkConfigured } from "@/lib/env";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-12">
      {isClerkConfigured() ? (
        <Suspense fallback={<Skeleton className="h-96 w-full max-w-md rounded-xl" />}>
          <SignIn
            routing="path"
            path="/sign-in"
            signUpUrl="/sign-up"
            fallbackRedirectUrl="/dashboard"
            signUpFallbackRedirectUrl="/dashboard"
          />
        </Suspense>
      ) : (
        <ClerkSetupNotice />
      )}
    </main>
  );
}
