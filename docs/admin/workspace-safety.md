# Workspace safety

## Review an alert

Go to **Admin → Activity → Security**. Each match records the account, area, reason and outcome. The audit event and alert exclude the submitted text and external links. A match can be legitimate. Review the account before suspending it.

CalBuz emails the platform owners listed in `ADMIN_EMAILS` via `SMTP_URL`. Repeated matches for the same account, reason and outcome share one alert per 15 minutes of inactivity. A missing mail configuration or failed send creates a security event.

New signups and public profile changes are checked for brand impersonation, document prompts, verification requests and invoice wording. A suspicious signup name triggers review. Matching workspace names and booking addresses are blocked. Some service and description matches only trigger review because classes and professional services can mention branded tools.

## Suspend or restore

Under **Admin → Customers**, open the workspace and choose **Suspend workspace**. Only platform owners can do this. Check the slug, enter an internal reason and confirm. The action records a support note and security event. Send any customer notice separately from the platform account.

Suspension revokes the owner's sessions and blocks owner sign-in, public booking links and workspace messages. It ends an active trial. Paid subscriptions and existing bookings stay in place. A message already accepted by a delivery provider cannot be recalled.

After review, choose **Restore workspace** in the same place. Restoration requires a new sign-in. It does not restart the trial or requeue skipped messages.

## Guest invitations

A workspace must be at least 24 hours old and have a confirmed online appointment whose end time has passed. No-shows and manually entered bookings do not count. The booking form, submission handler and email sender check eligibility. Individual bookings can continue. Blocked guest addresses are neither stored nor queued.

## Local verification

Use a local PostgreSQL database with migrations applied. Run the app locally with `ADMIN_EMAILS=demo@calbuz.com` and a local SMTP test server. Set `BASE_URL` and `DATABASE_URL` for the local instance and run `node scripts/e2e-workspace-safety.cjs`. For guest booking checks, start the app without SMTP and set `SERVER_LOG` to its output file before running `node scripts/e2e-booking-upgrades.cjs`.
