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
const { createStorage } = await tsImport("../gateway/storage.ts", import.meta.url);

test("an interrupted legacy pairing cannot block database reads or saves", async () => {
  const DB = localDatabase(":memory:");
  DB.prepare("INSERT INTO sheet_connections(owner,endpoint,secret,workbook,phase) VALUES(?,?,?,?,?)")
    .bind("owner", "", "", "", "copying").run();
  const initial = {
    id: "daily", calories: 1800, protein_g: 110, carbs_g: 220, fat_g: 60,
    updated_at: "2026-05-12T12:00:00.000Z",
  };
  DB.prepare("INSERT INTO diary_records(owner,id,kind,payload,updated_at) VALUES(?,?,?,?,?)")
    .bind("owner", initial.id, "goals", JSON.stringify(initial), initial.updated_at).run();
  const diary = createStorage({ DB });
  assert.deepEqual(await diary.readDiary("owner"), { meals: [], goals: initial });
  const revised = { ...initial, calories: 1950, updated_at: "2026-05-13T12:00:00.000Z" };
  await diary.mutate("owner", { action: "goals", expected: initial.updated_at, record: revised });
  assert.deepEqual((await diary.readDiary("owner")).goals, revised);
});

test("one-time login, private user records, expiry, and sign-out", async () => {
  const env = {
    DB: localDatabase(":memory:"),
    FENNEL_WEB_ORIGIN: "https://fennel.example",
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
  // A second device and the native Site storage API open the same owner's diary.
  const secondDevice = await login("test-a");
  const siteDiary = createStorage(env);
  const goals = {
    id: "daily", calories: 1800, protein_g: 110, carbs_g: 220, fat_g: 60,
    updated_at: "2026-05-12T12:00:00.000Z",
  };
  await siteDiary.mutate("test-a", { action: "goals", expected: null, record: goals });
  assert.deepEqual(
    await (await request("/api/web-diary", { headers: secondDevice })).json(),
    { meals: [meal], goals },
  );
  const edit = { ...meal, servings: 2, calories: 400, updated_at: "2026-05-13T12:00:00.000Z" };
  const change = (headers, mutation) =>
    request("/api/web-diary", { method: "POST", headers, body: JSON.stringify(mutation) });
  const update = { action: "meal", expected: meal.updated_at, record: edit };
  assert.equal((await change(secondDevice, update)).status, 200);
  assert.equal((await change(secondDevice, update)).status, 200);
  assert.deepEqual(await siteDiary.readDiary("test-a"), { meals: [edit], goals });
  assert.equal((await change(one, { ...update, record: { ...edit, name: "Stale edit" } })).status, 409);
  assert.equal((await change(two, update)).status, 409);
  const deletion = { action: "delete", id: edit.id, expected: edit.updated_at };
  assert.equal((await change(secondDevice, deletion)).status, 200);
  assert.equal((await change(secondDevice, deletion)).status, 200);
  assert.deepEqual(await siteDiary.readDiary("test-a"), { meals: [], goals });
  assert.deepEqual(await siteDiary.readDiary("test-b"), { meals: [], goals: null });
  assert.equal(
    (await request("/api/web-session", { headers: one, method: "DELETE" }))
      .status,
    200,
  );
  assert.equal((await request("/api/web-diary", { headers: one })).status, 401);
  env.DB.prepare("UPDATE web_grants SET expires=0").run();
  assert.equal((await request("/api/web-diary", { headers: two })).status, 401);
});
