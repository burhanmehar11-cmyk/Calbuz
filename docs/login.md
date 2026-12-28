# Logging in

An account belongs to the person who can read mail at its address. `src/server/account-access.ts` holds the rules, `src/lib/login-rules.ts` the limits.

| Step | What happens |
| --- | --- |
| Sign up with a password | We email a 6-digit code. The account is made when the code is right, not before. |
| Forgot password, or Settings → Business → Change password | We email a link that works once, for an hour. A new password logs out every other device. |
| Continue with Google | Google has checked the address, so the account counts as confirmed. |

`users.email_confirmed_at` says when the address was proven. Accounts made with a password before this existed have none, and keep working.

## Continue with Google on an account nobody confirmed

Anyone could have typed the address at sign-up, so the password may be a stranger's. The first time Google proves the address, the password is removed, every other login ends and the owner gets an email saying why. They can set a new password from there. Once an address is confirmed, Google sign-ins change nothing.

## When mail doesn't work

- Sending the code fails: the account is made without one, unconfirmed. Losing the sign-up would be worse, and the Google rule still protects the owner of the address. The failure is in the activity log as "Sign-up code emailed failed".
- Mail is accepted but doesn't arrive: set `SIGNUP_CODES=off` and redeploy, and sign-up works without a code until it's fixed.
- Without `SMTP_URL` (on a developer's computer) there are no codes.

## Limits

- A code works for 30 minutes and 8 tries. One sign-up gets 5 codes, half a minute apart. One address gets 6 an hour.
- An account gets 4 password links an hour. The page says the same whether or not the address has an account.
- After 10 wrong passwords in a row within 15 minutes, the account waits. Google and "Forgot password?" still work.
- One network gets 30 codes and 20 password links an hour. We count by a hash of the network that changes every day, not the address.

Codes and links are stored only as hashes. The daily job deletes sign-ups and links older than 2 days.

`npm run test:e2e:login` covers all of this.
