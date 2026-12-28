# What Calendly and TidyCal both offer that CalBuz still lacks

Reviewed 13 December 2026 against public product documentation and the CalBuz release with Free calendar sync, weekly bookings and Team rotation. Competitor plans change. The order below reflects likely usefulness to appointment businesses. It is a product recommendation, without customer usage or search-volume data.

**Start with self-service rescheduling on Free.** A client should be able to move an appointment at 10 pm without waiting for a reply. Preserve their payment, remaining package sessions and confirmation history. Keep the original time reserved until the new time is secured.

| Priority | Capability | Calendly | TidyCal | What a CalBuz customer can do today |
| --- | --- | --- | --- | --- |
| 1 | Client rescheduling | [Change a time from the confirmation email](https://calendly.com/help/scheduling-faq) | [Move a booking from an email link](https://help.tidycal.com/article/1074-how-do-i-reschedule-a-booking) | Cancel, or ask the host for another time on WhatsApp if the business has a number. No replacement slot picker. |
| 2 | Cancellation and rescheduling rules | [Add a cancellation policy on Standard or higher](https://calendly.com/pricing) | [Paid plans can restrict when clients can move or cancel](https://help.tidycal.com/article/739-faq) | Set booking notice. There is no separate policy window for changing an existing booking. Calendly describes displaying a policy, so enforcement may differ. |
| 3 | Meeting polls | [Free includes polls](https://calendly.com/pricing) | [Date polls on all plans](https://help.tidycal.com/article/1002-how-to-use-date-polls-in-tidycal) | Share open times, group classes or one-time links. Several invitees cannot vote before one time is chosen. |
| 4 | Automatic Microsoft Teams links | [Teams video conferencing](https://calendly.com/pricing) | [Automatic meeting links on paid tiers](https://tidycal.com/pricing) | Sync Outlook availability and events. CalBuz generates video links for Google Meet and Zoom only. |
| 5 | Collective scheduling | [Standard and above](https://calendly.com/pricing) | [Agency Lifetime and Pro](https://help.tidycal.com/article/739-faq) | Rotate a booking to one available host or put multiple clients in a class. A two-host consultation needs a common slot and simultaneous reservations for both hosts. |
| 6 | Custom email reminders | [Personalized reminders and follow-ups](https://calendly.com/help/automations-notifications) | [Paid plans can change reminder timing and copy](https://tidycal.com/pricing) | Send a standard email reminder within 24 hours of the visit. The editable message templates are for WhatsApp. |
| 7 | Redirect after booking | [Custom confirmation pages and redirects](https://calendly.com/pricing) | [Confirmation redirect on paid plans](https://tidycal.com/pricing) | Show the CalBuz confirmation and management page. Hosts cannot send bookers to a chosen onboarding page automatically. |
| 8 | Host Google Analytics conversion tracking | [Google Analytics and Meta Pixel](https://calendly.com/pricing) | [Google Analytics and Tag Manager](https://tidycal.com/pricing) | See booking reports in CalBuz on Pro and Team. Hosts cannot attach their own GA4 property to measure visits and conversions. This is separate from SEO for calbuz.com. |
| 9 | SMS reminders | [Automated text reminders](https://calendly.com/help/automations-notifications) | [US and Canada on Agency Lifetime and Pro](https://tidycal.com/pricing) | Use email, manual WhatsApp links or credit-based WhatsApp reminders. There is no SMS channel. |
| 10 | Native Zapier integration | [Zapier on paid plans](https://calendly.com/pricing) | [Connect with Zapier](https://help.tidycal.com/article/739-faq) | Connect a Catch Hook or read the bookings API on Pro. There is no CalBuz app in Zapier with named triggers and actions. |
| 11 | AI scheduling assistance | [Callie coordinates over email](https://calendly.com/pricing) | [AI booking assistant](https://tidycal.com/pricing) | Share a booking link manually. The two assistants serve different workflows, so validate customer demand before investing. |

## Status on 15 December 2026

Since the review above, CalBuz has shipped rows 1 to 8: client rescheduling, cancellation and change policies, meeting polls, Teams links, collective scheduling, custom email reminders, redirects after booking and Google Analytics. Row 10 is partly covered: Zapier, Make, n8n Cloud and Pipedream webhooks plus the bookings API work, but there is no native Zapier app. Row 11 is partly covered by connecting Claude or ChatGPT under Automations. Row 9, SMS, is skipped for now because it needs paid sender registration.

Further work on Calendly's own feature and integration lists:

| Capability | CalBuz now | Plan |
| --- | --- | --- |
| Meta Pixel | `Schedule` and `Lead` events on booking pages, without personal data | Pro |
| Routing forms | Questions first, then a service, a teammate (Team), a website or a message. Responses are listed | Pro |
| Booking page templates | Classic free; Minimal, Bold, Soft, Editorial and Midnight on Pro; Studio with a team section on Team. Colour, font, corners, layout and cover options | Pro, Team |
| Event type in Bookings | Each booking shows its service; filter and CSV export by event type | All |
| Slack, Microsoft Teams and Google Chat | New, moved and cancelled bookings posted to a channel by incoming webhook | Pro |
| HubSpot | Contact upserted and a meeting created, then updated on reschedule or cancel, using a private app token | Pro |
| Mailchimp | Clients added to an audience, tagged by service | Pro |

Not built, by choice: Salesforce (paid API editions), browser extensions (store fees), Gmail workflows (paid Google verification), a mobile app, and partner-only apps such as Yelp and Podium. A meeting notetaker would need paid transcription.

## Status on 28 December 2026

Added after comparing CalBuz with the standout features that AppSumo lists for similar tools:

| Capability | CalBuz now | Plan |
| --- | --- | --- |
| White label | Pages, link previews, client emails and calendar files without CalBuz branding, and an own booking domain ([docs](workspace-tools.md)) | Pro; own sending address on Team |
| Phone app | Installs on iPhone, iPad and Android from the browser, with booking notifications ([docs](phone-app.md)) | All |
| Booking questions | Nine kinds of answers, up to 10 questions per service | All |
| AI | An assistant on the booking page and drafts for service texts, hidden until `ANTHROPIC_API_KEY` is set ([docs](ai.md)) | Pro |
| Classes with a connected calendar | One calendar event and one video meeting per class, and seats stay open after the first booking ([docs](integrations.md)) | All; Zoom on Pro |

The first review lists AI as row 11, and the section above says that a mobile app isn't built. Both are covered now. Still open: SMS (row 9), a CalBuz app in Zapier (row 10), and the phone app in the App Store and Google Play, which needs developer accounts at Apple and Google.

### What AppSumo lists that CalBuz still lacks

Read on 28 December 2026. AppSumo's [scheduling page](https://appsumo.com/operations/calendar-scheduling/scheduling-bookings/) shows three standout features per tool and holds more in its data: 8 for [TidyCal](https://appsumo.com/products/tidycal/), 22 for [Trafft](https://appsumo.com/products/trafft/) and 8 for [KiwiLaunch](https://appsumo.com/products/kiwilaunch/). CalBuz has the rest of them. The order is a suggestion, by how many bookings each might bring in, without usage data behind it.

| | Missing | Listed by | What a CalBuz customer can do today |
| --- | --- | --- | --- |
| 1 | Waiting list | Trafft | Clients only see times that are open |
| 2 | Booking pages in other languages | TidyCal (30+), Trafft | The pages are in English; WhatsApp messages come in six languages |
| 3 | Extras to add to a service | Trafft | Offer different lengths and packages |
| 4 | Ratings and reviews | Trafft | Nothing |
| 5 | Copy a colleague on booking emails | [TidyCal](https://help.tidycal.com/article/935-how-to-add-cc-email-addresses-to-booking-notifications) | Only the owner gets them; clients can add guests to their own |
| 6 | Gift cards | Trafft | One discount code per service |
| 7 | Rooms and equipment that can't be booked twice | Trafft | Free times are worked out per staff member, not per room |
| 8 | Invoices with tax | Trafft | Record payments, without an invoice |
| 9 | Commission per staff member | Trafft | Staff reports without commission |

Online card payments are on all three lists. Stripe and PayPal are built but shown as "coming soon" until CalBuz's own accounts there are connected ([docs](payments.md)). An owner can write reminders and follow-ups, but not the text of the confirmation email.

## Suggested rollout

1. **Free** — allow a client to change a single visit from their private link. Recheck availability when they submit, update calendar invitations, cancel stale reminders and confirm the new time to both parties. Measure completed changes and failed attempts. Add polls next, with votes in each participant’s time zone.
2. **Pro** — add configurable cutoffs, automated Teams links and editable reminder schedules. For marketing, start with a verified thank-you URL and consent-aware GA4 events. Never send names, phone numbers, notes, meeting URLs or private booking tokens to tracking services.
3. **Team** — reserve all required hosts together. Pilot with a consultation requiring two specialists and handle an unavailable host without double-booking.
4. **Validate demand** — test SMS by country, native Zapier actions and an assistant with a small set of customers before taking on vendor costs.

## Where to compete today

CalBuz Free supports unlimited service types, one connected calendar, group bookings and automatic Meet links with Google Calendar. Calendly Free lists one event type. TidyCal Free already includes unlimited types plus paid bookings, recurring visits, coupons and packages. Its automatic video links require a paid plan. Keep the comparison specific. Show a solo consultant offering several appointment lengths, and a five-person practice mixing online appointments with walk-ins. CalBuz Pro is $8 per month and Team is $16 per month for up to five staff.

Sources for plan comparisons are [Calendly pricing](https://calendly.com/pricing), [TidyCal pricing](https://tidycal.com/pricing) and [TidyCal FAQ](https://help.tidycal.com/article/739-faq). The CalBuz checks include the public booking and management pages, availability engine, calendar adapters, email and WhatsApp workers, and owner analytics and automation settings.
