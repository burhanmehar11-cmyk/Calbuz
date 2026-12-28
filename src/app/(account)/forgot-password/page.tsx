import type { Metadata } from "next";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: { absolute: "Forgot password · CalBuz" }, robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-center text-2xl font-bold tracking-[-0.03em]">Forgot your password?</h1>
      <ForgotForm />
    </>
  );
}
