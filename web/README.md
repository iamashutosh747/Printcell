# Print Cell: unified app

One Next.js (React, TypeScript) app that will replace the separate Print Cell sites. Not live yet.

## Run

    npm install
    npm run dev        # http://localhost:3000
    npm test           # access rules
    npm run typecheck

It uses the live Supabase project, so signing in here reads live data and is logged in Activity.

## Where things are

- `lib/apps.ts`: the list of apps.
- `lib/access.ts`: who may open what, from the `portal_me()` database function.
- `lib/session.ts`: `requireApp()`. Call it in every app page and server action.
- `proxy.ts`: keeps the session fresh, sends signed-out visitors to `/login`.
- `app/(portal)/<app>/`: one page per app.

The page check only hides pages. Data stays protected by row-level security and database functions.

## Portal pages

Today (`/`), Settings, People and Activity (`components/portal`, `lib/portal`). Today reads `portal_home()` and
`/stock/api/home`; the side panels and search use `portal_dpr_customers()` and `portal_dpr_cheques()`, and ticking a
task uses `portal_task_submit()`. People saves through the `portal-admin` function. People and Activity are for
portal admins only.

Activity records sign-ins, and an app being opened only when it fetches a session of its own (CSRC and Tasks, the
first time), so it lists fewer openings than the old portal did.

## CSRC

Moved to `/csrc` (`components/csrc`, `lib/csrc`). Its database rules know people by their CSRC account,
not the portal login, so the page holds a second session for that account, obtained through `portal-launch`
(see `lib/csrc/session.ts`). Offline: `public/csrc-sw.js` and an IndexedDB outbox.

Before switching people over: everyone sends any offline reports from the old CSRC site first. Reports
waiting on a phone belong to the old address and do not carry over.

## DPR

Moved to `/dpr` (`components/dpr`, `lib/dpr`). Portal logins only: its database functions read the DPR role
from the person's portal account. Access codes still work on the old DPR site and nowhere here, so give code
users a portal login with a DPR role before retiring it. The new screen is light only.

## Coverage

Moved to `/coverage` (`components/coverage`, `lib/coverage`). Portal logins only. The database functions still
take the dashboard's shared token, so add `DASH_TOKEN` to `web/.env.local` (and to the Vercel project when
deploying), with the same value the old site uses. The token stays on the server. The Python importer stays in
the `toner-pilferage` repository.

## Stock

Moved to `/stock` (`app/(portal)/stock`, `components/stock`, `lib/stock`). Portal sign-in and the person's Stock
level from `portal_me()` replace the old `/sso` cookie. It reads the `stock_` tables directly, so add
`DATABASE_URL` (Supabase transaction pooler) to `web/.env.local` and the Vercel project, and `GEMINI_API_KEY`
if PDF invoices should be read with Gemini. Both stay on the server.

Not carried over: the `SYNC_TOKEN` import push (no job uses it yet). The table definitions
and the command-line CSV import stay in the `stock-reorder` repository.

## Digital TBO

Moved to `/tbo` (`app/(portal)/tbo`, `components/tbo`, `lib/tbo`). It reads and writes the `digital_tbo_` tables
as the signed-in person, so row level security applies and no extra settings are needed. "Ask" still calls the
`digital-tbo-chat` Supabase function. The overview is at `/tbo`. Light theme only.

The office server sync, the Supabase functions and the migrations stay in the `digital-tbo` repository.

## Tasks

Moved to `/tasks` (`components/tasks`, `lib/tasks`). Like CSRC it holds a second session, for the person's
Tasks account, obtained through `portal-launch` (`lib/tasks/session.ts`). The BS calendar and schedule rules
are in `lib/tasks/rules.ts`; `portal/schedule.js` has the same rules, so change them together.

The old sign-in page is gone: everyone comes in through the portal. A Tasks account that is not linked to a
portal login cannot be used here, and a new person added under People needs a portal login linked to it.

## Deploying a preview

Add a new Vercel project with Root Directory `web`. Leave the existing three projects as they are.
