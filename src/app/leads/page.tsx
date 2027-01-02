import { CampaignLeadStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import Link from "next/link";
import { LeadImportPanel } from "./LeadImportPanel";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;
const STATUSES = Object.values(CampaignLeadStatus);

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? params[key].trim() : "");
  const q = one("q");
  const campaignId = one("campaign");
  const status = STATUSES.find((s) => s === one("status"));
  const page = Math.max(1, Math.floor(Number(one("page"))) || 1);

  const contains = { contains: q, mode: "insensitive" as const };
  const where: Prisma.LeadWhereInput = {
    ...(q && { OR: [{ email: contains }, { firstName: contains }, { lastName: contains }, { company: contains }, { title: contains }] }),
    ...((campaignId || status) && {
      campaignLeads: { some: { ...(campaignId && { campaignId }), ...(status && { status }) } },
    }),
  };
  const pageHref = (p: number) =>
    `/leads?${new URLSearchParams({ ...(q && { q }), ...(campaignId && { campaign: campaignId }), ...(status && { status }), page: String(p) })}`;

  const [leads, total, campaigns] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        campaignLeads: {
          include: {
            campaign: { select: { id: true, name: true } },
            messages: {
              where: { direction: "OUTBOUND", sentAt: { not: null } },
              select: { openedAt: true, clickedAt: true },
            },
          },
        },
      },
    }),
    prisma.lead.count({ where }),
    prisma.campaign.findMany({
      select: { id: true, name: true, _count: { select: { campaignLeads: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="p-8 max-w-6xl">
      <h1 className="mb-1 text-xl font-semibold">Leads</h1>
      <p className="mb-6 text-sm text-zinc-400">
        Every lead you&apos;ve ever imported, across all campaigns. To add more, open a campaign and use its
        Leads tab to upload a CSV (e.g. exported from Apollo).
      </p>

      <LeadImportPanel campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))} />

      <div className="mb-8">
        <h2 className="mb-2 text-sm font-medium text-zinc-300">Lists (campaigns)</h2>
        <div className="flex flex-wrap gap-2">
          {campaigns.map((c) => (
            <Link
              key={c.id}
              href={`/campaigns/${c.id}`}
              className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
            >
              {c.name} · {c._count.campaignLeads}
            </Link>
          ))}
          {campaigns.length === 0 && <p className="text-xs text-zinc-500">No campaigns yet.</p>}
        </div>
      </div>

      <form className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search email, name, company or title"
          aria-label="Search leads"
          className="w-72 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5"
        />
        <select name="campaign" defaultValue={campaignId} aria-label="Campaign" className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5">
          <option value="">All campaigns</option>
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c._count.campaignLeads})
            </option>
          ))}
        </select>
        <select name="status" defaultValue={status ?? ""} aria-label="Status" className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5">
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button className="rounded bg-indigo-600 px-3 py-1.5 hover:bg-indigo-500">Filter</button>
        {(q || campaignId || status) && (
          <Link href="/leads" className="text-zinc-400 hover:underline">
            Clear
          </Link>
        )}
        <span className="ml-auto text-xs text-zinc-500">{total} lead(s)</span>
      </form>

      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Email</th>
            <th>Name</th>
            <th>Company</th>
            <th>Title</th>
            <th>Campaigns and status</th>
            <th>Sent</th>
            <th>Opened</th>
            <th>Clicked</th>
            <th>Added</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((lead) => {
            const sent = lead.campaignLeads.flatMap((cl) => cl.messages);
            return (
            <tr key={lead.id} className="border-b border-zinc-900">
              <td className="py-2">{lead.email}</td>
              <td>
                {lead.firstName} {lead.lastName}
              </td>
              <td>{lead.company ?? "—"}</td>
              <td>{lead.title ?? "—"}</td>
              <td>
                <div className="flex flex-wrap gap-1">
                  {lead.campaignLeads.map((cl) => (
                    <Link
                      key={cl.id}
                      href={`/campaigns/${cl.campaign.id}`}
                      className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300 hover:bg-zinc-700"
                    >
                      {cl.campaign.name} · {cl.status}
                    </Link>
                  ))}
                </div>
              </td>
              <td>{sent.length}</td>
              <td>{sent.some((m) => m.openedAt) ? "Yes" : "—"}</td>
              <td>{sent.some((m) => m.clickedAt) ? "Yes" : "—"}</td>
              <td className="text-zinc-500">{lead.createdAt.toLocaleDateString("en-IN")}</td>
            </tr>
            );
          })}
          {leads.length === 0 && (
            <tr>
              <td colSpan={9} className="py-6 text-center text-zinc-500">
                {q || campaignId || status ? "No leads match this filter." : "No leads imported yet."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="mt-4 flex items-center gap-4 text-sm text-zinc-400">
          {page > 1 && <Link href={pageHref(page - 1)} className="hover:underline">Previous</Link>}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && <Link href={pageHref(page + 1)} className="hover:underline">Next</Link>}
        </div>
      )}
    </div>
  );
}
