import { NextResponse } from "next/server";
import {
  currentSession,
  siteRequest,
  reply,
  privateHeaders,
} from "@/lib/site-client";
export async function GET() {
  const token = await currentSession();
  if (!token) return reply({ error: "Sign in to open your workbook." }, 401);
  try {
    const res = await siteRequest("/api/web-session", "GET", token);
    if (!res.ok)
      return reply(
        { error: "Your session could not be verified." },
        res.status === 401 ? 401 : 503,
      );
    const url = process.env.FENNEL_WORKBOOK_URL || "https://sheets.google.com/";
    return NextResponse.redirect(url, { status: 303, headers: privateHeaders });
  } catch {
    return reply({ error: "Your private diary is unavailable." }, 503);
  }
}
