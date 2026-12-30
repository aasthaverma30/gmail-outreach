"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function CreateCampaignForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!name.trim()) {
      setError("Enter a campaign name first.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const body = await res.json();
      if (res.ok) {
        router.push(`/campaigns/${body.campaign.id}`);
      } else {
        setError(typeof body.error === "string" ? body.error : "Could not create the campaign.");
      }
    } catch {
      setError("Could not reach the server — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          placeholder="Campaign name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && create()}
          className="w-64 rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm"
        />
        <button
          onClick={create}
          disabled={saving}
          className="rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500 disabled:opacity-50"
        >
          {saving ? "Creating…" : "+ New campaign"}
        </button>
      </div>
      {error && <p className="mt-1.5 text-xs text-red-400">{error}</p>}
    </div>
  );
}
