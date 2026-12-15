import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { TrialBanner } from "../trial-banner";
import { GoogleSignIn } from "../google-button";
import { SignupForm } from "./signup-form";
import { SignedInRedirect } from "../signed-in-redirect";

export const metadata = pageMetadata("/signup", "Create a free account", "Set up your free CalBuz booking page, add services and start accepting appointments online.");

export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <>
      <Suspense fallback={null}>
        <SignedInRedirect searchParams={props.searchParams} />
      </Suspense>
      <h1 className="text-center text-2xl font-bold tracking-[-0.03em]">Create an account</h1>
      <p className="mb-6 mt-1 text-center text-muted">Your booking page is ready in under 5 minutes.</p>
      <Suspense><TrialBanner page="signup" /></Suspense>
      <GoogleSignIn />
      <Suspense><SignupForm /></Suspense>
    </>
  );
}
