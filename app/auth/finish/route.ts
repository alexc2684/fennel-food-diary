import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  appOrigin,
  siteRequest,
  flowCookie,
  sessionCookie,
  cookieOptions,
  validToken,
  privateHeaders,
} from "@/lib/site-client";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  const verifier = (await cookies()).get(flowCookie)?.value;
  let session: { token?: string; lifetime?: number } = {};
  if (validToken(code) && validToken(verifier)) {
    try {
      const upstream = await siteRequest(
        "/api/web-session",
        "POST",
        undefined,
        JSON.stringify({ action: "exchange", code, verifier }),
      );
      if (upstream.ok) session = await upstream.json();
    } catch {
      /* The sign-in page offers a fresh attempt. */
    }
  }
  const success =
    validToken(session.token) &&
    Number.isInteger(session.lifetime) &&
    session.lifetime! > 0;
  const response = NextResponse.redirect(
    appOrigin() + (success ? "/" : "/?signin=retry"),
    { status: 303, headers: privateHeaders },
  );
  response.cookies.set(flowCookie, "", { ...cookieOptions, maxAge: 0 });
  if (success)
    response.cookies.set(sessionCookie, session.token!, {
      ...cookieOptions,
      maxAge: Math.min(604800, session.lifetime!),
    });
  return response;
}
