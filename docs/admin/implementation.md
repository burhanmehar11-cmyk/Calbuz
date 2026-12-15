# Platform admin: implementation record

## Current admin controls

- **Plans & access** lets platform owners filter workspaces and change Free, Pro and Team access. Saving ends any active trial and records a reason in support notes. Paddle manages linked subscriptions until cancellation. Manual changes have no billing effect.
- **Customers and Activity** show full account emails to owners and support. Signup source comes from the first valid campaign, referral tag or referring hostname observed before signup. Older records show Unknown.
- **Shared IPs** groups successful sign-ins by address for platform owners. A match alone does not establish abuse. The daily reminders job purges expired addresses. Production trusts the Vercel proxy header. CALBUZ_TEST_IP is for local tests only.
- **Reports** gives staff daily totals, signup sources, workspace creation and online booking counts. Each CSV export is recorded in staff audit.
- **Settings** lets owners manage non-owner staff roles on Google-linked accounts and set the shared IP threshold and retention period. Platform owners remain controlled through ADMIN_EMAILS.
- Run `npm run test:e2e:trial-admin` only with a disposable local seed and CALBUZ_TEST_IP=1 on the server. It changes test staff roles, network settings, trial access and logos.

## Original implementation history

Brief: `CalBuz-Admin-Claude.md` v1.0 (11 Dec 2026) and `CalBuz-Admin-Screens.pdf`.
This file records what exists, what is missing, the plan, the task checklist and test evidence.

## 1. What exists (inspected 11 Dec 2026)

| Area | Found | Files |
|---|---|---|
| Framework | Next.js 16.5 App Router, `cacheComponents` on, Tailwind v4 tokens, light/dark/system theme | `src/app/layout.tsx`, `src/app/globals.css`, `src/lib/theme.ts` |
| Database | Postgres through Drizzle; additive SQL migrations in `drizzle/`, applied by `scripts/migrate.ts` during `vercel-build` | `src/db/schema.ts`, `drizzle/*.sql` |
| Auth | Email + password (scrypt) and Google sign-in (OIDC, verified email). Session cookie `calbuz_session`; only sha256 of the token is stored | `src/server/auth.ts`, `src/server/google.ts` |
| Unit of billing | **The business (workspace).** `businesses.plan` is `free / starter / business`. One user owns a business; staff rows are bookable people **without sign-in** | `src/db/schema.ts` |
| Billing | **No payment provider, checkout, subscription, invoice or webhook code.** The pricing section on the home page is marketing only. Every workspace is on the `free` value unless changed in the database | `src/components/landing/pricing.tsx` |
| Booking engine | Pure slot engine + loader; online, walk-in and phone bookings; approvals; group seats; one-time links; client cancel/reschedule by manage token | `src/lib/availability.ts`, `src/server/availability.ts`, `src/server/bookings.ts` |
| Host payments | Recorded manually by the host (`payment_status`, `amount_paid_minor`), money goes to the host, not CalBuz | `src/app/app/actions.ts` (`recordPayment`) |
| Calendars | **No calendar sync.** Clients get an `.ics` file; "Google Meet" is a location label | `src/server/email.ts`, `src/lib/ics.ts` |
| Notifications | SMTP via nodemailer (`SMTP_URL`), confirmation + 24 h reminder; cron route retries. WhatsApp is click-to-send links only | `src/server/email.ts`, `src/app/api/cron/reminders/route.ts` |
| Monitoring | `/api/health` database check only. No event log, no audit log | `src/app/api/health/route.ts` |
| Routes | `/admin` is free (and already a reserved business slug) | `src/lib/slug.ts` |

## 2. What is missing for the brief

Staff identity and roles, MFA, an immutable activity/audit store, domain events from booking and email code,
every admin view, a plan catalog with versions and an entitlement resolver, any billing provider, calendar
integrations, alerts, reports and exports.

## 3. Decisions

