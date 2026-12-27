"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Mailbox = {
  id: string;
  dailyCap: number;
  maxPerHour: number | null;
  minSendIntervalSec: number;
  maxSendIntervalSec: number;
  sendWindowStartHour: number;
  sendWindowEndHour: number;
};

export function MailboxSettingsPanel({ mailbox }: { mailbox: Mailbox }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [dailyCap, setDailyCap] = useState(mailbox.dailyCap);
  const [maxPerHour, setMaxPerHour] = useState<string>(mailbox.maxPerHour?.toString() ?? "");
  const [minGapMin, setMinGapMin] = useState(Math.round(mailbox.minSendIntervalSec / 60));
  const [maxGapMin, setMaxGapMin] = useState(Math.round(mailbox.maxSendIntervalSec / 60));
  const [windowStart, setWindowStart] = useState(mailbox.sendWindowStartHour);
  const [windowEnd, setWindowEnd] = useState(mailbox.sendWindowEndHour);

  async function save() {
    setSaving(true);
    try {
      await fetch(`/api/mailboxes/${mailbox.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dailyCap,
          maxPerHour: maxPerHour.trim() === "" ? null : Number(maxPerHour),
          minSendIntervalSec: minGapMin * 60,
          maxSendIntervalSec: maxGapMin * 60,
          sendWindowStartHour: windowStart,
          sendWindowEndHour: windowEnd,
        }),
      });
      router.refresh();
      setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <button onClick={() => setOpen((v) => !v)} className="text-xs text-indigo-400 hover:underline">
        {open ? "Close" : "Pacing"}
      </button>
      {open && (
        <div className="absolute z-10 mt-2 w-72 rounded border border-zinc-700 bg-zinc-900 p-4 text-xs shadow-xl">
          <label className="mb-2 block">
            <span className="mb-1 block text-zinc-400">Daily cap (max/day)</span>
            <input
              type="number"
              value={dailyCap}
              onChange={(e) => setDailyCap(Number(e.target.value))}
              className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1"
            />
          </label>
          <label className="mb-2 block">
            <span className="mb-1 block text-zinc-400">Max per hour (blank = no cap)</span>
            <input
              type="number"
              value={maxPerHour}
              onChange={(e) => setMaxPerHour(e.target.value)}
              placeholder="e.g. 10"
              className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1"
            />
          </label>
          <div className="mb-2 flex gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-zinc-400">Min gap (min)</span>
              <input
                type="number"
                value={minGapMin}
                onChange={(e) => setMinGapMin(Number(e.target.value))}
                className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1"
              />
            </label>
            <label className="flex-1">
              <span className="mb-1 block text-zinc-400">Max gap (min)</span>
              <input
                type="number"
                value={maxGapMin}
                onChange={(e) => setMaxGapMin(Number(e.target.value))}
                className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1"
              />
            </label>
          </div>
          <div className="mb-3 flex gap-2">
            <label className="flex-1">
              <span className="mb-1 block text-zinc-400">Window start (hr, UTC)</span>
              <input
                type="number"
                min={0}
                max={23}
                value={windowStart}
                onChange={(e) => setWindowStart(Number(e.target.value))}
                className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1"
              />
            </label>
            <label className="flex-1">
              <span className="mb-1 block text-zinc-400">Window end (hr, UTC)</span>
              <input
                type="number"
                min={0}
                max={23}
                value={windowEnd}
                onChange={(e) => setWindowEnd(Number(e.target.value))}
                className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1"
              />
            </label>
          </div>
          <button
            onClick={save}
            disabled={saving}
            className="w-full rounded bg-indigo-600 px-3 py-1.5 text-xs hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </div>
  );
}
