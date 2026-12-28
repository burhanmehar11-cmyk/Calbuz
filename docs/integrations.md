# Calendar and video integrations

Owners connect these in **Integrations** (`/app/integrations`):

| Integration | What it does |
| --- | --- |
| Google Calendar | Busy times block online booking slots. Each confirmed booking, or class, becomes an event. Google Meet services that have no fixed link get a Meet link on the event, and that link goes to the client. |
| Outlook Calendar (Outlook.com and Microsoft 365) | Busy times block online booking slots. Each confirmed booking, or class, becomes an event. |
| Zoom | A Zoom meeting is created for each booking, or class, of a service whose location is **Zoom**. The join link goes in the confirmation email, the calendar invite, the client's booking page and the owner's booking details. |

When a booking is cancelled, CalBuz deletes its calendar events and its Zoom meeting.

The people in a **class** (same group service, time and staff member) share one event per calendar and one meeting. So do the people booked from a meeting poll. The first booking makes them, and the next ones join: the event's title says how many are booked ("Yoga (3 booked)") and its text lists them. The title names nobody, because people in a Teams or Meet call may see it. When someone cancels or moves, the event is updated; the last one out removes it and the meeting. The text of an event with a Teams meeting is never changed: Outlook keeps the meeting in it, so that event only links to CalBuz for the list.

Each calendar connection can belong to the **whole business** or to **one team member**. A business-wide calendar blocks every slot. A team member's calendar blocks only that person's slots and gets only their bookings. A connection has two switches: "Busy times block booking slots" and "Add confirmed bookings to this calendar".

Desk and phone bookings ignore calendar busy times on purpose: the desk can always override.

## How it behaves

- **Busy times** leave out the events CalBuz added, because those bookings count already. Without that a class would close after its first booking, and a business-wide calendar would block everyone whenever one person is booked. They are read when the booking page asks for slots. Results are cached for one minute per calendar. If a calendar can't be read, bookings stay open and the error shows on its connection.
- **Events and meetings** are created right after a booking is confirmed (online, approved, walk-in or phone), before the confirmation email is sent, so the email carries the meeting link. Whatever fails is retried by the reminders job (`/api/cron/reminders`, which already runs every 10–15 minutes). Nothing is created twice.
- **Tokens** are sealed with AES-256-GCM using `INTEGRATIONS_KEY` before they are stored. Tokens are refreshed automatically. If a provider revokes access, the connection shows **Reconnect**.
- Everything is logged in the activity log under `integration.*`: connected, disconnected, booking synced, event failed, meeting failed, broken.

## Server settings

Set these where CalBuz is hosted (Vercel → Project → Settings → Environment Variables), then redeploy.

```bash
# Required for every integration: seals the stored tokens.
# Generate once and keep it: changing it disconnects every account.
INTEGRATIONS_KEY=            # openssl rand -base64 32

# Google Calendar: the same OAuth client as "Continue with Google"
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Outlook Calendar
MICROSOFT_CLIENT_ID=         # Application (client) ID
MICROSOFT_CLIENT_SECRET=     # the secret's Value (not its ID)

# Zoom
ZOOM_CLIENT_ID=
ZOOM_CLIENT_SECRET=
ZOOM_WEBHOOK_SECRET_TOKEN=   # Zoom app → Features → Access → Secret Token
```

`APP_URL` must be the public address, for example `https://calbuz.vercel.app`. Each redirect URI below is built from it. The **Connect** button for a provider stays hidden until that provider's settings are present. Its card says which variable is missing, and **Admin → Health** lists the providers that aren't set up.

## Google Calendar

