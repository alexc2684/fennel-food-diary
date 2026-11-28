import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";

class Statement {
  constructor(
    readonly db: DatabaseSync,
    readonly sql: string,
    readonly params: SQLInputValue[] = [],
  ) {}
  bind(...params: SQLInputValue[]) {
    return new Statement(this.db, this.sql, params);
  }
  first() {
    return this.db.prepare(this.sql).get(...this.params) ?? null;
  }
  all() {
    return { results: this.db.prepare(this.sql).all(...this.params) };
  }
  run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    return { meta: { changes: Number(info.changes) } };
  }
}
/** Local SQLite adapter implementing the subset of D1 used by the diary. */
export function localDatabase(file: string) {
  const sqlite = new DatabaseSync(file);
  sqlite.exec(
    "CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)",
  );
  const folder = new URL("../gateway/migrations/", import.meta.url);
  for (const name of readdirSync(folder)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    if (
      sqlite.prepare("SELECT name FROM local_migrations WHERE name=?").get(name)
    )
      continue;
    sqlite.exec("BEGIN");
    try {
      sqlite.exec(readFileSync(new URL(name, folder), "utf8"));
      sqlite.prepare("INSERT INTO local_migrations VALUES(?)").run(name);
      sqlite.exec("COMMIT");
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  }
  return {
    prepare: (sql: string) => new Statement(sqlite, sql),
    batch: (statements: Statement[]) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((s) => s.run());
        sqlite.exec("COMMIT");
        return results;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
