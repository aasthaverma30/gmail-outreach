import { prisma } from "../db";
import { getMailboxConnector } from "../mailbox";
import { pickMailboxForCampaign, recordSend, remainingCampaignLimit } from "./capacity";
import { personalize, pickVariant } from "./personalize";
import {
  injectOpenPixel,
  injectClickTracking,
  injectUnsubscribeFooter,
  newTrackingPixelId,
} from "./tracking";
import { addDays, addMinutes } from "date-fns";

/** Retry a database write for about a minute, so a brief connection drop right
 * after an email went out doesn't lose the fact that it went out. */
async function persist(write: () => Promise<unknown>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await write();
      return;
    } catch (err) {
      if (attempt === 6) throw err;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt * attempt));
    }
  }
}

/**
 * Advance one CampaignLead by exactly one sequence step: pick a sending
 * mailbox, pick/stick an A/B variant, personalize + inject tracking, send,
 * log the Message row, and schedule nextSendAt for the following step.
 *
 * Called by the sender loop for each due CampaignLead; returns true if an
 * email went out.
 * If no mailbox has capacity right now it leaves the lead due, so a temporary
 * cap shortage just delays rather than drops the send.
 */
export async function sendCampaignStep(campaignLeadId: string): Promise<boolean> {
  const campaignLead = await prisma.campaignLead.findUnique({
    where: { id: campaignLeadId },
    include: { lead: true, campaign: true },
  });

  if (!campaignLead) return false; // campaign deleted after this job was queued
  if (campaignLead.status !== "PENDING" && campaignLead.status !== "IN_PROGRESS") return false;

  // Re-check right before sending: the campaign may have been paused, or this
  // lead handled, since the round's list was read.
  if (campaignLead.campaign.status !== "ACTIVE") return false;
  if (!campaignLead.nextSendAt || campaignLead.nextSendAt > new Date()) return false;
  if ((await remainingCampaignLimit(campaignLead.campaign)) <= 0) return false;

  // Someone who unsubscribed from, or bounced in, any campaign must not be
  // emailed by another one.
  const blocked = await prisma.campaignLead.findFirst({
    where: { leadId: campaignLead.leadId, status: { in: ["UNSUBSCRIBED", "BOUNCED"] } },
    select: { status: true },
  });
  if (blocked) {
    await prisma.campaignLead.update({
      where: { id: campaignLeadId },
      data: { status: blocked.status, nextSendAt: null },
    });
    return false;
  }

  // A row still QUEUED means an earlier attempt was cut off mid-send, so we
  // can't know whether it was delivered. Park the lead rather than risk
  // emailing the same person twice.
  const unknownOutcome = await prisma.message.findFirst({
    where: { campaignLeadId, direction: "OUTBOUND", status: "QUEUED" },
    select: { id: true },
  });
  if (unknownOutcome) {
    await prisma.$transaction([
      prisma.message.update({
        where: { id: unknownOutcome.id },
        data: { status: "FAILED", errorMessage: "Interrupted while sending; may or may not have been delivered" },
      }),
      prisma.campaignLead.update({ where: { id: campaignLeadId }, data: { status: "PAUSED", nextSendAt: null } }),
    ]);
    return false;
  }

  const step = await prisma.sequenceStep.findFirst({
    where: { campaignId: campaignLead.campaignId, order: campaignLead.currentStepOrder },
    include: { variants: true },
  });

  if (!step) {
    // A campaign with no steps at all is unfinished, not completed.
    const stepCount = await prisma.sequenceStep.count({ where: { campaignId: campaignLead.campaignId } });
    if (stepCount === 0) return false;
    await prisma.campaignLead.update({
      where: { id: campaignLeadId },
      data: { status: "COMPLETED", nextSendAt: null },
    });
    return false;
  }

  // NO_REPLY_YET is already enforced structurally: pollMailboxInbox flips a
  // CampaignLead straight to REPLIED and clears nextSendAt the moment a reply
  // comes in (see unibox/poll.ts), and the scheduler only ever enqueues
  // PENDING/IN_PROGRESS leads with a due nextSendAt — so a REPLIED lead can
  // never reach this function in the first place.

  const mailbox = await pickMailboxForCampaign(campaignLead.campaignId);
  // No mailbox is free right now (daily cap or send interval): the lead stays
  // due, so a later scheduler tick picks it up again.
  if (!mailbox) return false;

  const stickyAssignment = (campaignLead.variantLabelByStep as Record<string, string> | null) ?? {};
  let variant = step.variants.find((v) => v.label === stickyAssignment[String(step.order)]);
  if (!variant) {
    variant = pickVariant(step.variants);
    stickyAssignment[String(step.order)] = variant.label;
  }

  // Claim the lead by moving its due time before sending. If a second sender
  // is running, or the campaign was paused this instant, only one (or none)
  // gets past this line.
  const claimed = await prisma.campaignLead.updateMany({
    where: {
      id: campaignLeadId,
      nextSendAt: campaignLead.nextSendAt,
      status: { in: ["PENDING", "IN_PROGRESS"] },
      campaign: { status: "ACTIVE" },
    },
    data: { nextSendAt: addDays(new Date(), 1) },
  });
  if (claimed.count === 0) return false;

  const trackingPixelId = newTrackingPixelId();
  let html = personalize(variant.bodyHtml, campaignLead.lead);
  const subject = personalize(variant.subject, campaignLead.lead);

  // Outbound sends need a Thread too, or they never show up anywhere in
  // Unibox (poll.ts only creates/updates threads for *inbound* mail). Reuse
  // an existing thread with this counterpart if one exists — e.g. they
  // already replied, or a previous step already opened one — rather than
  // forking a second thread or clobbering a "replies" folder back to "sent".
  const baseSubject = subject.replace(/^(re|fwd):\s*/i, "").trim();
  const existingThread = await prisma.thread.findFirst({
    where: { mailboxId: mailbox.id, participantEmail: campaignLead.lead.email, subject: baseSubject },
  });
  const thread = existingThread
    ? await prisma.thread.update({ where: { id: existingThread.id }, data: { lastMessageAt: new Date() } })
    : await prisma.thread.create({
        data: {
          mailboxId: mailbox.id,
          subject: baseSubject,
          participantEmail: campaignLead.lead.email,
          lastMessageAt: new Date(),
          folder: "sent",
        },
      });

  const message = await prisma.message.create({
    data: {
      threadId: thread.id,
      mailboxId: mailbox.id,
      campaignLeadId: campaignLead.id,
      variantId: variant.id,
      direction: "OUTBOUND",
      status: "QUEUED",
      fromEmail: mailbox.email,
      toEmail: campaignLead.lead.email,
      subject,
      bodyHtml: html,
      trackingPixelId,
    },
  });

  if (campaignLead.campaign.trackClicks) html = injectClickTracking(html, message.id);
  html = injectUnsubscribeFooter(html, campaignLead.id);
  // Kept out of what we store: viewing our own copy in Unibox would otherwise
  // load the pixel and count as the recipient opening it.
  const storedHtml = html;
  if (campaignLead.campaign.trackOpens) html = injectOpenPixel(html, trackingPixelId);

  const connector = getMailboxConnector(mailbox);
  let rfc822MessageId: string;
  try {
    ({ rfc822MessageId } = await connector.send({ to: campaignLead.lead.email, subject, html }));
  } catch (err) {
    await persist(() => recordFailure(message.id, campaignLeadId, mailbox.id, err));
    return false;
  } finally {
    await connector.close();
  }

  // The email is out. Nothing below may fall back to "failed, try again".
  const nextStep = await prisma.sequenceStep
    .findFirst({ where: { campaignId: campaignLead.campaignId, order: campaignLead.currentStepOrder + 1 } })
    .catch(() => undefined);
  await persist(() =>
    prisma.$transaction([
      prisma.message.update({
        where: { id: message.id },
        data: { status: "SENT", sentAt: new Date(), rfc822MessageId, bodyHtml: storedHtml },
      }),
      prisma.campaignLead.update({
        where: { id: campaignLeadId },
        data: {
          // undefined = the lookup itself failed; stay in progress and let the
          // next run decide, rather than wrongly completing the lead.
          status: nextStep === null ? "COMPLETED" : "IN_PROGRESS",
          currentStepOrder: campaignLead.currentStepOrder + 1,
          nextSendAt: nextStep === null ? null : addDays(new Date(), nextStep?.waitDays ?? 1),
          variantLabelByStep: stickyAssignment,
        },
      }),
    ])
  );
  await persist(() => recordSend(mailbox.id));
  return true;
}

