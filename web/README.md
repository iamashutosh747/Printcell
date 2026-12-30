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

## Before moving CSRC and Tasks

Their database rules expect each person's separate CSRC and Tasks account, not the portal login.
This app signs in as the portal login, so those rules need to change before their data moves here.

## Deploying a preview

Add a new Vercel project with Root Directory `web`. Leave the existing three projects as they are.
