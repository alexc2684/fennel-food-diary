import assert from "node:assert/strict";
import test from "node:test";
import { tsImport } from "tsx/esm/api";

const { default: worker } = await tsImport("../gateway/worker.ts", import.meta.url);
const { localDatabase } = await tsImport("../scripts/local-db.ts", import.meta.url);
const base = "https://fennel-test.example.chatgpt.site";

function fixture() {
  const DB = localDatabase(":memory:");
  const env = { DB, FENNEL_WEB_ORIGIN: "https://fennel.example" };
  const request = (path, init) => worker.fetch(new Request(base + path, init), env);
  const create = async (owner) => {
    const res = await request("/web/phone", {
      method: "POST", headers: { Origin: base, "oai-authenticated-user-id": owner },
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("cache-control"), /no-store/);
    const html = await res.text();
    const code = html.match(/id="code"[^>]+value="([A-Z0-9-]+)"/)?.[1];
    assert.match(code, /^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/);
    return code;
  };
  const redeem = (code) => request("/api/web-session", {
    method: "POST", body: JSON.stringify({ action: "redeem-phone", code }),
  });
  return { DB, request, create, redeem };
}

test("only a signed-in same-origin action can issue a phone code", async () => {
  const { DB, request } = fixture();
  assert.equal((await request("/web/phone", { method: "POST", headers: { Origin: base } })).status, 401);
  const identity = { "oai-authenticated-user-id": "owner" };
  assert.equal((await request("/web/phone", { headers: identity })).status, 200);
  for (const origin of ["https://elsewhere.example", "null"]) {
    assert.equal((await request("/web/phone", { method: "POST", headers: { ...identity, Origin: origin } })).status, 403);
  }
  assert.equal(DB.prepare("SELECT COUNT(*) AS n FROM web_grants").first().n, 0);
});

test("phone codes work across cookie stores once, retain their owner, and replace only that owner’s previous code", async () => {
  const { DB, request, create, redeem } = fixture();
  const first = await create("alice");
  const other = await create("bob");
  const current = await create("alice");
  assert.equal((await redeem(first)).status, 401);
  assert.equal((await redeem(other)).status, 200);
  const responses = await Promise.all([redeem(current.toLowerCase().replaceAll("-", " ")), redeem(current)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 401]);
  const { token } = await responses.find(r => r.ok).json();
  const headers = { Authorization: "Bearer " + token };
  assert.equal((await request("/api/web-diary", { headers })).status, 200);
  assert.equal(DB.prepare("SELECT COUNT(*) AS n FROM web_grants WHERE owner='alice' AND kind='session'").first().n, 1);
  assert.equal((await request("/api/web-session", { method: "DELETE", headers })).status, 200);
  assert.equal((await request("/api/web-diary", { headers })).status, 401);
});

test("unknown, expired, and malformed phone codes cannot create a session", async () => {
  const { DB, create, redeem } = fixture();
  const expired = await create("alice");
  DB.prepare("UPDATE web_grants SET expires=0").run();
  assert.equal((await redeem(expired)).status, 401);
  assert.equal((await redeem("ABCD-ABCD-ABCD-ABCD")).status, 401);
  assert.equal((await redeem("1234")).status, 400);
  assert.equal(DB.prepare("SELECT COUNT(*) AS n FROM web_grants WHERE kind='session'").first().n, 0);
});
