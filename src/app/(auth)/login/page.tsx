import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleSignIn } from "../google-button";
import { LoginForm } from "./login-form";
import { SignedInRedirect } from "../signed-in-redirect";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <Suspense fallback={null}>
        <SignedInRedirect searchParams={props.searchParams} />
      </Suspense>
      <h1 className="mb-6 text-center text-2xl font-bold tracking-[-0.03em]">Log in to CalBuz</h1>
      <GoogleSignIn />
      <Suspense fallback={<div className="h-64" />}>
        <LoginForm />
      </Suspense>
    </>
  );
}
