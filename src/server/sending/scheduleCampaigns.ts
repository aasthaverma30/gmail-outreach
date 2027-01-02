import { prisma } from "../db";
import { isWithinSendWindow } from "./rampSchedule";
import { remainingCampaignLimit } from "./capacity";
import { sendCampaignStep } from "./sendCampaignStep";

/**
 * One sending round (every minute, see worker/index.ts): for each ACTIVE
 * campaign inside its send window, send to the leads that are due — at most
 * one per assigned Gmail account per round, since the per-account send
 * interval allows no more, and never past the campaign's daily limit.
 */
export async function sendDueCampaignEmails(now: Date = new Date()): Promise<number> {
  const campaigns = await prisma.campaign.findMany({
    where: { status: "ACTIVE", sendDays: { has: now.getUTCDay() }, steps: { some: {} } },
    include: {
      mailboxes: { where: { mailbox: { status: "ACTIVE", sendingEnabled: true } }, select: { id: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  let sent = 0;
  for (const campaign of campaigns) {
    if (!isWithinSendWindow(campaign, now)) continue;
    const take = Math.min(campaign.mailboxes.length, await remainingCampaignLimit(campaign));
    if (take <= 0) continue;
    const dueLeads = await prisma.campaignLead.findMany({
      where: { campaignId: campaign.id, nextSendAt: { lte: now }, status: { in: ["PENDING", "IN_PROGRESS"] } },
      orderBy: [{ nextSendAt: "asc" }, { id: "asc" }],
      take,
    });
    for (const lead of dueLeads) {
      if (await sendCampaignStep(lead.id)) sent += 1;
    }
  }
  return sent;
}

/** Is there an active campaign inside its sending hours right now? */
export async function isAnyCampaignSending(now: Date = new Date()): Promise<boolean> {
  const campaigns = await prisma.campaign.findMany({
    where: { status: "ACTIVE", sendDays: { has: now.getUTCDay() }, steps: { some: {} } },
    select: { sendWindowStartHour: true, sendWindowEndHour: true },
  });
  return campaigns.some((campaign) => isWithinSendWindow(campaign, now));
}
