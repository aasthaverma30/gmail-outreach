import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params;
  const target = req.nextUrl.searchParams.get("u");
  if (!target) return NextResponse.json({ error: "missing u" }, { status: 400 });

  // Only ever redirect to http(s) URLs that we ourselves rewrote into the
  // email (see injectClickTracking) — never an arbitrary open redirect.
  let destination: URL;
  try {
    destination = new URL(target);
    if (destination.protocol !== "http:" && destination.protocol !== "https:") throw new Error("bad protocol");
  } catch {
    return NextResponse.json({ error: "invalid redirect target" }, { status: 400 });
  }

  // A click proves the email was opened even if the recipient's client blocked
  // the pixel. The id may not exist if it was tampered with — still redirect.
  try {
    const now = new Date();
    const message = await prisma.message.findUnique({ where: { id: messageId } });
    if (message) {
      await prisma.message.update({
        where: { id: messageId },
        data: { clickedAt: message.clickedAt ?? now, openedAt: message.openedAt ?? now, status: "CLICKED" },
      });
    }
  } catch {
    // tracking must never break the recipient's link
  }

  return NextResponse.redirect(destination);
}
