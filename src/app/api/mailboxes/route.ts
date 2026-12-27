import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function GET() {
  const mailboxes = await prisma.mailboxAccount.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      email: true,
      status: true,
      dailyCap: true,
      sendingEnabled: true,
      createdAt: true,
    },
  });
  return NextResponse.json({ mailboxes });
}
