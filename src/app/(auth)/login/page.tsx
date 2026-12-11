import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="mb-1 text-2xl font-extrabold">Welcome back</h1>
      <p className="mb-6 text-muted">Log in to see today&rsquo;s bookings.</p>
      <LoginForm />
    </>
  );
}
