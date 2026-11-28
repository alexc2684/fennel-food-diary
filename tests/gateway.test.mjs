import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { tsImport } from "tsx/esm/api";
const { default: worker } = await tsImport(
  "../gateway/worker.ts",
  import.meta.url,
);
const { localDatabase } = await tsImport(
  "../scripts/local-db.ts",
  import.meta.url,
);
test("one-time login, private user records, expiry, and sign-out", async () => {
  const env = {
    DB: localDatabase(":memory:"),
    FENNEL_WEB_ORIGIN: "https://fennel.example",
    SHEET_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  };
  const base = "https://diary.example.chatgpt.site";
  const request = (path, init = {}) =>
    worker.fetch(new Request(base + path, init), env);
  const exchange = (code, verifier) =>
    request("/api/web-session", {
      method: "POST",
      body: JSON.stringify({ action: "exchange", code, verifier }),
    });
  async function login(owner) {
    const verifier = randomBytes(32).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const path = "/web/authorize?challenge=" + challenge;
    assert.equal((await request(path)).status, 401);
    const res = await request(path, {
      headers: { "oai-authenticated-user-id": owner },
    });
    const target = new URL(res.headers.get("location"));
    assert.equal(target.origin, env.FENNEL_WEB_ORIGIN);
    const code = target.searchParams.get("code");
    assert.equal(
      (await exchange(code, randomBytes(32).toString("base64url"))).status,
      401,
    );
    const session = await (await exchange(code, verifier)).json();
    assert.equal((await exchange(code, verifier)).status, 401);
    assert.ok(session.token);
    return { Authorization: "Bearer " + session.token };
  }
  const one = await login("test-a");
  const two = await login("test-b");
  const meal = {
    id: randomUUID(),
    date: "2026-05-12",
    meal: "Lunch",
    name: "Example",
    portion: "1 serving",
    servings: 1,
    calories: 200,
    protein_g: 10,
    carbs_g: 22,
    fat_g: 8,
    source: "Manual entry",
    source_url: "",
    barcode: "",
    entry_method: "manual",
    updated_at: new Date().toISOString(),
  };
  assert.equal(
    (
      await request("/api/web-diary", {
        method: "POST",
        headers: one,
        body: JSON.stringify({ action: "meal", record: meal, expected: null }),
      })
    ).status,
    200,
  );
  assert.deepEqual(
    (await (await request("/api/web-diary", { headers: one })).json()).meals,
    [meal],
  );
  assert.deepEqual(
    (await (await request("/api/web-diary", { headers: two })).json()).meals,
    [],
  );
  assert.equal(
    (await request("/api/web-session", { headers: one, method: "DELETE" }))
      .status,
    200,
  );
  assert.equal((await request("/api/web-diary", { headers: one })).status, 401);
  env.DB.prepare("UPDATE web_grants SET expires=0").run();
  assert.equal((await request("/api/web-diary", { headers: two })).status, 401);
});
