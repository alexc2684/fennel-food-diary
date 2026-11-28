import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const production = process.env.NODE_ENV === "production";
export const sessionCookie = production
  ? "__Host-fennel-session"
  : "fennel-session";
export const flowCookie = production ? "__Host-fennel-login" : "fennel-login";
export const cookieOptions = {
  httpOnly: true,
  secure: production,
  sameSite: "lax" as const,
  path: "/",
};
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
export const validToken = (s: string | undefined | null): s is string =>
  typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);
function origin(value: string | undefined) {
  if (!value) throw new Error("Missing Fennel origin configuration.");
  const url = new URL(value);
  const local =
    !production && ["localhost", "127.0.0.1"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))
  )
    throw new Error("Invalid Fennel origin configuration.");
  return url.origin;
}
export const appOrigin = () => origin(process.env.FENNEL_APP_ORIGIN);
export const siteOrigin = () => origin(process.env.FENNEL_SITE_ORIGIN);
export const reply = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: privateHeaders });
export function sameOrigin(req: Request) {
  return req.headers.get("origin") === appOrigin();
}
export async function currentSession() {
  const entry = (await cookies()).get(sessionCookie)?.value;
  return validToken(entry) ? entry : undefined;
}
type Path = "/api/web-session" | "/api/web-diary" | "/api/web-connection";
export async function siteRequest(
  path: Path,
  method: string,
  token?: string,
  body?: string,
) {
  const headers = new Headers({ Accept: "application/json" });
  const service = process.env.FENNEL_SITE_SERVICE_TOKEN;
  if (production && !service)
    throw new Error("Missing private site connection.");
  if (service) headers.set("OAI-Sites-Authorization", `Bearer ${service}`);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return fetch(new URL(path, siteOrigin()), {
    method,
    headers,
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(55000),
  });
}
export async function forward(req: Request, path: Path) {
  try {
    if (req.method !== "GET" && !sameOrigin(req))
      return reply({ error: "Please save from your Fennel tab." }, 403);
    const token = await currentSession();
    if (!token)
      return reply({ error: "Sign in with ChatGPT to open your diary." }, 401);
    const body = req.method === "POST" ? await req.text() : undefined;
    if (body && body.length > 12000)
      return reply({ error: "This entry is too large." }, 413);
    const response = await siteRequest(path, req.method, token, body);
    if (!response.headers.get("content-type")?.includes("application/json"))
      return reply(
        { error: "Your private diary service is unavailable." },
        503,
      );
    const output = reply(await response.json(), response.status);
    if (response.status === 401)
      output.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 });
    return output;
  } catch {
    return reply(
      { error: "Your private diary service is unavailable. Try again." },
      503,
    );
  }
}
