import { NextRequest, NextResponse } from "next/server";
import { subDays } from "date-fns";
import { pollMailboxInbox } from "@/server/unibox/poll";

/** Pulls new mail for one mailbox right now, synchronously — no Redis/BullMQ
 * involved. Lets the Unibox populate even while the background worker's
 * repeatable inbox-poll jobs are blocked (e.g. a maxed-out Redis quota).
 * Looks back 30 days (vs. the 6h window of the repeatable poll) since this is
 * typically the first import for a freshly-connected mailbox. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const imported = await pollMailboxInbox(id, subDays(new Date(), 30));
    return NextResponse.json({ ok: true, imported });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
