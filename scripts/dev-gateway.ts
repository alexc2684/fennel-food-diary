import { createServer } from "node:http";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import worker from "../gateway/worker";
import { localDatabase } from "./local-db";
// This loopback-only process simulates the private Sites login for development.
if (process.env.NODE_ENV === "production")
  throw Error("The local gateway cannot run in production.");
const dir = new URL("../.wrangler/", import.meta.url);
mkdirSync(dir, { recursive: true });
const keyFile = new URL("sheet-key", dir);
if (!existsSync(keyFile))
  writeFileSync(keyFile, randomBytes(32).toString("base64"), {
    mode: 0o600,
    flag: "wx",
  });
const env = {
  DB: localDatabase(new URL("diary.sqlite", dir).pathname) as never,
  FENNEL_WEB_ORIGIN: "http://localhost:3000",
  SHEET_ENCRYPTION_KEY: readFileSync(keyFile, "utf8"),
};
createServer(async (req, res) => {
  if (req.headers.host !== "127.0.0.1:8787") {
    res.writeHead(403).end();
    return;
  }
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1:8787");
    if (url.pathname === "/signin-with-chatgpt") {
      const target = new URL(url.searchParams.get("return_to") || "/", url);
      if (
        target.origin !== url.origin ||
        target.pathname !== "/web/authorize"
      ) {
        res.writeHead(400).end();
        return;
      }
      res.writeHead(303, { Location: target.href }).end();
      return;
    }
    const headers = new Headers();
    if (req.headers.authorization)
      headers.set("authorization", req.headers.authorization);
    if (url.pathname === "/web/authorize")
      headers.set("oai-authenticated-user-id", "local-developer");
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const result = await worker.fetch(
      new Request(url, {
        method: req.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }),
      env,
    );
    res.writeHead(result.status, Object.fromEntries(result.headers));
    res.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    res.writeHead(500).end("Local gateway error");
  }
}).listen(8787, "127.0.0.1", () =>
  console.log("Fennel development gateway listening on http://127.0.0.1:8787"),
);
