import { AuthShell } from "@/components/auth-shell";

/** Steps that show the person's own address: a sign-up code, or a new password. */
export default function AccountLayout({ children }: LayoutProps<"/">) {
  return <AuthShell details>{children}</AuthShell>;
}
