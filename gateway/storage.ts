import {
  mealSchema,
  goalSchema,
  type Mutation,
  type State,
} from "../lib/diary";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export function apiResult(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}
export function failure(err: unknown) {
  return err instanceof HttpError
    ? apiResult({ error: err.message }, err.status)
    : err instanceof z.ZodError
      ? apiResult(
          { error: "Check the food, portion, and nutrition fields." },
          400,
        )
      : apiResult(
          { error: "Your diary could not be reached. Try again." },
          503,
        );
}
export function createStorage(env: {
  DB?: D1Database;
  SHEET_ENCRYPTION_KEY?: string;
}) {
  function db() {
    if (!env.DB) throw new HttpError(503, "Diary storage is unavailable.");
    return env.DB;
  }
  type Connection = {
    endpoint: string;
    secret: string;
    workbook: string;
    phase: string;
  };
  async function connection(owner: string) {
    return db()
      .prepare(
        "SELECT endpoint, secret, workbook, phase FROM sheet_connections WHERE owner=?",
      )
      .bind(owner)
      .first<Connection>();
  }
  function encode(bytes: ArrayBuffer | Uint8Array) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)));
  }
  async function key() {
    const secret = (env as { SHEET_ENCRYPTION_KEY?: string })
      .SHEET_ENCRYPTION_KEY;
    if (!secret)
      throw new HttpError(503, "The Sheets connection key is unavailable.");
    return crypto.subtle.importKey(
      "raw",
      Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)),
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"],
    );
  }
  async function seal(value: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return (
      encode(iv) +
      "." +
      encode(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv },
          await key(),
          new TextEncoder().encode(value),
        ),
      )
    );
  }
  async function unseal(value: string) {
    const [nonce, cipher] = value
      .split(".")
      .map((s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: nonce },
        await key(),
        cipher,
      ),
    );
  }
  async function bridge(link: Connection, operation: Record<string, unknown>) {
    const token = await unseal(link.secret);
    let payload;
    try {
      let response = await fetch(link.endpoint, {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...operation }),
        signal: AbortSignal.timeout(25000),
      });
      if (response.status === 302 || response.status === 303) {
        const url = new URL(response.headers.get("location") || "");
        if (
          url.protocol !== "https:" ||
          url.hostname !== "script.googleusercontent.com"
        )
          throw Error();
        response = await fetch(url, {
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        });
      }
      if (!response.ok) throw Error();
      payload = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new HttpError(
        503,
        "Google Sheets is unavailable. Check the web app deployment and retry.",
      );
    }
    if (payload.ok !== true)
      throw new HttpError(
        payload.code === "CONFLICT"
          ? 409
          : payload.code === "UNAUTHORIZED"
            ? 403
            : 502,
        payload.code === "CONFLICT"
          ? "This entry changed in Sheets. Refresh your diary before editing."
          : payload.code === "UNAUTHORIZED"
            ? "Google Sheets rejected the pairing key."
            : "Google Sheets could not complete that operation.",
      );
    return payload;
  }
  function readSheet(result: Record<string, unknown>): State {
    const parsed = z
      .object({
        meals: z.array(mealSchema),
        goals: z.array(goalSchema),
        spreadsheetUrl: z
          .string()
          .regex(
            /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+(?:\/|$)/,
          ),
      })
      .safeParse(result);
    if (!parsed.success)
      throw new HttpError(
        502,
        "A sheet row has an invalid value. Check the headers, dates, units, and IDs in your workbook.",
      );
    return {
      meals: parsed.data.meals,
      goals: parsed.data.goals[0] || null,
      sheetUrl: parsed.data.spreadsheetUrl,
    };
  }
  async function privateState(owner: string): Promise<State> {
    const { results } = await db()
      .prepare(
        "SELECT kind,payload FROM diary_records WHERE owner=? ORDER BY updated_at DESC",
      )
      .bind(owner)
      .all<{ kind: string; payload: string }>();
    return {
      meals: results
        .filter((r) => r.kind === "meal")
        .map((r) => mealSchema.parse(JSON.parse(r.payload))),
      goals: results.some((r) => r.kind === "goals")
        ? goalSchema.parse(
            JSON.parse(results.find((r) => r.kind === "goals")!.payload),
          )
        : null,
      sheetUrl: null,
    };
  }
  async function readDiary(owner: string) {
    const link = await connection(owner);
    if (link?.phase === "ready")
      return readSheet(await bridge(link, { action: "read" }));
    return { ...(await privateState(owner)), pairing: !!link };
  }
  async function mutate(owner: string, m: Mutation) {
    const link = await connection(owner);
    if (link?.phase === "copying")
      throw new HttpError(
        409,
        "Finish connecting your workbook in Settings before editing.",
      );
    if (link) {
      await bridge(
        link,
        m.action === "delete"
          ? {
              action: "delete",
              table: "Meals",
              id: m.id,
              expectedUpdatedAt: m.expected,
            }
          : {
              action: "upsert",
              table: m.action === "goals" ? "Goals" : "Meals",
              record: m.record,
              expectedUpdatedAt: m.expected,
            },
      );
      return;
    }
    const id = m.action === "delete" ? m.id : m.record.id;
    const record = m.action === "delete" ? null : JSON.stringify(m.record);
    const result =
      m.action === "delete"
        ? await db()
            .prepare(
              "DELETE FROM diary_records WHERE owner=? AND id=? AND updated_at=? AND NOT EXISTS (SELECT 1 FROM sheet_connections WHERE owner=?)",
            )
            .bind(owner, id, m.expected, owner)
            .run()
        : m.expected === null
          ? await db()
              .prepare(
                "INSERT OR IGNORE INTO diary_records(owner,id,kind,payload,updated_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM sheet_connections WHERE owner=?)",
              )
              .bind(owner, id, m.action, record, m.record.updated_at, owner)
              .run()
          : await db()
              .prepare(
                "UPDATE diary_records SET payload=?, updated_at=? WHERE owner=? AND id=? AND updated_at=? AND NOT EXISTS (SELECT 1 FROM sheet_connections WHERE owner=?)",
              )
              .bind(record, m.record.updated_at, owner, id, m.expected, owner)
              .run();
    if (!result.meta.changes) {
      const current = await db()
        .prepare("SELECT payload FROM diary_records WHERE owner=? AND id=?")
        .bind(owner, id)
        .first<{ payload: string }>();
      if ((current?.payload ?? null) !== record || (await connection(owner)))
        throw new HttpError(
          409,
          "Your diary changed. Refresh before saving again.",
        );
    }
  }
  async function pair(owner: string, input: unknown) {
    let link = await connection(owner);
    if (link?.phase === "ready")
      return { sheetUrl: link.workbook, pending: false };
    if (!link) {
      const { endpoint, token } = z
        .object({
          endpoint: z
            .string()
            .regex(
              /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{10,240}\/exec$/,
            ),
          token: z.string().min(24).max(256),
        })
        .parse(input);
      const candidate = {
        endpoint,
        secret: await seal(token),
        workbook: "",
        phase: "copying",
      };
      const remote = readSheet(await bridge(candidate, { action: "read" }));
      candidate.workbook = remote.sheetUrl!;
      // This reservation freezes the local snapshot. Local mutations check for it in the same SQL statement that changes a record.
      await db()
        .prepare(
          "INSERT OR IGNORE INTO sheet_connections(owner,endpoint,secret,workbook,phase) VALUES(?,?,?,?,?)",
        )
        .bind(owner, endpoint, candidate.secret, candidate.workbook, "copying")
        .run();
      link = await connection(owner);
    } else if (
      input &&
      typeof input === "object" &&
      "endpoint" in input &&
      "token" in input &&
      input.endpoint === link.endpoint &&
      typeof input.token === "string" &&
      input.token.length >= 24 &&
      input.token.length <= 256
    ) {
      const newSecret = await seal(input.token);
      const candidate = { ...link, secret: newSecret };
      await bridge(candidate, { action: "read" });
      await db()
        .prepare(
          "UPDATE sheet_connections SET secret=? WHERE owner=? AND phase='copying'",
        )
        .bind(newSecret, owner)
        .run();
      link = candidate;
    }
    if (!link)
      throw new HttpError(409, "Please retry connecting your workbook.");
    if (link.phase === "ready")
      return { sheetUrl: link.workbook, pending: false };
    const remote = readSheet(await bridge(link, { action: "read" }));
    const local = await privateState(owner);
    const all = [...local.meals, ...(local.goals ? [local.goals] : [])];
    const byId = new Map(
      [...remote.meals, ...(remote.goals ? [remote.goals] : [])].map((r) => [
        r.id,
        r,
      ]),
    );
    const missing = all.filter((row) => {
      const existing = byId.get(row.id);
      if (existing && JSON.stringify(existing) !== JSON.stringify(row))
        throw new HttpError(
          409,
          "A matching ID in the workbook has different values. Reconcile that row before resuming.",
        );
      return !existing;
    });
    // Bounded slices keep long-running diaries under Worker and Apps Script request limits. A retry inspects the sheet first.
    const batch = missing.slice(0, 8);
    for (const row of batch)
      await bridge(link, {
        action: "upsert",
        table: row.id === "daily" ? "Goals" : "Meals",
        record: row,
        expectedUpdatedAt: null,
      });
    if (missing.length > batch.length)
      return {
        pending: true,
        copied: all.length - missing.length + batch.length,
        total: all.length,
      };
    await db()
      .prepare(
        "UPDATE sheet_connections SET phase='ready' WHERE owner=? AND phase='copying'",
      )
      .bind(owner)
      .run();
    return { sheetUrl: link.workbook, pending: false };
  }

  return { readDiary, mutate, pair };
}
