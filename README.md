# Haikyuu Admin

A standalone control panel for the Haikyuu volleyball app. It is its own Next.js project (Next 15, Tailwind 4, shadcn-style components, RTK Query) and its own deployment. It does **not** need the player app to be running: it talks straight to the same Supabase project with the service role key, behind one fixed admin login. Mobile-first, installable as a PWA.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in (see the table below).
3. Database: if the player app is already set up, the tables exist and you can skip this. Otherwise run the files in `supabase/` in the Supabase SQL Editor in order: `schema.sql`, `schema_v2.sql`, `schema_v3.sql`, `schema_v4_security.sql`, `schema_v5_games.sql`.
4. Storage (for spot photos): Supabase > Storage > New bucket, turn ON "Public bucket", put the name in `STORAGE_BUCKET`.
5. `npm run dev` and open http://localhost:3000, or deploy to Vercel (import the project, add the same variables, deploy).

## Environment variables
| Variable | Meaning |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Same as the player app |
| `SUPABASE_SERVICE_ROLE_KEY` | Same as the player app. Server only |
| `NEXT_PUBLIC_AUTH_EMAIL_DOMAIN` | Same as the player app (default `players.Haikyuu.app`) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | The one admin login (password 8+ characters, make it long) |
| `SESSION_SECRET` | 32+ random characters (`openssl rand -hex 32`) |
| `SESSION_HOURS` | Login length (default 12) |
| `STORAGE_BUCKET` | Public Supabase Storage bucket for photos (or fill the optional `S3_*` variables) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Same push keys as the player app. Needed for the Notifications page |
| `NEXT_PUBLIC_TIMEZONE` | Time zone for dates typed in forms (default `Asia/Tehran`) |

## What you can manage
Create, edit and delete for everything:
- **Players:** create a player with a login, edit profile and stats, reset a password, disable or enable the login, give staff roles, delete the player together with their login.
- **Spots** (with photo upload), **Events** (rules, schedule, prizes, awards, sponsors), **Games** (create at a spot, edit, add or remove players, cancel, reset the score).
- **Registrations** and **Bookings**: add one yourself (cash or walk-in), edit status and payment, delete.
- **Payments:** confirm or reject payments players reported, mark cash payments, undo.
- **Teams** (roster and manager), **Team applications** (approve creates the team and manager), **Tournaments** and **Matches**.
- **Gallery** moderation, **Push messages** (send a push to everyone or one player), **Admins** (staff roles in the player app), **Audit log**, and a **Dashboard** with counts, income and recent activity.

## Notification bell
The bell in the header shows what happened in the app over the last 7 days, cleaned and grouped (`/api/data/notifications`): payments waiting, reported and confirmed payments, new registrations, bookings, team applications, teams, games, photos, sign-ups and sign-ins, staff role changes, deleted content, and admin sign-in security events (success, failed, locked). Actions you make in this panel are left out. The badge counts what is new since you last closed the list, it refreshes every 45 seconds, and each card opens the page that needs your attention.

## Security
- Every page and every `/api/data/*` call needs the signed admin cookie (httpOnly, SameSite=Strict), checked in `src/middleware.ts` and again inside each route. Writes also need the `x-requested-with` header.
- Five wrong logins lock an IP for 10 minutes (kept in server memory, so a brake rather than a guarantee on serverless).
- Only the tables listed in `src/lib/server/resources.ts` can be read or changed, and every value is validated on the server before it is written.
- Every change is written to the audit log with `by: admin-panel`.
- The service role key lives only on the server. Deploy this panel as its own project and do not share its URL.
