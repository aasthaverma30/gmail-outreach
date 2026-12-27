import { Queue } from "bullmq";
import { getRedisConnection } from "./connection";

/**
 * Queue names, centralized so the Next.js app (producers) and the standalone
 * worker process (consumers, see worker/index.ts) agree on them.
 *
 * Prefixed with "go-" because this app shares one Upstash Redis instance with
 * mail-engine — unprefixed names would collide with its queues of the same name.
 */
export const QUEUE_NAMES = {
  campaignSend: "go-campaign-send", // one job per CampaignLead "send the next step now"
  campaignScheduler: "go-campaign-scheduler", // repeatable: scan for leads whose nextSendAt is due
  inboxPoll: "go-inbox-poll", // repeatable per mailbox: pull new inbound mail into Thread/Message
} as const;

function queue(name: string) {
  return new Queue(name, { connection: getRedisConnection() });
}

export const campaignSendQueue = queue(QUEUE_NAMES.campaignSend);
export const campaignSchedulerQueue = queue(QUEUE_NAMES.campaignScheduler);
export const inboxPollQueue = queue(QUEUE_NAMES.inboxPoll);
