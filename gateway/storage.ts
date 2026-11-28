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
export function createStorage(env: { DB?: D1Database }) {
  function db() {
    if (!env.DB) throw new HttpError(503, "Diary storage is unavailable.");
    return env.DB;
  }

  async function readDiary(owner: string): Promise<State> {
    const { results } = await db()
      .prepare(
        "SELECT kind, payload FROM diary_records WHERE owner=? ORDER BY updated_at DESC",
      )
      .bind(owner)
      .all<{ kind: string; payload: string }>();
    const state: State = { meals: [], goals: null };
    for (const row of results) {
      if (row.kind === "meal") {
        state.meals.push(mealSchema.parse(JSON.parse(row.payload)));
      } else if (row.kind === "goals") {
        state.goals = goalSchema.parse(JSON.parse(row.payload));
      }
    }
    return state;
  }

  async function mutate(owner: string, m: Mutation) {
    const id = m.action === "delete" ? m.id : m.record.id;
    const record = m.action === "delete" ? null : JSON.stringify(m.record);
    const result =
      m.action === "delete"
        ? await db()
            .prepare(
              "DELETE FROM diary_records WHERE owner=? AND id=? AND updated_at=?",
            )
            .bind(owner, id, m.expected)
            .run()
        : m.expected === null
          ? await db()
              .prepare(
                "INSERT OR IGNORE INTO diary_records(owner,id,kind,payload,updated_at) VALUES(?,?,?,?,?)",
              )
              .bind(owner, id, m.action, record, m.record.updated_at)
              .run()
          : await db()
              .prepare(
                "UPDATE diary_records SET payload=?, updated_at=? WHERE owner=? AND id=? AND updated_at=?",
              )
              .bind(record, m.record.updated_at, owner, id, m.expected)
              .run();
    if (!result.meta.changes) {
      const current = await db()
        .prepare("SELECT payload FROM diary_records WHERE owner=? AND id=?")
        .bind(owner, id)
        .first<{ payload: string }>();
      if ((current?.payload ?? null) !== record)
        throw new HttpError(
          409,
          "Your diary changed. Refresh before saving again.",
        );
    }
  }
  return { readDiary, mutate };
}
