/**
 * Standalone background-job process. Run with `npm run worker`, separate
 * from the Next.js app (`npm run dev` / `npm start`). Both talk to the same
 * Postgres + Redis, so you can scale the worker independently of the web app.
 *
 * Responsibilities:
 *  - campaign-send: actually send one sequence step to one lead
 *  - campaign-scheduler (repeatable): find due sends, enqueue campaign-send jobs
 *  - inbox-poll (repeatable, per mailbox): pull new inbound mail into Unibox
 */
import "dotenv/config";
import { Worker, type Job } from "bullmq";
import { getRedisConnection } from "../src/server/queue/connection";
import { QUEUE_NAMES } from "../src/server/queue/queues";
import { prisma } from "../src/server/db";
import { sendCampaignStep } from "../src/server/sending/sendCampaignStep";
import { scheduleDueCampaignSends } from "../src/server/sending/scheduleCampaigns";
import { pollMailboxInbox } from "../src/server/unibox/poll";

const connection = getRedisConnection();

function log(workerName: string, msg: string) {
  console.log(`[${new Date().toISOString()}] [${workerName}] ${msg}`);
}

// --- one-job-at-a-time workers -------------------------------------------

new Worker(
  QUEUE_NAMES.campaignSend,
  async (job: Job<{ campaignLeadId: string }>) => {
    await sendCampaignStep(job.data.campaignLeadId);
  },
  { connection, concurrency: 5 }
).on("failed", (job, err) => log("campaign-send", `job ${job?.id} failed: ${err.message}`));

new Worker(
  QUEUE_NAMES.inboxPoll,
  async (job: Job<{ mailboxId: string }>) => {
    const count = await pollMailboxInbox(job.data.mailboxId);
    if (count > 0) log("inbox-poll", `mailbox ${job.data.mailboxId}: imported ${count} message(s)`);
  },
  { connection, concurrency: 5 }
).on("failed", (job, err) => log("inbox-poll", `job ${job?.id} failed: ${err.message}`));

// --- repeatable schedulers --------------------------------------------------

new Worker(
  QUEUE_NAMES.campaignScheduler,
  async () => {
    const count = await scheduleDueCampaignSends();
    if (count > 0) log("campaign-scheduler", `enqueued ${count} due send(s)`);
  },
  { connection }
);

// --- bootstrap repeatable job schedules + one inbox-poll trigger per mailbox ---

async function registerRepeatableJobs() {
  const { campaignSchedulerQueue, inboxPollQueue } = await import("../src/server/queue/queues");

  await campaignSchedulerQueue.upsertJobScheduler("go-campaign-scheduler-tick", { every: 2 * 60 * 1000 }, { name: "tick" });

  // One repeatable inbox-poll job per ACTIVE mailbox, every 5 minutes. Mailboxes
  // added later won't get picked up until the worker restarts — fine for a
  // personal tool; swap for a dynamic re-scan loop if that becomes annoying.
  const mailboxes = await prisma.mailboxAccount.findMany({ where: { status: "ACTIVE" } });
  for (const mailbox of mailboxes) {
    await inboxPollQueue.upsertJobScheduler(
      `go-inbox-poll-${mailbox.id}`,
      { every: 5 * 60 * 1000 },
      { name: "poll", data: { mailboxId: mailbox.id } }
    );
  }
  log("bootstrap", `registered repeatable jobs; polling ${mailboxes.length} active mailbox(es)`);
}

registerRepeatableJobs().catch((err) => {
  console.error("Failed to register repeatable jobs:", err);
  process.exit(1);
});

log("bootstrap", "worker process started");
