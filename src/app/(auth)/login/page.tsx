import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { TrialBanner } from "../trial-banner";
import { GoogleSignIn } from "../google-button";
import { LoginForm } from "./login-form";
import { SignedInRedirect } from "../signed-in-redirect";

export const metadata = pageMetadata("/login", "Log in to your account", "Access your CalBuz calendar, manage appointments and update your booking page.");

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <Suspense fallback={null}>
        <SignedInRedirect searchParams={props.searchParams} />
      </Suspense>
      <h1 className="mb-6 text-center text-2xl font-bold tracking-[-0.03em]">Log in to CalBuz</h1>
      <Suspense><TrialBanner page="login" /></Suspense>
      <GoogleSignIn />
      <Suspense fallback={<div className="h-64" />}>
        <LoginForm />
      </Suspense>
    </>
  );
}
