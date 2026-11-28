import { NextResponse } from "next/server";
import {
  appOrigin,
  currentSession,
  siteRequest,
  sessionCookie,
  cookieOptions,
  privateHeaders,
  sameOrigin,
  reply,
} from "@/lib/site-client";
export async function POST(req: Request) {
  if (!sameOrigin(req))
    return reply({ error: "Sign out from your Fennel tab." }, 403);
  const token = await currentSession();
  if (token) {
    try {
      await siteRequest("/api/web-session", "DELETE", token);
    } catch {
      /* The browser still forgets its session. */
    }
  }
  const res = NextResponse.redirect(appOrigin(), {
    status: 303,
    headers: privateHeaders,
  });
  res.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
  return res;
}
