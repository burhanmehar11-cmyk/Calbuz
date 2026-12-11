import { Suspense } from "react";
import { GoogleLink, GoogleLinkView } from "./google-link";
import { OAuthError } from "./oauth-error";

/** "Continue with Google" and the "or" divider. Hidden until Google keys are set. */
export function GoogleSignIn() {
  if (!process.env.GOOGLE_CLIENT_ID?.trim() || !process.env.GOOGLE_CLIENT_SECRET?.trim()) return null;
  return (
    <>
      <Suspense fallback={null}>
        <OAuthError />
      </Suspense>
      <Suspense fallback={<GoogleLinkView href="/api/auth/google/start" />}>
        <GoogleLink />
      </Suspense>
      <div className="my-6 flex items-center gap-3 text-sm text-muted" role="separator">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}