- **Route:** `/admin` (not occupied). Customer team settings stay in `/app/settings/team`, scoped to the owner's own business.
- **Staff are explicit rows** in `platform_staff`, denied by default, checked on every request (no cached role), separate from business ownership.
- **Sign-in (changed 11 Dec 2026, at the owner's request):** no authenticator app. `/admin` opens only for a session
  that was **started with Google**; the session stores the method and the address Google verified
  (`sessions.auth_method`, `sessions.verified_email`, migration `0007`). A password session never opens the console,
  even for an admin address, because Google sign-in links to an existing account by email and that account's password
  keeps working (someone could register an admin's address with a password first).
- **Owners:** the `ADMIN_EMAILS` setting (exact addresses, comma separated). Not hardcoded; removing an address takes
  effect on the next request. Other roles: `platform_staff` rows via `npm run admin -- grant`, also Google-only.
  The earlier TOTP and token-claim pages were removed; their unused columns stay (the migration is additive).
- **Audit store:** `activity_events`, append-only (database triggers reject UPDATE, DELETE and TRUNCATE). Metadata is allowlisted; personal data keys are dropped. No foreign key to businesses, so history survives a deleted workspace.
- **Not connected, never faked:** MRR, subscriptions, invoices and calendar health show "Not connected" with the reason. Host payments are shown separately and labelled as money the host received.
- **Test/staff exclusion:** workspaces owned by active staff are excluded from overview counts by default (toggle to include).
- **Deployment:** this build is pushed to the feature branch only; merging to `main` (which deploys and runs migrations) is the owner's decision.

## 4. Staged plan and checklist

### Stage 1: access boundary, audit, first diagnostic slice
- [x] Migration `0006_platform_admin`: `platform_staff`, session MFA columns, `activity_events` + immutability triggers, `support_notes`
- [x] Role → permission matrix, server-side `requireStaff` for pages, actions and route handlers; denials logged as security events
- [x] Google-only staff sessions; owners from `ADMIN_EMAILS` (TOTP removed 11 Dec at the owner's request)
- [x] Staff grant/revoke/list CLI
- [x] Event writer with metadata allowlist; best-effort writer for customer flows
- [x] Overview (real counts, chart, attention queue, growth funnel, latest activity)
- [x] Workspace detail (six tabs), booking detail with history, filtered lists that keep their filters

### Stage 2: operations (in this build)
- [x] Customers (Workspaces and Users tabs), Bookings list and filters
- [x] Activity page (category views, filters, cursor pagination)
- [x] System health (database, email, reminder job, Google sign-in, admin addresses, billing and calendar "Not connected")
- [x] "Why is this slot unavailable?" read-only diagnostic on the real slot engine
- [x] Support notes; logged, reasoned reveal of an owner email
- [x] Domain events from signup, sign-in, workspace, service, booking, payment-record, email and cron code
- [ ] Support cases (owner, status, follow-up), session revoke, suspend/restore — next
- [ ] Live activity updates — next (page refresh today)

### Stage 3: plans & access (next)
- [ ] Plan, plan version, price, feature registry, overrides/grants tables; shared entitlement resolver; publish for new sales; simulator

### Stage 4: billing (blocked on a provider decision)
- [ ] Choose provider (Stripe, Paddle, Lemon Squeezy…); webhook receipts, reconciliation, mismatches queue, financial controls

### Stage 5: reports, alerts, exports, settings UI
- [ ] Reports with definitions, alert inbox and digest, CSV export, staff management UI, feature flags

## 5. Test evidence

Run on 11 Dec 2026 against a fresh local Postgres 16 with the demo seed, `next build` + `next start`.

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit` | pass |
| Lint | `npx eslint src scripts` | pass |
| Unit tests | `npm test` | 82/82 pass (roles, `ADMIN_EMAILS` parsing, masking, safe redirects, report ranges, slot explanations, metadata allowlist) |
| Build | `npm run build` | pass; 14 `/admin` routes |
| Customer e2e | `npm run test:e2e` | ALL GOOD (unchanged flows still work with event logging added) |
| Admin e2e | `npm run test:e2e:admin` | ALL GOOD, 30 checks (rerun after the sign-in change) |
| Append-only audit | `UPDATE`, `DELETE`, `TRUNCATE` on `activity_events` in psql | all rejected: "activity_events is append-only" |
| Layout | every console page at 390 px and 820 px | no sideways overflow, no page errors |

The admin e2e covers: visitors sent to Google sign-in; the old authenticator URL is a 404; a customer owner gets a 404
on `/admin` and `/admin/bookings`; **the admin address on a password login is sent to Google, not let in**; a Google
login for a non-admin address gets a 404; the admin address signed in with Google lands on Overview with no code;
MRR "Not connected"; alert → filtered list → booking history → workspace → back to the same filtered list; reveal needs
a reason and lands in the staff audit; an email search keeps the email out of the URL; health (admin access
configured), billing, host payments and slot check pages; unbuilt sections aren't links; a CLI-granted support member
on a password login is sent to Google, and with Google can open bookings but not billing; revoking takes effect on the
next request. Google itself can't run in the test container, so the test writes the same session row the Google
callback writes. Screenshots: Overview, booking and health in light and dark at 1440, 820 and 390 px.

## 6. Evidence log

- **Bug found by e2e, fixed (before MFA was removed):** after the MFA code was accepted, the redirect rendered `/admin` in the same request
  with the per-request staff context cached from before verification, and the router then landed on `/admin/mfa`.
  The context is now updated in place on success, and both MFA pages sent an already-verified session on to `/admin` (pages since removed).
- **Bug found by review, fixed:** correlated subqueries (growth funnel, workspace list counts, "no live service")
  referred to the outer `businesses`/`users` row through Drizzle columns, which print without a table name in select
  fields, so they bound to the inner table and counted 0. They now use explicitly qualified references
  (`OUTER_BUSINESS_ID` etc. in `src/server/admin/queries.ts`); the funnel matches SQL run by hand.
- **Fixed:** one denied visit wrote several `staff.access_denied` rows (layout and page both check); now one per request.
- **Fixed:** booking breadcrumb went to the unfiltered list; it now returns to the list the booking was opened from
  (`?back=`, validated to a bookings-list query string only).
- **Fixed:** activity tables widened the page on phones (absolutely positioned screen-reader text escaped the scroll
  container); table scroll wrappers are now `relative`.
- **Known limits:** the environment badge reads `VERCEL_ENV`, else `NODE_ENV`, so a local `next start` shows
  "production". Live updates are by refresh. Support cases, session revocation from the UI, suspend/restore,
  plans, billing reconciliation, reports and the settings UI are later stages (see section 4).

## 7. Setup

Environment variables (Vercel → Project → Settings → Environment Variables, Production):

- `ADMIN_EMAILS`: the Google addresses that are platform owners, comma separated. Required for anyone to use `/admin`.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: required, since admin sign-in is Google only.
- Existing: `DATABASE_URL` (must be connected), `SMTP_URL`, `CRON_SECRET`.

To get in: set `ADMIN_EMAILS`, redeploy, open `/admin`, choose the admin Google account. That's all.

More staff (they sign in with Google once first): `npm run admin -- grant --email <address> --role operations|support|finance|analyst|owner`;
`npm run admin -- revoke --email <address>`; `npm run admin -- list`. Every change is written to the audit log.

## 8. Rollback

The admin is additive. To shut the console off without a deploy, empty `ADMIN_EMAILS` (Vercel applies it on the next
deployment) and revoke granted staff with `npm run admin -- revoke`. To remove it, revert the commit; migration `0006` only adds tables, columns, a type, a
function and triggers, and can stay. To drop it as well:

```sql
DROP TRIGGER IF EXISTS activity_events_no_update_delete ON activity_events;
DROP TRIGGER IF EXISTS activity_events_no_truncate ON activity_events;
DROP FUNCTION IF EXISTS activity_events_append_only();
DROP TABLE support_notes, activity_events, platform_staff;
DROP TYPE staff_role;
ALTER TABLE sessions DROP COLUMN auth_method, DROP COLUMN verified_email, DROP COLUMN staff_verified_at, DROP COLUMN created_at;
-- then delete the last two rows (0006, 0007) from drizzle.__drizzle_migrations
```

No new dependencies.
