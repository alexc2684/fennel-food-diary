import { randomBytes, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  appOrigin,
  siteOrigin,
  flowCookie,
  cookieOptions,
  privateHeaders,
} from "@/lib/site-client";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const canonical = appOrigin();
  if (new URL(req.url).origin !== canonical)
    return NextResponse.redirect(canonical + "/signin-with-chatgpt", {
      status: 303,
      headers: privateHeaders,
    });
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  // The private Site supplies identity from the current session, or presents
  // its standard login page with this full return path for a signed-out user.
  const url = new URL("/web/authorize", siteOrigin());
  url.searchParams.set("challenge", challenge);
  const res = NextResponse.redirect(url, {
    status: 303,
    headers: privateHeaders,
  });
  res.cookies.set(flowCookie, verifier, { ...cookieOptions, maxAge: 600 });
  return res;
}
