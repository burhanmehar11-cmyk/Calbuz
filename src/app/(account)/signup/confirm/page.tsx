import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { currentSignup } from "@/server/account-access";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = { title: { absolute: "Check your email · CalBuz" }, robots: { index: false } };

async function Confirm() {
  const signup = await currentSignup();
  if (!signup) redirect("/signup");
  return <ConfirmForm email={signup.email} />;
}

export default function ConfirmPage() {
  return (
    <>
      <h1 className="text-center text-2xl font-bold tracking-[-0.03em]">Check your email</h1>
      <Suspense fallback={<div className="h-80" />}>
        <Confirm />
      </Suspense>
    </>
  );
}
