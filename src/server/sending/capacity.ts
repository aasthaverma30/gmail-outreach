import { prisma } from "../db";
import { computeTodaysCap, jitterDelayMs, todayUtcMidnight } from "./rampSchedule";
import type { MailboxAccount } from "@prisma/client";

/** Campaign sends this mailbox has done today. */
export async function getTodaysUsage(mailboxId: string, today = todayUtcMidnight()) {
  const row = await prisma.mailboxDailyUsage.findUnique({
    where: { mailboxId_date: { mailboxId, date: today } },
  });
  return { campaignSent: row?.campaignSent ?? 0 };
}

export async function remainingCapacity(mailbox: MailboxAccount, today = todayUtcMidnight()): Promise<number> {
  const cap = computeTodaysCap(mailbox, today);
  const usage = await getTodaysUsage(mailbox.id, today);
  return Math.max(0, cap - usage.campaignSent);
}

export async function recordSend(mailboxId: string, today = todayUtcMidnight()): Promise<void> {
  await prisma.mailboxDailyUsage.upsert({
    where: { mailboxId_date: { mailboxId, date: today } },
    create: { mailboxId, date: today, campaignSent: 1 },
    update: { campaignSent: { increment: 1 } },
  });
}

/** How many real sends this mailbox has made in the last rolling hour — the
 * basis for the optional maxPerHour cap. */
async function sentInLastHour(mailboxId: string, now: Date): Promise<number> {
  return prisma.message.count({
    where: {
      mailboxId,
      direction: "OUTBOUND",
      sentAt: { gte: new Date(now.getTime() - 60 * 60 * 1000) },
    },
  });
}

/** How many more emails this campaign may send today under its own daily limit. */
export async function remainingCampaignLimit(
  campaign: { id: string; dailyLimit: number },
  today = todayUtcMidnight()
): Promise<number> {
  const sentToday = await prisma.message.count({
    where: { campaignLead: { campaignId: campaign.id }, direction: "OUTBOUND", sentAt: { gte: today } },
  });
  return Math.max(0, campaign.dailyLimit - sentToday);
}

/**
 * Pick which of a campaign's assigned, sending-enabled mailboxes should send
 * the next message: least-recently-used among those with remaining capacity
 * right now, so volume rotates evenly instead of hammering one mailbox.
 *
 * A mailbox is only a candidate if ALL of these hold:
 *  - sendingEnabled and status ACTIVE
 *  - under today's ramp-adjusted dailyCap
 *  - under its optional maxPerHour (rolling last-60-minutes count)
 *  - at least minSendIntervalSec has passed since its last real send
 */
export async function pickMailboxForCampaign(campaignId: string, now: Date = new Date()): Promise<MailboxAccount | null> {
  const assigned = await prisma.campaignMailbox.findMany({
    where: { campaignId },
    include: { mailbox: true },
  });
  const candidates = assigned
    .map((a) => a.mailbox)
    .filter((m) => m.sendingEnabled && m.status === "ACTIVE");
  if (candidates.length === 0) return null;

  const withCapacity: { mailbox: MailboxAccount; lastSentAt: Date }[] = [];
  for (const mailbox of candidates) {
    const remaining = await remainingCapacity(mailbox, todayUtcMidnight(now));
    if (remaining <= 0) continue;

    if (mailbox.maxPerHour != null) {
      const hourCount = await sentInLastHour(mailbox.id, now);
      if (hourCount >= mailbox.maxPerHour) continue;
    }

    const last = await prisma.message.findFirst({
      where: { mailboxId: mailbox.id, direction: "OUTBOUND", sentAt: { not: null } },
      orderBy: { sentAt: "desc" },
      select: { sentAt: true },
    });
    const lastSentAt = last?.sentAt ?? new Date(0);
    const elapsedMs = now.getTime() - lastSentAt.getTime();
    // Randomized within [minSendIntervalSec, maxSendIntervalSec] each check —
    // guarantees the floor, but doesn't fire at a mechanically exact interval.
    if (elapsedMs < jitterDelayMs(mailbox)) continue;

    withCapacity.push({ mailbox, lastSentAt });
  }
  if (withCapacity.length === 0) return null;
  withCapacity.sort((a, b) => a.lastSentAt.getTime() - b.lastSentAt.getTime());
  return withCapacity[0].mailbox;
}
