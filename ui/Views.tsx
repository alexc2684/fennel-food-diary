"use client";
import { useState, useEffect, type FormEvent } from "react";
import {
  Target,
  ChevronRight,
  FileSpreadsheet,
  Download,
  ExternalLink,
  Share,
  LogOut,
  Check,
  Clipboard,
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
import { call, Modal, errorText } from "./shared";
const workbook = "/api/workbook";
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
  onConnected,
}: {
  state: State;
  signedIn: boolean;
  name: string;
  close: () => void;
  onConnected: () => Promise<void>;
}) {
  const [show, setShow] = useState(false),
    [endpoint, setEndpoint] = useState(""),
    [token, setToken] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [copied, setCopied] = useState(false),
    [status, setStatus] = useState("");
  async function connect(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      type PairResult = { pending: boolean; copied?: number; total?: number };
      let result = await call<PairResult>(
        "/api/connection",
        endpoint.trim() && token.trim()
          ? { endpoint: endpoint.trim(), token: token.trim() }
          : { resume: true },
      );
      while (result.pending) {
        setStatus(`Copied ${result.copied} of ${result.total} records…`);
        result = await call<PairResult>("/api/connection", { resume: true });
      }
      setToken("");
      setStatus("");
      await onConnected();
      setShow(false);
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      const r = await fetch("/fennel-sheets.txt");
      if (!r.ok) throw Error();
      const script = await r.text();
      await navigator.clipboard.writeText(script);
      setCopied(true);
    } catch {
      setMsg("Open the script link and copy the code.");
    }
  }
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
    <Modal
      title="Settings"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="settings-block">
        <FileSpreadsheet size={22} />
        <div>
          <h3>Google Sheets</h3>
          <p>
            {state.sheetUrl
              ? "Meals and goals are saved directly to your workbook."
              : "Your diary is saved privately in Fennel. Connect your workbook to use Google Sheets as its backend."}
          </p>
          {state.pairing && (
            <button
              disabled={busy}
              className="primary"
              onClick={() => connect()}
            >
              {busy ? "Connecting…" : "Finish connecting"}
            </button>
          )}
          {state.sheetUrl ? (
            <a
              className="text-action"
              href={state.sheetUrl}
              target="_blank"
              rel="noreferrer"
            >
              Open workbook <ExternalLink size={14} />
            </a>
          ) : (
            <button className="text-action" onClick={() => setShow(!show)}>
              {show ? "Hide setup" : "Connect workbook"}{" "}
              <ChevronRight size={15} />
            </button>
          )}
        </div>
      </div>
      {show && (
        <div className="setup">
          <ol>
            <li>
              Open{" "}
              <a href={workbook} target="_blank" rel="noreferrer">
                your Fennel workbook
              </a>{" "}
              on a computer. Under <b>Extensions → Apps Script</b>, replace the
              editor contents with the Fennel script and save.
            </li>
          </ol>
          <div className="inline-actions">
            <button className="secondary" onClick={copy}>
              {copied ? <Check size={15} /> : <Clipboard size={15} />}{" "}
              {copied ? "Copied" : "Copy script"}
            </button>
            <a href="/fennel-sheets.txt" target="_blank" rel="noreferrer">
              View script
            </a>
          </div>
          <ol start={2}>
            <li>
              Reload the workbook, then choose{" "}
              <b>Fennel → Show connection key</b>.
            </li>
            <li>
              In Apps Script, select <b>Deploy → New deployment → Web app</b>.
              Choose <b>Execute as me</b> and access <b>Anyone</b>. The script
              requires the pairing key for every read and write.
            </li>
          </ol>
          <form onSubmit={connect}>
            <label>
              Web app URL
              <input
                type="url"
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={endpoint}
                placeholder="https://script.google.com/macros/s/…/exec"
                onChange={(e) => setEndpoint(e.target.value)}
              />
            </label>
            <label>
              Connection key
              <input
                type="password"
                autoComplete="off"
                required
                minLength={24}
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            <p>
              Your existing Fennel entries will be copied into this workbook.
            </p>
            <button disabled={busy || !signedIn} className="primary">
              {busy ? "Connecting…" : "Connect and sync"}
            </button>
          </form>
        </div>
      )}
      {status && <p role="status">{status}</p>}
      {msg && (
        <div className="error" role="alert">
          {msg}
        </div>
      )}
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
            disabled={!signedIn}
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
