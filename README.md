# Gmail Outreach

Personal-use cold email tool: connect your own Gmail account(s) via OAuth, build
campaigns with multi-step sequences and A/B subject/body variants, track opens
and clicks, and read/reply to replies in a unified inbox. No DNS setup, no
warmup network, no deliverability seed testing — just Gmail + campaigns + inbox.

## One-time setup

1. `npm install`
2. Create a Google Cloud OAuth client (see `.env.example` for the exact steps
   and scopes) and fill in `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in `.env`.
3. `npm run db:migrate` — creates the database tables.
4. `ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=choose-a-strong-one npm run seed`
   — creates your login.

## Running

- `npm run dev` — the web app, on http://localhost:3002
- `npm run worker` — the background sender/inbox-poller (run alongside `dev`)

Log in, go to **Gmail Accounts**, click **Connect Gmail account**, approve the
Google consent screen, then build a campaign under **Campaigns**.
