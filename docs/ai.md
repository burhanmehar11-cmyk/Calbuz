# AI features

Two features use a model from Anthropic, both on Pro and Team:

- **AI assistant** (Settings → AI assistant): answers questions on the public booking page and finds free times. Each time shown is a link to the normal booking form. It never books, changes or cancels anything.
- **Write with AI** (service editor): drafts a description and up to three booking questions. The owner picks what to use, then saves.

## Setup

1. In the [Claude Console](https://platform.claude.com), create an API key and set a monthly spend limit.
2. In Vercel → Project → Settings → Environment Variables, add `ANTHROPIC_API_KEY` for Production, then redeploy.
3. Open `/admin/health`: **AI features** should say Healthy. If requests fail, it shows the last error.

Until the key is set, both features and everything on the site that mentions them stay hidden.

| Variable | Default | Use |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | none | Turns the features on |
| `AI_MODEL` | newest Opus model the key can use | A model id from the Console. Smaller models cost much less per reply |
| `AI_DAILY_LIMIT` | 1000 | Requests a day for all of CalBuz together |
| `AI_MOCK` | off | `1` gives canned answers for tests. Refused on Vercel production |

The newest models can require 30-day data retention on the Anthropic organization. If a model refuses the request, CalBuz tries the next newest one.

## Limits

Set in `src/lib/ai-plan.ts`, per calendar month (UTC), shared by all brands of one account:

| | Free trial | Pro | Team |
| --- | --- | --- | --- |
| Assistant replies | 30 | 150 | 400 |
| Drafts | 10 | 40 | 100 |

One visitor can ask 15 questions an hour and 40 a day. When a workspace's replies run out, the assistant is hidden until the next month and the owner gets a notification. A request the model never answered doesn't count.

## What is sent, and what isn't

`src/server/ai/assistant.ts` sends the business's published details, the owner's notes and the chat. It never sends bookings, clients or free and busy times. Those can come from a connected Google Calendar, and our privacy policy and Google's rules say that such data must not reach an AI provider. The model only names the days to look at. CalBuz looks them up afterwards and shows the times, and later requests repeat the model's own words without the times. Keep it that way: `npm run test:e2e:ai` checks it.

`ai_usage` holds one row per request with its token counts, and never what was typed. The `visitor` column is a keyed hash that changes daily. The daily job clears it after two days.

## Tests

`npm run test:e2e:ai` runs against a server started with `AI_MOCK=1` and `INTEGRATIONS_MOCK_FILE`. The stand-in for the model is `src/server/ai/mock.ts`.
