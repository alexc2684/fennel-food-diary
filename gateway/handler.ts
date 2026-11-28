import { mutationSchema, type Mutation, type State } from "../lib/diary";

import { newPhoneCode, normalizePhoneCode } from "../lib/phone-code";
import { phonePage } from "./phone-page";

export interface GatewayEnv {
  DB?: D1Database;
  FENNEL_WEB_ORIGIN?: string;
}
interface DiaryStorage {
  readDiary(owner: string): Promise<State>;
  mutate(owner: string, mutation: Mutation): Promise<void>;
}
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const sessionLifetime = 7 * 24 * 60 * 60;
const noStore = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: noStore });
}
function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
function newToken() {
  return encode(crypto.getRandomValues(new Uint8Array(32)));
}
async function digest(token: string) {
  return encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
    ),
  );
}
async function payload(req: Request) {
  const content = await req.text();
  if (content.length > 12000) throw new Error("Entry is too large.");
  return JSON.parse(content);
}

/** Mount only behind a private ChatGPT Sites gateway. Dispatch supplies trusted identity for browser login. */
export async function handleWebRequest(
  req: Request,
  env: GatewayEnv,
  storage: DiaryStorage,
): Promise<Response | null> {
  const url = new URL(req.url);
  const paths = [
    "/web/authorize",
    "/web/phone",
    "/api/web-session",
    "/api/web-diary",
  ];
  if (!paths.includes(url.pathname)) return null;
  const db = env.DB;
  if (!db || !env.FENNEL_WEB_ORIGIN)
    return json({ error: "Fennel’s web connection is unavailable." }, 503);
  const now = Math.floor(Date.now() / 1000);
  // A workers.dev deployment would not receive verified Sites identity headers.
  if (
    !url.hostname.endsWith(".chatgpt.site") &&
    url.hostname !== "127.0.0.1" &&
    url.hostname !== "localhost"
  )
    return json({ error: "Unsupported identity gateway." }, 403);
  if (url.pathname === "/web/phone") {
    const owner = req.headers.get("oai-authenticated-user-id");
    if (!owner) return json({ error: "Sign in with ChatGPT to create a phone code." }, 401);
    if (req.method === "GET") return phonePage();
    if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
    if (req.headers.get("origin") !== url.origin)
      return json({ error: "Create a code from your signed-in Fennel page." }, 403);
    const code = newPhoneCode();
    await db.batch([
      db.prepare("DELETE FROM web_grants WHERE expires <= ? OR (kind='phone' AND owner=?)").bind(now, owner),
      db.prepare("INSERT INTO web_grants(token_hash,owner,kind,challenge,expires) VALUES(?,?,'phone','',?)")
        .bind(await digest(code), owner, now + 300),
    ]);
    return phonePage(code);
  }
  if (url.pathname === "/web/authorize") {
    if (req.method !== "GET")
      return json({ error: "Method not allowed." }, 405);
    const owner = req.headers.get("oai-authenticated-user-id");
    const challenge = url.searchParams.get("challenge") || "";
    if (!owner)
      return json(
        { error: "Sign in to your private Fennel site with ChatGPT." },
        401,
      );
    if (!tokenPattern.test(challenge))
      return json({ error: "Restart sign-in from Fennel." }, 400);
    const code = newToken();
    await db.batch([
      db.prepare("DELETE FROM web_grants WHERE expires <= ?").bind(now),
      db
        .prepare(
          "INSERT INTO web_grants(token_hash,owner,kind,challenge,expires) VALUES(?,?,'code',?,?)",
        )
        .bind(await digest(code), owner, challenge, now + 90),
    ]);
    const callback = new URL("/auth/finish", env.FENNEL_WEB_ORIGIN);
    callback.searchParams.set("code", code);
    return new Response(null, {
      status: 303,
      headers: { ...noStore, Location: callback.href },
    });
  }
  if (url.pathname === "/api/web-session" && req.method === "POST") {
    let data;
    try {
      data = await payload(req);
    } catch {
      return json({ error: "Invalid sign-in request." }, 400);
    }
    if (data?.action === "exchange" || data?.action === "redeem-phone") {
      const phone = data.action === "redeem-phone";
      const kind = phone ? "phone" : "code";
      const code = phone ? normalizePhoneCode(data.code) : data.code;
      if (!code || (!phone && (!tokenPattern.test(code) || !tokenPattern.test(data.verifier || ""))))
        return json({ error: "Invalid sign-in code." }, 400);
      const token = newToken();
      const hash = await digest(code);
      const challenge = phone ? "" : await digest(data.verifier);
      const [insert] = await db.batch([
        db
          .prepare(
            "INSERT INTO web_grants(token_hash,owner,kind,challenge,expires) SELECT ?,owner,'session','',? FROM web_grants WHERE token_hash=? AND kind=? AND challenge=? AND expires>?",
          )
          .bind(
            await digest(token),
            now + sessionLifetime,
            hash,
            kind,
            challenge,
            now,
          ),
        db
          .prepare(
            "DELETE FROM web_grants WHERE token_hash=? AND kind=? AND challenge=?",
          )
          .bind(hash, kind, challenge),
      ]);
      if (insert.meta.changes !== 1)
        return json({ error: "Sign-in expired. Start again." }, 401);
      return json({ token, lifetime: sessionLifetime });
    }
  }
  const bearer = req.headers
    .get("Authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!bearer)
    return json({ error: "Sign in with ChatGPT to open your diary." }, 401);
  const hash = await digest(bearer);
  const grant = await db
    .prepare(
      "SELECT owner FROM web_grants WHERE token_hash=? AND kind='session' AND expires>?",
    )
    .bind(hash, now)
    .first<{ owner: string }>();
  if (!grant)
    return json({ error: "Your session expired. Sign in again." }, 401);
  if (url.pathname === "/api/web-session") {
    if (req.method === "DELETE")
      await db
        .prepare("DELETE FROM web_grants WHERE token_hash=? AND kind='session'")
        .bind(hash)
        .run();
    if (req.method === "DELETE" || req.method === "GET")
      return json({ ok: true });
  } else if (url.pathname === "/api/web-diary") {
    if (req.method === "GET") return json(await storage.readDiary(grant.owner));
    if (req.method === "POST") {
      let data;
      try {
        data = await payload(req);
      } catch {
        return json({ error: "Invalid meal or goal." }, 400);
      }
      const mutation = mutationSchema.safeParse(data);
      if (!mutation.success)
        return json(
          { error: "Check the food, portion, and nutrition fields." },
          400,
        );
      await storage.mutate(grant.owner, mutation.data);
      return json({ ok: true });
    }
  }
  return json({ error: "Method not allowed." }, 405);
}
