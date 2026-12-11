import { Logo } from "@/components/logo";

/** Minimal frame for the sign-in steps before the console opens. */
export function GateShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-canvas px-4 py-12">
      <Logo size={32} />
      <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Platform admin</p>
      <div className="card mt-8 w-full max-w-md p-6 sm:p-8">
        <h1 className="mb-4 text-xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
