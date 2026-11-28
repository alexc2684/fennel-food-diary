"use client";
import { useState, useEffect, type FormEvent } from "react";
import {
  Target,
  Database,
  Download,
  Share,
  LogOut,
  CalendarDays,
  BarChart3,
  Flame,
} from "lucide-react";
import {
  initialGoals,
  totals,
  num,
  shiftDay,
  type State,
  type Goals,
} from "@/lib/diary";
import { Modal, errorText } from "./shared";
export function GoalsView({
  goals,
  save,
}: {
  goals: Goals | null;
  save: (g: Goals) => Promise<void>;
}) {
  const [data, setData] = useState({ ...initialGoals, ...goals }),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  useEffect(() => {
    setData({ ...initialGoals, ...goals });
  }, [goals]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await save({
        ...data,
        id: "daily",
        updated_at: new Date().toISOString(),
      });
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card goals-card">
      <span className="capture-icon mint">
        <Target size={24} />
      </span>
      <h2>Daily targets</h2>
      <p>
        Set the energy and macro targets shown in your diary.{" "}
        {goals
          ? "You can adjust them any time."
          : "These starting values are editable."}
      </p>
      <form onSubmit={submit}>
        <div className="fields-2">
          {(
            [
              ["calories", "Calories", "kcal"],
              ["protein_g", "Protein", "g"],
              ["carbs_g", "Carbohydrates", "g"],
              ["fat_g", "Fat", "g"],
            ] as const
          ).map(([key, label, unit]) => (
            <label key={key}>
              {label}
              <span className="unit-input">
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min="0.1"
                  max="100000"
                  step="0.1"
                  value={data[key] || ""}
                  onChange={(e) =>
                    setData({ ...data, [key]: Number(e.target.value) })
                  }
                />
                <span>{unit}</span>
              </span>
            </label>
          ))}
        </div>
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Saving…" : "Save daily goals"}
        </button>
      </form>
    </section>
  );
}
export function Trends({ state, today }: { state: State; today: string }) {
  const [count, setCount] = useState(7);
  const days = Array.from({ length: count }, (_, i) =>
    shiftDay(today, i - count + 1),
  );
  const points = days.map((date) => {
    const entries = state.meals.filter((m) => m.date === date);
    return { date, entries: entries.length, ...totals(entries) };
  });
  const logged = points.filter((p) => p.entries);
  const avg = (key: "calories" | "protein_g" | "carbs_g" | "fat_g") =>
    logged.length ? logged.reduce((s, p) => s + p[key], 0) / logged.length : 0;
  const target = (state.goals || initialGoals).calories;
  const max = Math.max(1, target, ...points.map((p) => p.calories));
  const [picked, select] = useState(today);
  const pt = points.find((p) => p.date === picked) || points[points.length - 1];
  return (
    <div className="trends">
      <div className="section-heading">
        <h2>Nutrition overview</h2>
        <div className="segments">
          {[7, 30].map((n) => (
            <button
              key={n}
              aria-pressed={count === n}
              onClick={() => setCount(n)}
            >
              {n} days
            </button>
          ))}
        </div>
      </div>
      <div className="trend-stats">
        <div className="card">
          <Flame />
          <span>Average daily energy</span>
          <strong>
            {logged.length ? num(avg("calories")) : "—"} <small>kcal</small>
          </strong>
        </div>
        <div className="card">
          <CalendarDays />
          <span>Days logged</span>
          <strong>
            {logged.length} <small>/ {count}</small>
          </strong>
        </div>
        <div className="card">
          <BarChart3 />
          <span>Average daily protein</span>
          <strong>
            {logged.length ? num(avg("protein_g")) : "—"} <small>g</small>
          </strong>
        </div>
      </div>
      <section className="card chart-card">
        <h2>Daily energy</h2>
        <p>
          Daily totals against your current goal of {num(target)} kcal. Averages
          use days with entries.
        </p>
        <div className="chart" aria-label="Daily calories">
          <div
            className="goal-line"
            style={{ bottom: `${(target / max) * 100}%` }}
          />
          <div className="bars">
            {points.map((p) => (
              <button
                key={p.date}
                title={`${p.date} · ${p.entries ? num(p.calories) + " kcal" : "No entries"}`}
                aria-label={`${p.date}, ${p.entries ? num(p.calories) + " calories" : "no entries"}`}
                className={p.date === pt.date ? "chosen" : ""}
                onClick={() => select(p.date)}
              >
                <i style={{ height: `${(p.calories / max) * 100}%` }} />
              </button>
            ))}
          </div>
        </div>
        <div className="axis">
          <span>{days[0]}</span>
          <span>{today}</span>
        </div>
        <div className="chart-read">
          <b>
            {new Date(pt.date + "T12:00:00").toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}
          </b>
          <span>
            {pt.entries
              ? `${num(pt.calories)} kcal · ${num(pt.protein_g)} g protein · ${num(pt.carbs_g)} g carbs · ${num(pt.fat_g)} g fat`
              : "No food logged"}
          </span>
        </div>
      </section>
    </div>
  );
}
export function Settings({
  state,
  signedIn,
  name,
  close,
  canExport,
}: {
  state: State;
  signedIn: boolean;
  name: string;
  close: () => void;
  canExport: boolean;
}) {
  function download() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            schema_version: 1,
            meal_nutrients: "totals for the logged servings",
            ...state,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fennel-diary.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  return (
    <Modal title="Settings" close={close}>
      <div className="settings-block">
        <Database size={22} />
        <div>
          <h3>Diary storage</h3>
          <p>
            Meals and goals are saved to your private Fennel database. Open
            Fennel with the same ChatGPT account on any device to see your diary.
          </p>
        </div>
      </div>
      <div className="settings-block">
        <Download size={21} />
        <div>
          <h3>Agent export</h3>
          <p>
            Download meals and goals as JSON with stable IDs, units, sources,
            and timestamps.
          </p>
          <button
            className="text-action"
            disabled={!canExport}
            onClick={download}
          >
            Download JSON
          </button>
        </div>
      </div>
      <div className="settings-block">
        <Share size={21} />
        <div>
          <h3>Install on iPhone</h3>
          <p>
            In Safari, tap Share, then Add to Home Screen. Turn on Open as Web
            App if shown.
          </p>
        </div>
      </div>
      <div className="settings-block">
        <LogOut size={20} />
        <div>
          <h3>{signedIn ? name || "ChatGPT account" : "Account"}</h3>
          {signedIn ? (
            <form action="/signout-with-chatgpt" method="post">
              <button className="text-action" type="submit">
                Sign out
              </button>
            </form>
          ) : (
            <a className="text-action" href="/signin-with-chatgpt">
              Sign in with ChatGPT
            </a>
          )}
        </div>
      </div>
    </Modal>
  );
}
