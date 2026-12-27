import { prisma } from "@/server/db";
import { TestMailboxButton } from "./TestMailboxButton";
import { MailboxSettingsPanel } from "./MailboxSettingsPanel";

export const dynamic = "force-dynamic";

export default async function MailboxesPage() {
  const mailboxes = await prisma.mailboxAccount.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="p-8 max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold">Gmail Accounts</h1>
      <p className="mb-6 text-sm text-zinc-400">
        Connect the Gmail accounts you want to send campaigns from and read replies in.
      </p>

      <div className="mb-8 flex gap-3">
        <a href="/api/mailboxes/google" className="rounded bg-zinc-800 px-3 py-2 text-sm hover:bg-zinc-700">
          + Connect Gmail account
        </a>
      </div>

      <table className="mt-8 w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Email</th>
            <th>Status</th>
            <th>Daily cap</th>
            <th>Max/hr</th>
            <th>Min gap</th>
            <th>Sending</th>
            <th>Pacing</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {mailboxes.map((m) => (
            <tr key={m.id} className="relative border-b border-zinc-900">
              <td className="py-2">{m.email}</td>
              <td>
                <span
                  className={`rounded px-2 py-0.5 text-xs ${
                    m.status === "ACTIVE"
                      ? "bg-green-900 text-green-300"
                      : m.status === "ERROR"
                        ? "bg-red-900 text-red-300"
                        : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {m.status}
                </span>
              </td>
              <td>{m.dailyCap}/day</td>
              <td>{m.maxPerHour ?? "—"}</td>
              <td>{Math.round(m.minSendIntervalSec / 60)}–{Math.round(m.maxSendIntervalSec / 60)} min</td>
              <td>{m.sendingEnabled ? "on" : "off"}</td>
              <td className="relative">
                <MailboxSettingsPanel mailbox={m} />
              </td>
              <td>
                <TestMailboxButton mailboxId={m.id} />
              </td>
            </tr>
          ))}
          {mailboxes.length === 0 && (
            <tr>
              <td colSpan={8} className="py-6 text-center text-zinc-500">
                No Gmail accounts connected yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