/** What a Gmail API error says about whether the email went out. */
function classify(err: unknown): "reconnect" | "bad-address" | "offline" | "rejected" | "unknown" {
  const e = err as {
    message?: string;
    code?: string | number;
    cause?: { code?: string };
    response?: { status?: number; data?: { error?: unknown } };
  };
  const status = e.response?.status;
  if (e.response?.data?.error === "invalid_grant" || /invalid_grant/.test(e.message ?? "") || status === 401) return "reconnect";
  if (status === 400 && /invalid to header|recipient address/i.test(e.message ?? "")) return "bad-address";
  if (status && status < 500) return "rejected";
  const code = String(e.cause?.code ?? e.code ?? "");
  if (!status && ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH"].includes(code)) return "offline";
  return "unknown";
}

async function recordFailure(messageId: string, campaignLeadId: string, mailboxId: string, err: unknown): Promise<void> {
  const now = new Date();
  const kind = classify(err);
  const reason = err instanceof Error ? err.message : String(err);
  const errorMessage = {
    reconnect: "Gmail sign-in expired. Connect this Gmail account again in Mailboxes.",
    "bad-address": reason,
    offline: `No internet connection (${reason})`,
    rejected: reason,
    unknown: `Interrupted while sending; may or may not have been delivered (${reason})`,
  }[kind];

  const lead = {
    reconnect: { nextSendAt: now }, // nothing wrong with the lead; waits for the account
    "bad-address": { status: "BOUNCED" as const, nextSendAt: null },
    offline: { nextSendAt: addMinutes(now, 15) },
    rejected: { nextSendAt: addDays(now, 1) },
    unknown: { status: "PAUSED" as const, nextSendAt: null }, // never risk a double send
  }[kind];

  await prisma.$transaction([
    prisma.message.update({
      where: { id: messageId },
      data: {
        status: kind === "bad-address" ? "BOUNCED" : "FAILED",
        bouncedAt: kind === "bad-address" ? now : null,
        errorMessage,
      },
    }),
    prisma.campaignLead.update({ where: { id: campaignLeadId }, data: lead }),
    ...(kind === "reconnect"
      ? [prisma.mailboxAccount.update({ where: { id: mailboxId }, data: { status: "ERROR" } })]
      : []),
  ]);
}