1. Go to [Google Cloud Console](https://console.cloud.google.com/), choose the project that holds the sign-in OAuth client, then open **APIs & Services → Library** and enable the **Google Calendar API**.
2. Open **APIs & Services → OAuth consent screen** (**Google Auth Platform → Data access** in the new console). Add these scopes:
   - `.../auth/calendar.events`
   - `.../auth/calendar.readonly`
3. Open **Credentials**, then the existing **Web application** client. Under **Authorized redirect URIs**, add:
   `https://calbuz.vercel.app/api/integrations/google/callback`
4. Calendar scopes are "sensitive". Until Google verifies the app:
   - Only the **test users** you list on the consent screen can connect.
   - Their connection stops working after 7 days. CalBuz then shows **Reconnect**.

   Submit the app for verification (**Publish app**) before real customers connect.

## Outlook Calendar (Microsoft Entra ID)

1. Go to [Azure portal](https://portal.azure.com/) and open **Microsoft Entra ID → App registrations → New registration**.
   - Name: CalBuz.
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
   - Redirect URI: platform **Web**, value `https://calbuz.vercel.app/api/integrations/outlook/callback`.
2. On the app's **Overview**, copy the **Application (client) ID** into `MICROSOFT_CLIENT_ID`.
3. Open **Certificates & secrets → New client secret**. Copy the secret's **Value** into `MICROSOFT_CLIENT_SECRET`. Secrets expire (24 months at most), so set a reminder to replace it.
4. Open **API permissions → Add a permission → Microsoft Graph → Delegated** and add:
   - `Calendars.ReadWrite`
   - `User.Read`
   - `offline_access`
   - `openid`
   - `email`

   None of these needs admin consent for personal accounts. Some work or school tenants require their admin to approve the app.
5. Optional, and only with a domain of your own: under **Branding & properties**, set a publisher domain and add a Microsoft AI Cloud Partner Program (MPN) ID, so users don't see "unverified". Microsoft refuses `onmicrosoft.com` domains, and the domain must be DNS-verified in your directory, so `calbuz.vercel.app` can't be used. Without it, users see "unverified" on the consent screen but can still connect. Some organisations need their IT admin to approve the app once.

## Zoom

1. Go to the [Zoom App Marketplace](https://marketplace.zoom.us/) and open **Develop → Build App → General App**.
   - Management: **User-managed**.
   - Choose OAuth.
2. Under **Basic Information**, copy the **Client ID** and **Client Secret** into `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET`. Until the app is published, use the **Development** credentials: Zoom only activates the Production ones after Marketplace approval. Switch to Production once it's approved, and redeploy.
3. Set **OAuth Redirect URL** and add an **OAuth Allow List** entry (for Development, and later for Production), both to:
   `https://calbuz.vercel.app/api/integrations/zoom/callback`
4. Under **Scopes**, add:
   - `meeting:write:meeting` (create meetings)
   - `meeting:delete:meeting` (delete meetings on cancellation)
   - `user:read:user` (shows which account is connected)
5. Removal (deauthorization) endpoint, which Zoom requires for published apps:
   - In the Zoom app, open **Features → Access** and copy the **Secret Token** into `ZOOM_WEBHOOK_SECRET_TOKEN` in Vercel, then redeploy.
   - Open **Features → General Features → Event Subscriptions**, add a subscription, and set the endpoint URL to
     `https://www.calbuz.com/api/zoom/events` (your `APP_URL` + `/api/zoom/events`).
   - Add the event **App Deauthorized** (under "App"), click **Validate**, and save.
   - When someone removes CalBuz from their Zoom account, CalBuz deletes their Zoom connection and its tokens straight away. Bookings already made keep their meeting links.
6. Until the app is published on the Marketplace, only users in your own Zoom account can connect it. Submit it for review to let any business connect.

## Testing without real accounts

With `INTEGRATIONS_MOCK=1`, the providers are simulated. This is refused on Vercel production.

- Clicking **Connect** says yes at once.
- Busy times are read from `INTEGRATIONS_MOCK_FILE`, one JSON object per line:

  ```json
  {"type":"busy","provider":"google_calendar","start":"2026-12-14T10:00:00Z","end":"2026-12-14T12:00:00Z"}
  ```

- Every event and meeting that CalBuz creates or deletes is appended to the same file.

The end-to-end test uses this. Run each command in its own terminal, in this order:

```bash
npm run build
```

```bash
INTEGRATIONS_MOCK=1 INTEGRATIONS_KEY=$(openssl rand -base64 32) INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl npm start > /tmp/server.log 2>&1
```

```bash
INTEGRATIONS_MOCK_FILE=/tmp/integrations.jsonl SERVER_LOG=/tmp/server.log BASE_URL=http://localhost:3000 npm run test:e2e:integrations
```
