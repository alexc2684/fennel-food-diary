import { NextResponse } from "next/server";
import { normalizePhoneCode } from "@/lib/phone-code";
import { appOrigin, cookieOptions, privateHeaders, reply, sameOrigin, sessionCookie, siteRequest, validToken } from "@/lib/site-client";

function back(reason: "code" | "service") {
  return NextResponse.redirect(new URL("/phone?error=" + reason, appOrigin()), { status: 303, headers: privateHeaders });
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) return reply({ error: "Enter the code in your Fennel app." }, 403);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded")
    return back("code");
  const data = await req.text();
  if (data.length > 256) return back("code");
  const code = normalizePhoneCode(new URLSearchParams(data).get("code"));
  if (!code) return back("code");
  try {
    const upstream = await siteRequest("/api/web-session", "POST", undefined, JSON.stringify({ action: "redeem-phone", code }));
    if (!upstream.headers.get("content-type")?.includes("application/json")) return back("service");
    if (!upstream.ok) return back(upstream.status === 401 || upstream.status === 400 ? "code" : "service");
    const session = await upstream.json();
    if (!validToken(session.token) || !Number.isInteger(session.lifetime) || session.lifetime <= 0) return back("service");
    const res = NextResponse.redirect(appOrigin(), { status: 303, headers: privateHeaders });
    res.cookies.set(sessionCookie, session.token, { ...cookieOptions, maxAge: Math.min(604800, session.lifetime) });
    return res;
  } catch {
    return back("service");
  }
}
