import type { Metadata } from "next";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Start free" };

export default function SignupPage() {
  return (
    <>
      <h1 className="mb-1 text-2xl font-extrabold">Start free</h1>
      <p className="mb-6 text-muted">Your booking page is ready in under 5 minutes.</p>
      <SignupForm />
    </>
  );
}
