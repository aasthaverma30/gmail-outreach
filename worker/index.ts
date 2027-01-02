/**
 * The sender. Run with `npm run worker` (or start-sender.cmd on Windows),
 * separate from the Next.js app. Nothing sends or polls without it.
 *
 * One plain loop, one thing at a time, straight from Postgres: each round
 * reads replies first, then sends what is due. Everything it needs to know is
 * in the database, so it can be stopped and restarted at any point.
 */
import "dotenv/config";
import { prisma } from "../src/server/db";
import { isAnyCampaignSending, sendDueCampaignEmails } from "../src/server/sending/scheduleCampaigns";
import { pollMailboxInbox } from "../src/server/unibox/poll";

const ROUND_MS = 60 * 1000;
// With no campaign to send for, check rarely: constant queries would keep the
// free database awake around the clock and use up its monthly allowance.
const IDLE_ROUND_MS = 10 * 60 * 1000;
const POLL_EVERY_MS = 5 * 60 * 1000;

function log(area: string, msg: string) {
  console.log(`[${new Date().toISOString()}] [${area}] ${msg}`);
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const lastPollAttempt = new Map<string, number>();

async function pollInboxes(): Promise<void> {
  const mailboxes = await prisma.mailboxAccount.findMany({ where: { status: "ACTIVE" } });
  for (const mailbox of mailboxes) {
    if (Date.now() - (lastPollAttempt.get(mailbox.id) ?? 0) < POLL_EVERY_MS) continue;
    lastPollAttempt.set(mailbox.id, Date.now());
    try {
      const count = await pollMailboxInbox(mailbox.id);
      if (count > 0) log("inbox", `${mailbox.email}: ${count} new message(s)`);
    } catch (err) {
      log("inbox", `${mailbox.email}: could not read inbox: ${message(err)}`);
    }
  }
}

async function main() {
  log("sender", "started");
  for (;;) {
    let wait = ROUND_MS;
    try {
      // Replies first, so nobody who already answered gets a follow-up.
      await pollInboxes();
      const sent = await sendDueCampaignEmails();
      if (sent > 0) log("campaigns", `sent ${sent} email(s)`);
      const lastSeenAt = new Date();
      await prisma.senderHeartbeat.upsert({ where: { id: 1 }, create: { id: 1, lastSeenAt }, update: { lastSeenAt } });
      if (!(await isAnyCampaignSending())) wait = IDLE_ROUND_MS;
    } catch (err) {
      log("sender", `round failed, trying again in a minute: ${message(err)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

main();
