import Link from "next/link";
import { prisma } from "@/server/db";
import { getSenderLastSeen } from "@/server/reports";

const ONLINE_WITHIN_MS = 15 * 60 * 1000; // an idle sender checks in every 10 minutes

/** Says plainly whether anything can send right now. Emails go out from a
 * separate sender process through a connected Gmail account, so an "Active"
 * campaign alone means nothing. */
export async function SenderStatus() {
  const [lastSeen, broken] = await Promise.all([
    getSenderLastSeen(),
    prisma.mailboxAccount.findMany({ where: { status: "ERROR" }, select: { email: true } }),
  ]);
  const now = new Date();
  const online = lastSeen !== null && now.getTime() - lastSeen.getTime() < ONLINE_WITHIN_MS;

  return (
    <div className="mb-6 space-y-2">
      {online ? (
        <p className="rounded border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">
          Sender is running. Active campaigns will send.
        </p>
      ) : (
        <p className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          Sender is off, so no emails are going out. Start it by double-clicking start-sender.cmd on your PC.
          {lastSeen && (
            <span className="text-red-400/80">
              {" "}
              Last seen {lastSeen.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}.
            </span>
          )}
        </p>
      )}
      {broken.length > 0 && (
        <p className="rounded border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          Gmail needs to be connected again for {broken.map((m) => m.email).join(", ")}. Nothing sends from it until then.{" "}
          <Link href="/mailboxes" className="underline">
            Go to Mailboxes
          </Link>
        </p>
      )}
    </div>
  );
}
