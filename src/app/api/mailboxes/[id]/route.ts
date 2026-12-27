import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

const patchSchema = z.object({
  sendingEnabled: z.boolean().optional(),
  dailyCap: z.number().int().positive().optional(),
  maxPerHour: z.number().int().positive().nullable().optional(),
  minSendIntervalSec: z.number().int().min(0).optional(),
  maxSendIntervalSec: z.number().int().min(0).optional(),
  sendWindowStartHour: z.number().int().min(0).max(23).optional(),
  sendWindowEndHour: z.number().int().min(0).max(23).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = patchSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const mailbox = await prisma.mailboxAccount.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ mailbox });
}
