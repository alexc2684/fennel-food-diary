"use client";
import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  Flame,
  Target,
  Pencil,
  Check,
} from "lucide-react";
import {
  dayKey,
  shiftDay,
  mealTypes,
  totals,
  num,
  emptyState,
  initialGoals,
  type Entry,
  type Goals,
  type MealType,
  type State,
  type Mutation,
} from "@/lib/diary";
import {
  captures,
  MealIcon,
  navItems,
  call,
  errorText,
  type View,
  type Mode,
} from "./shared";
import { LogFood } from "./LogFood";
import { GoalsView, Trends, Settings } from "./Views";
const nutrients = [
  ["protein_g", "Protein", "sage"],
  ["carbs_g", "Carbs", "gold"],
  ["fat_g", "Fat", "coral"],
] as const;
export default function Diary({
  signedIn,
  name,
  initialDay,
}: {
  signedIn: boolean;
  name: string;
  initialDay: string;
}) {
  const [state, setState] = useState<State>(emptyState),
    [loaded, setLoaded] = useState(!signedIn),
    [error, setError] = useState("");
  const [view, setView] = useState<View>("Diary"),
    [day, setDay] = useState(initialDay),
    [today, setToday] = useState(initialDay),
    [log, setLog] = useState<{
      mode: Mode;
      meal: MealType;
      entry?: Entry;
    } | null>(null),
    [settings, setSettings] = useState(false),
    [toast, setToast] = useState("");
  const seq = useRef(0);
  const date = new Date(day + "T12:00:00");
  const rows = state.meals.filter((r) => r.date === day);
  const goals = state.goals || initialGoals;
  const sum = totals(rows);
  const remaining = goals.calories - sum.calories;
  async function refresh() {
    const id = ++seq.current;
    try {
      const data = await call<State>("/api/diary");
      if (id === seq.current) {
        setState(data);
        setError("");
        setLoaded(true);
      }
    } catch (e) {
      if (id === seq.current) setError(errorText(e));
    }
  }
  useEffect(() => {
    setDay(dayKey());
    setToday(dayKey());
    if (signedIn) void refresh();
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, [signedIn]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(""), 2800);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    let activeDay = dayKey();
    const sync = () => {
      if (document.visibilityState !== "visible") return;
      const current = dayKey();
      if (current !== activeDay) {
        const old = activeDay;
        activeDay = current;
        setToday(current);
        setDay((viewed) => (viewed === old ? current : viewed));
      }
      if (signedIn) void refresh();
    };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [signedIn]);
  function openLog(mode: Mode = "search", meal?: MealType, entry?: Entry) {
    if (!signedIn) {
      window.location.assign("/signin-with-chatgpt?return_to=%2F");
      return;
    }
    if (!loaded) {
      setError("Load your diary before adding food.");
      return;
    }
    const hour = new Date().getHours();
    setLog({
      mode,
      meal:
        meal ||
        (hour < 11
          ? "Breakfast"
          : hour < 16
            ? "Lunch"
            : hour < 21
              ? "Dinner"
              : "Snacks"),
      entry,
    });
  }
  async function save(m: Mutation) {
    await call("/api/diary", m);
    ++seq.current;
    setState((prev) =>
      m.action === "goals"
        ? { ...prev, goals: m.record }
        : m.action === "delete"
          ? { ...prev, meals: prev.meals.filter((r) => r.id !== m.id) }
          : {
              ...prev,
              meals: [
                m.record,
                ...prev.meals.filter((r) => r.id !== m.record.id),
              ],
            },
    );
  }
  function navigate(v: View) {
    setView(v);
    window.scrollTo(0, 0);
  }
  const dateLabel = date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const percent = Math.max(
    0,
    Math.min(100, (sum.calories / goals.calories) * 100),
  );
  const changeDay = (
    <div className="day-step">
      <button
        aria-label="Previous day"
        onClick={() => setDay(shiftDay(day, -1))}
      >
        <ChevronLeft size={17} />
      </button>
      <label className="date-control">
        <CalendarDays size={16} />
        {day === today
          ? "Today"
          : date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            })}
        <input
          type="date"
          value={day}
          max={today}
          aria-label="Diary date"
          onChange={(e) => {
            if (e.target.value && e.target.value <= today)
              setDay(e.target.value);
          }}
        />
      </label>
      <button
        aria-label="Next day"
        disabled={day >= today}
        onClick={() => setDay(shiftDay(day, 1))}
      >
        <ChevronRight size={17} />
      </button>
    </div>
  );
  return (
    <>
      <header className="topbar">
        <div className="top-inner">
          <button
            className="wordmark"
            onClick={() => navigate("Diary")}
            aria-label="Fennel diary"
          >
            <img src="/icon-180.png" alt="" />
            Fennel<span>.</span>
          </button>
          <nav aria-label="Main" className="main-nav">
            {navItems.map(({ label, icon: Icon }) => (
              <button
                key={label}
                aria-current={view === label ? "page" : undefined}
                onClick={() => navigate(label)}
              >
                <Icon size={17} />
                {label}
              </button>
            ))}
          </nav>
          <button
            className="account"
            aria-label="Settings and account"
            onClick={() => setSettings(true)}
          >
            <Settings2 size={19} />
            <span>Settings</span>
          </button>
        </div>
      </header>
      <main className="page">
        <div className="heading">
          <div>
            <div className="dateline">
              <span className="dot" />
              {view === "Diary"
                ? dateLabel
                : view === "Goals"
                  ? "Personal preferences"
                  : "Nutrition history"}
            </div>
            <h1>
              {view === "Diary"
                ? "Food diary"
                : view === "Goals"
                  ? "Your goals"
                  : "Your trends"}
              <span>.</span>
            </h1>
          </div>
          {view === "Diary" ? (
            <button className="primary log-main" onClick={() => openLog()}>
              <Plus size={20} />
              Log food
            </button>
          ) : null}
        </div>
        {error && (
          <div className="error" role="alert">
            {error} <button onClick={refresh}>Refresh diary</button>
          </div>
        )}
        {signedIn && !loaded && !error && (
          <div className="loading" role="status">
            Loading your diary…
          </div>
        )}
        {view === "Diary" && (
          <>
            <div className="overview-grid">
              <section className="cal-card">
                <img src="/art/salmon-bowl.webp" className="hero-food" alt="" />
                <div className="cal-copy">
                  <div className="card-overline">
                    <Flame size={17} />
                    Daily energy
                  </div>
                  <div className="hero-number">
                    {!loaded ? "…" : num(sum.calories)} <span>kcal</span>
                  </div>
                  <p>of {num(goals.calories)} kcal goal</p>
                  <div className="hero-track">
                    <i style={{ width: percent + "%" }} />
                  </div>
                  <div className="remaining">
                    {num(Math.abs(remaining))} kcal{" "}
                    {remaining < 0 ? "above goal" : "remaining"}
                  </div>
                </div>
              </section>
              <section className="macro-card card">
                <div className="card-title">
                  <h2>Macro balance</h2>
                  <button
                    className="circle-plain"
                    onClick={() => navigate("Goals")}
                    aria-label="Edit macro goals"
                  >
                    <SlidersIcon />
                  </button>
                </div>
                <div className="macro-rows">
                  {nutrients.map(([key, label, color]) => (
                    <div key={key} className={"macro " + color}>
                      <div>
                        <span>
                          <i />
                          {label}
                        </span>
                        <b>
                          {num(sum[key])}
                          <small> / {num(goals[key])} g</small>
                        </b>
                      </div>
                      <div className="track">
                        <i
                          style={{
                            width:
                              Math.min(100, (100 * sum[key]) / goals[key]) +
                              "%",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
            <div className="lower-grid">
              <section>
                <div className="section-heading">
                  <h2>Meal journal</h2>
                  {changeDay}
                </div>
                <div className="meal-list">
                  {mealTypes.map((meal) => {
                    const entries = rows.filter((r) => r.meal === meal);
                    return (
                      <section className="meal-row" key={meal}>
                        <div className="meal-top">
                          <MealIcon meal={meal} />
                          <div className="meal-name">
                            <h3>{meal}</h3>
                            <span>
                              {entries.length
                                ? `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`
                                : "No food logged"}
                            </span>
                          </div>
                          <strong>
                            {num(totals(entries).calories)} <small>kcal</small>
                          </strong>
                          <button
                            aria-label={"Add food to " + meal}
                            className="add-icon"
                            onClick={() => openLog("search", meal)}
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                        {entries.map((entry) => (
                          <button
                            className="food-line"
                            key={entry.id}
                            onClick={() => openLog("manual", meal, entry)}
                          >
                            <span>
                              <b>{entry.name}</b>
                              <small>
                                {entry.servings} × {entry.portion}
                              </small>
                            </span>
                            <span>
                              {num(entry.calories)} kcal <Pencil size={13} />
                            </span>
                          </button>
                        ))}
                      </section>
                    );
                  })}
                </div>
              </section>
              <aside>
                <div className="section-heading">
                  <h2>Quick capture</h2>
                </div>
                <div className="capture-card card">
                  {captures.map(({ id, title, desc, icon: Icon, css }) => (
                    <button
                      key={id}
                      className="capture-row"
                      onClick={() => openLog(id)}
                    >
                      <span className={"capture-icon " + css}>
                        <Icon size={20} strokeWidth={1.7} />
                      </span>
                      <span className="capture-text">
                        <b>{title}</b>
                        <small>{desc}</small>
                      </span>
                      <ChevronRight size={17} />
                    </button>
                  ))}
                </div>
              </aside>
            </div>
          </>
        )}
        {view === "Trends" && <Trends state={state} today={today} />}
        {view === "Goals" && (
          <GoalsView
            goals={state.goals}
            save={async (record: Goals) => {
              if (!signedIn) {
                window.location.assign("/signin-with-chatgpt?return_to=%2F");
                return;
              }
              await save({
                action: "goals",
                record,
                expected: state.goals?.updated_at || null,
              });
              setToast("Daily goals saved");
            }}
          />
        )}
      </main>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navItems.map(({ label, icon: Icon }) => (
          <button
            key={label}
            aria-current={view === label ? "page" : undefined}
            onClick={() => navigate(label)}
          >
            <Icon size={21} />
            {label}
          </button>
        ))}
      </nav>
      {log && (
        <LogFood
          initial={log}
          date={day}
          history={state.meals}
          save={save}
          close={() => setLog(null)}
          done={(s) => {
            setLog(null);
            setToast(s);
          }}
        />
      )}
      {settings && (
        <Settings
          state={state}
          signedIn={signedIn}
          name={name}
          close={() => setSettings(false)}
          onConnected={async () => {
            await refresh();
            setToast("Google Sheets connected");
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
    </>
  );
}
function SlidersIcon() {
  return <Target size={18} strokeWidth={1.65} />;
}
