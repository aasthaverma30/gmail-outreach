import { prisma } from "@/server/db";
import Link from "next/link";
import { emptyCampaignStats, getCampaignStats, pct } from "@/server/reports";
import { SenderStatus } from "../SenderStatus";
import { CreateCampaignForm } from "./CreateCampaignForm";

export const dynamic = "force-dynamic";

export default async function CampaignsPage() {
  const [campaigns, mailboxes] = await Promise.all([
    prisma.campaign.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { campaignLeads: true } } },
    }),
    prisma.mailboxAccount.findMany({ orderBy: { email: "asc" } }),
  ]);

  const stats = await getCampaignStats();

  return (
    <div className="p-8 max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold">Campaigns</h1>
      <p className="mb-6 text-sm text-zinc-400">Sequences that send to your imported leads.</p>
      <SenderStatus />

      {mailboxes.length > 0 && (
        <div className="mb-8 rounded border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="mb-3 text-sm font-medium text-zinc-300">Gmail accounts</h2>
          <div className="flex flex-wrap gap-3">
            {mailboxes.map((m) => (
              <Link
                key={m.id}
                href="/mailboxes"
                className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs hover:border-zinc-700"
              >
                <span>{m.email}</span>
                <span
                  className={`ml-2 rounded px-1.5 py-0.5 ${
                    m.status === "ACTIVE" ? "bg-green-900 text-green-300" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {m.status}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <CreateCampaignForm />

      <table className="mt-8 w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Name</th>
            <th>Status</th>
            <th>Leads</th>
            <th>Sent</th>
            <th>Open rate</th>
            <th>Click rate</th>
            <th>Reply rate</th>
            <th>Bounced</th>
            <th>Failed</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {campaigns.map((c) => {
            const st = stats.get(c.id) ?? emptyCampaignStats();
            return (
            <tr key={c.id} className="border-b border-zinc-900">
              <td className="py-2">
                <Link href={`/campaigns/${c.id}`} className="text-indigo-400 hover:underline">
                  {c.name}
                </Link>
              </td>
              <td>{c.status}</td>
              <td>{c._count.campaignLeads}</td>
              <td>{st.sent}</td>
              <td>{pct(st.opened, st.sent)}</td>
              <td>{pct(st.clicked, st.sent)}</td>
              <td>{pct(st.replied, st.contacted)}</td>
              <td>{st.bounced}</td>
              <td className={st.failed > 0 ? "text-red-400" : undefined}>{st.failed}</td>
              <td>{c.createdAt.toLocaleDateString("en-IN")}</td>
            </tr>
            );
          })}
          {campaigns.length === 0 && (
            <tr>
              <td colSpan={10} className="py-6 text-center text-zinc-500">
                No campaigns yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
