/** Length of the free Pro trial every new workspace gets. */
export const TRIAL_DAYS = 30;

// Only a trial CTA or an explicitly labelled sign-in form requests a trial.
// A GET to the destination itself never starts one.
export const TRIAL_NEXT = "/app/settings/billing?trial=pro";
export const trialAuthPath = (page: "login" | "signup") => `/${page}?next=${encodeURIComponent(TRIAL_NEXT)}`;
