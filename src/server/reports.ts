import { prisma } from "./db";

export interface CampaignStats {
  leads: number;
  contacted: number; // distinct leads that were actually sent at least one email
  sent: number;
  opened: number;
  clicked: number;
  replied: number;
  bounced: number;
  failed: number;
  unsubscribed: number;
}

const EMPTY: CampaignStats = {
  leads: 0,
  contacted: 0,
  sent: 0,
  opened: 0,
  clicked: 0,
  replied: 0,
  bounced: 0,
  failed: 0,
  unsubscribed: 0,
};

/** One definition of every campaign number, used by the campaigns list, the
 * campaign Analytics tab and Reports, so the three can't disagree. "Sent"
 * means the mail server accepted it (sentAt set); failed attempts never count. */
export async function getCampaignStats(): Promise<Map<string, CampaignStats>> {
  const [messages, leads] = await Promise.all([
    prisma.$queryRaw<({ id: string } & Pick<CampaignStats, "contacted" | "sent" | "opened" | "clicked" | "bounced" | "failed">)[]>`
      SELECT cl."campaignId" AS id,
        (count(DISTINCT cl.id) FILTER (WHERE m."sentAt" IS NOT NULL))::int AS contacted,
        (count(*) FILTER (WHERE m."sentAt" IS NOT NULL))::int AS sent,
        (count(*) FILTER (WHERE m."sentAt" IS NOT NULL AND m."openedAt" IS NOT NULL))::int AS opened,
        (count(*) FILTER (WHERE m."sentAt" IS NOT NULL AND m."clickedAt" IS NOT NULL))::int AS clicked,
        (count(*) FILTER (WHERE m."bouncedAt" IS NOT NULL))::int AS bounced,
        (count(*) FILTER (WHERE m.status = 'FAILED'))::int AS failed
      FROM "Message" m
      JOIN "CampaignLead" cl ON cl.id = m."campaignLeadId"
      WHERE m.direction = 'OUTBOUND'
      GROUP BY cl."campaignId"`,
    prisma.$queryRaw<({ id: string } & Pick<CampaignStats, "leads" | "replied" | "unsubscribed">)[]>`
      SELECT "campaignId" AS id,
        count(*)::int AS leads,
        (count(*) FILTER (WHERE status = 'REPLIED'))::int AS replied,
        (count(*) FILTER (WHERE status = 'UNSUBSCRIBED'))::int AS unsubscribed
      FROM "CampaignLead"
      GROUP BY "campaignId"`,
  ]);

  const stats = new Map<string, CampaignStats>();
  for (const { id, ...row } of [...leads, ...messages]) {
    stats.set(id, { ...EMPTY, ...stats.get(id), ...row });
  }
  return stats;
}

export function emptyCampaignStats(): CampaignStats {
  return { ...EMPTY };
}

export function pct(numerator: number, denominator: number): string {
  if (denominator === 0) return "—";
  return `${Math.round((numerator / denominator) * 100)}%`;
}

/** When the sender last completed a round (it does one a minute while
 * running), or null if it never has. */
export async function getSenderLastSeen(): Promise<Date | null> {
  const row = await prisma.senderHeartbeat.findUnique({ where: { id: 1 } });
  return row?.lastSeenAt ?? null;
}
