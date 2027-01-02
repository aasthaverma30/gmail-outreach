# Gmail Outreach

Personal-use cold email tool: connect your own Gmail account(s) via OAuth, import leads
(including straight from an Apollo export), build multi-step campaigns with A/B subject/body
variants, control your sending pace, track opens and clicks, and read/reply to replies in a
unified inbox. No DNS setup, no warmup network, no deliverability seed testing — just Gmail +
campaigns + inbox.

## Features

- **Gmail OAuth connection** — connect one or more Gmail accounts, no app passwords
- **Global Leads page** — every lead across every campaign in one place, deduplicated by
  email, tagged by which campaign("list") it belongs to
- **CSV / Apollo import** — paste CSV or upload a file; column headers from Apollo exports
  (`First Name`, `Person Linkedin Url`, etc.) are auto-mapped to the right fields, both from
  the Leads page and from inside a campaign
- **Multi-step sequences** — wait-days between steps, A/B subject/body variants per step
- **Sending-pace controls** — per-account daily caps and ramp-up so new Gmail accounts don't
  get flagged
- **Open/click tracking** — per-email tracking pixel + link rewriting
- **Unified inbox** — replies land in one place, threaded, with reply-from-inbox
- **Background worker** — all sending, tracking, and inbox polling runs as a separate
  process so the web app itself stays fast

## Architecture

Next.js 16 (App Router) web app + a separate sender process, sharing one Postgres
database (Prisma). Both processes need to be running — the
worker is what actually sends mail and polls inboxes; the web app alone will not send
anything.

## One-time setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL` — a Postgres connection string (e.g. a free [Neon](https://neon.tech) project)
   - `MASTER_ENCRYPTION_KEY` — generate with
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
   - `AUTH_SECRET` — any long random string
3. Create a Google Cloud OAuth client (Gmail API, scopes `gmail.send` / `gmail.modify` /
   `userinfo.email`, redirect URI `http://localhost:3002/api/mailboxes/google/callback`) and
   fill in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — see `.env.example` for the exact steps.
4. `npm run db:migrate` — creates the database tables.
5. `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=choose-a-strong-one npm run seed` — creates
   your login.

## Running

- `npm run dev` — the web app, on http://localhost:3002
- `npm run worker` — the background sender/tracker/inbox-poller (run alongside `dev`;
  nothing sends or polls without it)

## Using it

Log in → **Mailboxes** → **Connect Gmail account** → approve the Google consent screen.

Add leads two ways:
- **Leads** page → **+ Import leads** → pick which campaign/list to add them to, then upload
  a CSV (Apollo export works as-is) or paste CSV text
- Or from inside a campaign's own **Leads** tab, same import options

Then build the campaign: **Editor** tab for sequence steps and A/B variants, **Mailboxes** tab
to assign which connected account(s) it sends through and at what pace, **Activate** to start
sending. Replies show up in **Unibox**.

## Deploying

`npm run build` runs `prisma generate && prisma migrate deploy && next build` — point it at a
production `DATABASE_URL` and it's ready for Vercel (web app) or any Node host. The
worker (`npm run worker`) needs to run as its own always-on process — Vercel's serverless
functions can't host it. On Windows, double-click `start-sender.cmd` to run it on your own PC:
emails go out while that window is open and the PC is awake and online.

**Google sign-in expiry:** while the Google Cloud app's publishing status is "Testing", Google
expires every Gmail connection after 7 days and sending stops. Set it to "In production", then
connect the Gmail account again. To connect from the deployed site, add
`https://<your-site>/api/mailboxes/google/callback` as an authorized redirect URI.

## Security notes

- Gmail OAuth refresh tokens are encrypted at rest (AES-256-GCM) using
  `MASTER_ENCRYPTION_KEY` — treat that key like any other production secret.
- Single login role, built for one person/team's own sending — not multi-tenant.
- You're responsible for CAN-SPAM/GDPR compliance for whatever you send through it (sender
  identification, honoring opt-outs, not harvesting lead lists illegally in your jurisdiction).
