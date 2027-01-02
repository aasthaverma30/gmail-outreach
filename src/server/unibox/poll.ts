import { prisma } from "../db";
import { getMailboxConnector } from "../mailbox";
import { subDays, subHours } from "date-fns";
import type { FetchedMessage } from "../mailbox";

// When each mailbox was last read successfully by this process. The sender runs
// on a PC that can be off for days; without this, replies that arrived in the
// meantime would never be imported and those people would get a follow-up.
const lastPolledAt = new Map<string, Date>();
const CATCH_UP_DAYS = 14;

/**
 * Pulls new inbound mail for one real (non-warmup-only) mailbox into the
 * Thread/Message tables that back the Unibox UI, and — when an inbound
 * message is a reply to one of our own campaign sends — flips that
 * CampaignLead to REPLIED, which the sequence runner checks before sending
 * the next step (see StepCondition.NO_REPLY_YET in sendCampaignStep.ts).
 *
 * Called on a per-mailbox repeatable schedule (worker/index.ts). Classifies
 * each inbound message into one of the Unibox's three lists: "replies" (a
 * reply to something we sent), "unknown_senders" (cold inbound, no match),
 * or left alone if it's something we already have a thread for.
 */
export async function pollMailboxInbox(mailboxId: string, sinceOverride?: Date): Promise<number> {
  const mailbox = await prisma.mailboxAccount.findUniqueOrThrow({ where: { id: mailboxId } });
  if (mailbox.status !== "ACTIVE") return 0;

  const connector = getMailboxConnector(mailbox);
  let imported = 0;
  try {
    const startedAt = new Date();
    const last = lastPolledAt.get(mailbox.id);
    // Overlapping window; de-duped by rfc822MessageId below.
    const since = sinceOverride ?? (last ? subHours(last, 6) : await catchUpSince(mailbox.id, startedAt));
    const messages = await connector.fetchRecent(since);

    for (const msg of messages) {
      // This is someone's own Gmail. Ordinary mail is only mirrored while it is
      // recent and in the inbox; replies to our emails count wherever they are.
      const ordinaryMailToo = msg.folder === "inbox" && (sinceOverride !== undefined || msg.date >= subHours(startedAt, 6));
      if (await importInboundMessage(mailbox.id, msg, ordinaryMailToo)) imported += 1;
    }
    lastPolledAt.set(mailbox.id, startedAt);
  } catch (err) {
    // Say so on the website instead of silently never sending again.
    if (/invalid_grant/.test(err instanceof Error ? err.message : String(err))) {
      await prisma.mailboxAccount.update({ where: { id: mailbox.id }, data: { status: "ERROR" } });
    }
    throw err;
  } finally {
    await connector.close();
  }
  return imported;
}

/** How far back the first read after a start must go: to the first campaign
 * email this account sent, at most CATCH_UP_DAYS, at least 6 hours. */
async function catchUpSince(mailboxId: string, now: Date): Promise<Date> {
  const first = await prisma.message.findFirst({
    where: { mailboxId, direction: "OUTBOUND", campaignLeadId: { not: null }, sentAt: { gte: subDays(now, CATCH_UP_DAYS) } },
    orderBy: { sentAt: "asc" },
    select: { sentAt: true },
  });
  const sixHoursAgo = subHours(now, 6);
  return first?.sentAt && first.sentAt < sixHoursAgo ? first.sentAt : sixHoursAgo;
}

/** Delivery failure notices come from these addresses, threaded as a "reply" to
 * the email that failed — so they must be told apart from real replies. */
function isDeliveryNotice(msg: FetchedMessage): boolean {
  return /(^|<)(mailer-daemon|postmaster)@/i.test(msg.from);
}

/** Returns true if the message was new. */
async function importInboundMessage(mailboxId: string, msg: FetchedMessage, ordinaryMailToo: boolean): Promise<boolean> {
  const existing = await prisma.message.findFirst({ where: { rfc822MessageId: msg.rfc822MessageId } });
  if (existing) return false; // already imported

  let folder: "replies" | "unknown_senders" = "unknown_senders";
  let matchedCampaignLeadId: string | null = null;
  let repliedThreadId: string | null = null;

  if (msg.inReplyTo) {
    const originalSent = await prisma.message.findFirst({
      where: { rfc822MessageId: msg.inReplyTo, direction: "OUTBOUND" },
    });
    if (originalSent) {
      matchedCampaignLeadId = originalSent.campaignLeadId;
      if (isDeliveryNotice(msg)) {
        // "Delay" notices mean the server is still trying; only a final failure is a bounce.
        if (!/delay/i.test(msg.subject)) {
          await prisma.message.update({
            where: { id: originalSent.id },
            data: { status: "BOUNCED", bouncedAt: msg.date },
          });
          if (matchedCampaignLeadId) {
            await prisma.campaignLead.update({
              where: { id: matchedCampaignLeadId },
              data: { status: "BOUNCED", nextSendAt: null },
            });
          }
        }
      } else {
        folder = "replies";
        repliedThreadId = originalSent.threadId;
      }
      if (folder === "replies" && matchedCampaignLeadId) {
        await prisma.campaignLead.update({
          where: { id: matchedCampaignLeadId },
          data: { status: "REPLIED", nextSendAt: null },
        });
      }
    }
  }

  if (!matchedCampaignLeadId && folder !== "replies" && !ordinaryMailToo) return false;

  const existingThread = await prisma.thread.findFirst({
    where: repliedThreadId
      ? { id: repliedThreadId }
      : { mailboxId, participantEmail: msg.from, subject: baseSubject(msg.subject) },
  });
  const thread = existingThread
    ? await prisma.thread.update({
        where: { id: existingThread.id },
        data: { lastMessageAt: msg.date, folder },
      })
    : await prisma.thread.create({
        data: {
          mailboxId,
          subject: baseSubject(msg.subject),
          participantEmail: msg.from,
          lastMessageAt: msg.date,
          folder,
        },
      });

  await prisma.message.create({
    data: {
      threadId: thread.id,
      mailboxId,
      campaignLeadId: matchedCampaignLeadId,
      direction: "INBOUND",
      status: "DELIVERED",
      rfc822MessageId: msg.rfc822MessageId,
      inReplyTo: msg.inReplyTo,
      fromEmail: msg.from,
      toEmail: msg.to,
      subject: msg.subject,
      bodyHtml: msg.html ?? `<pre>${escapeHtml(msg.text ?? "")}</pre>`,
      bodyText: msg.text,
      sentAt: msg.date,
      deliveredAt: msg.date,
    },
  });
  return true;
}

function baseSubject(subject: string): string {
  return subject.replace(/^(re|fwd):\s*/i, "").trim();
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
