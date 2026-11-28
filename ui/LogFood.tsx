"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Search,
  Mic,
  Camera,
  SquarePen,
  Plus,
  Check,
  Trash2,
  ChevronLeft,
  ChevronRight,
  StopCircle,
  ImagePlus,
  ExternalLink,
  LoaderCircle,
} from "lucide-react";
import {
  mealTypes,
  num,
  type Entry,
  type MealType,
  type Method,
  type Mutation,
} from "@/lib/diary";
import {
  searchLocalFoods,
  scaleFood,
  type FoodResult,
  type FoodSearch,
} from "@/lib/foods";
import { productCode, sameProduct } from "@/lib/barcode";
import { BarcodeScanner } from "./BarcodeScanner";
import { LabelReader } from "./LabelReader";
import { estimateDescription } from "@/lib/food-description";
import { classifyPhoto, transcribeAudio } from "@/lib/media";
import { Modal, errorText, call, type Mode } from "./shared";

type Draft = {
  id: string;
  food: FoodResult;
  servings: number;
  method: Method;
  assumption?: string;
  edited?: boolean;
};
const modes = [
  { id: "search", label: "Search", icon: Search },
  { id: "voice", label: "Voice", icon: Mic },
  { id: "photo", label: "Photo", icon: Camera },
  { id: "manual", label: "Manual", icon: SquarePen },
] as const;
function newDraft(food: FoodResult, method: Method, servings = 1): Draft {
  return { id: crypto.randomUUID(), food, servings, method };
}
function priorFood(e: Entry): FoodResult {
  return {
    id: e.id,
    name: e.name,
    brand: "",
    portion: e.portion,
    source: e.source,
    sourceUrl: e.source_url,
    barcode: e.barcode,
    calories: e.calories / e.servings,
    protein: e.protein_g / e.servings,
    carbs: e.carbs_g / e.servings,
    fat: e.fat_g / e.servings,
  };
}
function blank(barcode?: string): Draft {
  return newDraft(
    {
      id: "manual",
      name: "",
      brand: "",
      portion: "",
      barcode,
      calories: NaN,
      protein: NaN,
      carbs: NaN,
      fat: NaN,
      source: "Manual entry",
      sourceUrl: "",
    },
    "manual",
  );
}
function recentFoods(history: Entry[]) {
  const unique = new Map<string, Entry>();
  for (const e of [...history].sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  )) {
    const key = e.barcode
      ? "barcode-" + e.barcode.padStart(14, "0")
      : e.name.toLowerCase();
    if (!unique.has(key)) unique.set(key, e);
  }
  return [...unique.values()].slice(0, 7);
}
export function LogFood({
  initial,
  date,
  history,
  save,
  close,
  done,
}: {
  initial: { mode: Mode; meal: MealType; entry?: Entry };
  date: string;
  history: Entry[];
  save: (m: Mutation) => Promise<void>;
  close: () => void;
  done: (s: string) => void;
}) {
  const existing = initial.entry;
  const [mode, setMode] = useState<Mode>(initial.mode),
    [meal, setMeal] = useState<MealType>(initial.meal),
    [query, setQuery] = useState(""),
    [result, setResult] = useState<FoodSearch | null>(null),
    [searched, setSearched] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    existing
      ? [
          {
            ...newDraft(
              priorFood(existing),
              existing.entry_method,
              existing.servings,
            ),
            id: existing.id,
          },
        ]
      : initial.mode === "manual"
        ? [blank()]
        : [],
  );
  const [text, setText] = useState(""),
    [spoken, setSpoken] = useState(false),
    [unmatched, setUnmatched] = useState<string[]>([]),
    [photoOptions, setPhotoOptions] = useState<
      Awaited<ReturnType<typeof classifyPhoto>>
    >([]),
    [photoUrl, setPhotoUrl] = useState("");
  const [busy, setBusy] = useState(false),
    [saving, setSaving] = useState(false),
    [recording, setRecording] = useState(false),
    [progress, setProgress] = useState(""),
    [err, setErr] = useState(""),
    [confirmDelete, setConfirmDelete] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    alive = useRef(true),
    job = useRef(0),
    saveRecords = useRef(new Map<string, Entry>()),
    savedCount = useRef(0);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      job.current++;
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(
    () => () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    },
    [photoUrl],
  );
  function changeMode(value: Mode) {
    job.current++;
    setMode(value);
    setErr("");
    setProgress("");
    setBusy(false);
    setUnmatched([]);
    setDrafts(value === "manual" ? [blank(productCode(query))] : []);
  }
  function choose(food: FoodResult, method: Method, servings = 1) {
    setErr("");
    setDrafts([newDraft(food, method, servings)]);
  }
  async function search(e: FormEvent) {
    e.preventDefault();
    await lookup(query);
  }
  async function lookup(raw: string) {
    const q = raw.trim();
    if (q.length < 2) return;
    const code = productCode(q);
    const id = ++job.current;
    setQuery(q);
    setSearched(true);
    setResult({ items: searchLocalFoods(q) });
    setErr("");
    // A saved package is reusable offline, including manually transcribed labels.
    const saved =
      code &&
      [...history]
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .find((row) => sameProduct(code, row.barcode));
    if (saved) {
      setBusy(false);
      choose(priorFood(saved), "recent", saved.servings);
      return;
    }
    setBusy(true);
    try {
      const r = await call<FoodSearch>(
        "/api/foods?q=" + encodeURIComponent(code ?? q),
      );
      if (job.current !== id) return;
      if (code) {
        const exact = r.items.find((food) =>
          sameProduct(food.barcode ?? "", code),
        );
        if (exact) {
          choose(exact, "search");
          return;
        }
        setResult({ items: [], warning: r.warning });
      } else setResult(r);
    } catch (e) {
      if (job.current === id) setErr(errorText(e));
    } finally {
      if (job.current === id) setBusy(false);
    }
  }
  async function describe() {
    setBusy(true);
    setErr("");
    setUnmatched([]);
    try {
      const r = await estimateDescription(text, history);
      if (!alive.current) return;
      setUnmatched(r.unmatched);
      setDrafts(
        r.items.map((item) => ({
          ...newDraft(
            item.food,
            spoken ? "voice" : "description",
            item.servings,
          ),
          assumption: item.assumption,
        })),
      );
      if (!r.items.length && !r.unmatched.length)
        setErr("Describe a food and portion to estimate.");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function startRecording() {
    setErr("");
    setBusy(true);
    setProgress("Opening microphone…");
    try {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      )
        throw Error(
          "This browser cannot record audio. Use keyboard dictation in the description field.",
        );
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      let rec: MediaRecorder;
      try {
        const supported = [
          "audio/mp4",
          "audio/webm;codecs=opus",
          "audio/webm",
        ].find((t) => MediaRecorder.isTypeSupported(t));
        rec = new MediaRecorder(
          stream,
          supported ? { mimeType: supported } : undefined,
        );
      } catch (e) {
        stream.getTracks().forEach((t) => t.stop());
        throw e;
      }
      recorder.current = rec;
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) clearTimeout(timer.current);
        if (!alive.current) return;
        setRecording(false);
        setBusy(true);
        setProgress("Transcribing…");
        try {
          const s = await transcribeAudio(
            new Blob(chunks, { type: rec.mimeType }),
            setProgress,
          );
          if (alive.current) {
            setText(s);
            setSpoken(true);
          }
        } catch (e) {
          if (alive.current) setErr(errorText(e));
        } finally {
          if (alive.current) {
            setBusy(false);
            setProgress("");
          }
        }
      };
      rec.start();
      setRecording(true);
      setProgress("");
      timer.current = setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 110000);
    } catch (e) {
      setErr(errorText(e));
      setProgress("");
    } finally {
      setBusy(false);
    }
  }
  async function photo(file?: File) {
    if (!file) return;
    setPhotoUrl(URL.createObjectURL(file));
    setPhotoOptions([]);
    setErr("");
    setBusy(true);
    const id = ++job.current;
    try {
      const list = await classifyPhoto(file, (msg) => {
        if (job.current === id) setProgress(msg);
      });
      if (job.current === id) setPhotoOptions(list);
    } catch (e) {
      if (job.current === id) setErr(errorText(e));
    } finally {
      if (job.current === id) {
        setBusy(false);
        setProgress("");
      }
    }
  }
  function update(i: number, value: Partial<Draft>) {
    setDrafts((items) =>
      items.map((d, n) => (i === n ? { ...d, ...value } : d)),
    );
    saveRecords.current.delete(drafts[i].id);
  }
  function setFood(i: number, field: keyof FoodResult, value: string | number) {
    update(i, { food: { ...drafts[i].food, [field]: value }, edited: true });
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErr("");
    try {
      for (const d of drafts) {
        let entry = saveRecords.current.get(d.id);
        if (!entry) {
          const n = scaleFood(d.food, d.servings);
          entry = {
            id: d.id,
            date,
            meal,
            name: d.food.name.trim(),
            portion: d.food.portion,
            servings: d.servings,
            calories: n.calories,
            protein_g: n.protein,
            carbs_g: n.carbs,
            fat_g: n.fat,
            source:
              (d.edited &&
              d.food.source !== "Manual entry" &&
              !d.food.source.startsWith("Edited · ")
                ? "Edited · "
                : "") + d.food.source,
            source_url: d.food.sourceUrl,
            barcode: d.food.barcode || "",
            entry_method: d.method,
            updated_at: new Date().toISOString(),
          };
          saveRecords.current.set(d.id, entry);
        }
        await save({
          action: "meal",
          record: entry,
          expected: existing?.updated_at || null,
        });
        savedCount.current++;
        setDrafts((prev) => prev.filter((row) => row.id !== d.id));
      }
      done(
        existing
          ? "Entry updated"
          : `${savedCount.current === 1 ? "Food" : savedCount.current + " foods"} logged`,
      );
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!existing) return;
    setSaving(true);
    try {
      await save({
        action: "delete",
        id: existing.id,
        expected: existing.updated_at,
      });
      done("Entry deleted");
    } catch (e) {
      setErr(errorText(e));
      setSaving(false);
    }
  }
  const recents = recentFoods(history);
  const review = drafts.length > 0;
  return (
    <Modal
      title={existing ? "Edit food" : review ? "Review your food" : "Log food"}
      close={() => {
        if (!saving) close();
      }}
      wide
    >
      <div className="dialog-meta">
        <label>
          Meal
          <select
            value={meal}
            disabled={saving}
            onChange={(e) => {
              setMeal(e.target.value as MealType);
              saveRecords.current.clear();
            }}
          >
            {mealTypes.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <span>
          {new Date(date + "T12:00:00").toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })}
        </span>
      </div>
      {!review && (
        <div className="mode-tabs">
          {modes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              aria-pressed={mode === id}
              disabled={recording || busy}
              onClick={() => changeMode(id)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
      )}
      {!review && mode === "search" && (
        <>
          <form className="searchbar" onSubmit={search}>
            <Search size={18} />
            <input
              aria-label="Food, brand, SKU or barcode"
              placeholder="Food, brand, SKU, or barcode"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setResult(null);
                setSearched(false);
                job.current++;
                setBusy(false);
              }}
              maxLength={120}
            />
            <button
              className="primary"
              disabled={query.trim().length < 2 || busy}
            >
              {busy ? "Searching…" : "Search"}
            </button>
          </form>
          <BarcodeScanner
            disabled={busy}
            onScan={(code) => {
              void lookup(code);
            }}
          />
          {!searched && (
            <>
              <h3 className="minihead">
                {recents.length ? "Recent foods" : "Common foods"}
              </h3>
              {(recents.length
                ? recents.map((e) => ({
                    food: priorFood(e),
                    amount: e.servings,
                  }))
                : [
                    "egg",
                    "banana",
                    "avocado",
                    "trader joes chicken dumplings",
                  ].flatMap((q) =>
                    searchLocalFoods(q)
                      .slice(0, 1)
                      .map((food) => ({ food, amount: 1 })),
                  )
              ).map(({ food, amount }) => (
                <FoodOption
                  key={food.id}
                  food={food}
                  select={() =>
                    choose(food, recents.length ? "recent" : "search", amount)
                  }
                />
              ))}
            </>
          )}
          {result?.items.map((food) => (
            <FoodOption
              key={food.id}
              food={food}
              select={() => choose(food, "search")}
            />
          ))}
          {result?.warning && <p className="notice">{result.warning}</p>}
          {searched && !busy && !result?.items.length && (
            <div className="notice">
              <p>
                {productCode(query)
                  ? "No saved nutrition label for this barcode."
                  : "No matches for this search."}
              </p>
              <button
                className="secondary"
                type="button"
                onClick={() => changeMode("manual")}
              >
                Read or enter the package label
              </button>
            </div>
          )}
        </>
      )}
      {!review && mode === "voice" && (
        <div className="capture-pane">
          <button
            className={"record-button " + (recording ? "active" : "")}
            disabled={busy}
            onClick={() =>
              recording ? recorder.current?.stop() : startRecording()
            }
          >
            {recording ? <StopCircle size={24} /> : <Mic size={24} />}{" "}
            {recording ? "Stop recording" : "Record a food note"}
          </button>
          <p>
            Speak in English or type below. Whisper downloads on first use and
            transcribes on your device.
          </p>
          <label>
            Meal description
            <textarea
              placeholder="Two eggs and half an avocado"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              maxLength={1000}
            />
          </label>
          <button
            className="primary"
            disabled={!text.trim() || busy || recording}
            onClick={describe}
          >
            Estimate foods
          </button>
        </div>
      )}
      {!review && mode === "photo" && (
        <div className="capture-pane">
          {photoUrl ? (
            <img
              className="photo-preview"
              src={photoUrl}
              alt="Meal to estimate"
            />
          ) : (
            <div className="photo-empty">
              <Camera size={38} strokeWidth={1.4} />
            </div>
          )}
          <div className="photo-actions">
            <label className="secondary file-button">
              <Camera size={16} />
              Take photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={busy}
                onChange={(e) => photo(e.target.files?.[0])}
              />
            </label>
            <label className="secondary file-button">
              <ImagePlus size={16} />
              Photo library
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(e) => photo(e.target.files?.[0])}
              />
            </label>
          </div>
          <p>
            The photo model recognizes one dish at a time on your device. Choose
            a match, then adjust its typical serving and any sides.
          </p>
          {photoOptions.length > 0 && (
            <h3 className="minihead">Possible matches</h3>
          )}
          {photoOptions.map((f) => (
            <button
              key={f.label}
              className="result-row"
              onClick={() =>
                choose(
                  {
                    ...f,
                    id: f.label,
                    name: f.label,
                    brand: "",
                    source: "Food-101 dish estimate",
                    sourceUrl:
                      "https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/",
                  },
                  "photo",
                )
              }
            >
              <span>
                <b>{f.label}</b>
                <small>{f.portion}</small>
              </span>
              <span>
                {f.calories} kcal <ChevronRight size={15} />
              </span>
            </button>
          ))}
        </div>
      )}
      {progress && !review && (
        <p className="notice" aria-live="polite">
          <LoaderCircle size={15} />
          {progress}
        </p>
      )}
      {unmatched.length > 0 && (
        <div className="notice">
          <strong>Needs a separate lookup</strong>
          <ul>
            {unmatched.map((u, i) => (
              <li key={i}>{u}</li>
            ))}
          </ul>
          <small>Only reviewed foods below will be saved.</small>
        </div>
      )}
      {review && (
        <form onSubmit={submit}>
          <fieldset disabled={saving} className="review-fields">
            {drafts.map((d, i) => (
              <div className="review-item" key={d.id}>
                {d.food.barcode && (
                  <p className="barcode-value">Barcode {d.food.barcode}</p>
                )}
                {(d.method === "manual" || d.food.barcode) && (
                  <LabelReader
                    onRead={(facts) => {
                      const present = Object.fromEntries(
                        Object.entries(facts).filter(
                          ([, value]) => value !== undefined,
                        ),
                      );
                      const source =
                        d.food.source === "Manual entry"
                          ? "Package label (OCR)"
                          : d.food.source.includes("Package label (OCR)")
                            ? d.food.source
                            : "Package label (OCR) · " + d.food.source;
                      update(i, {
                        food: { ...d.food, ...present, source },
                        edited: false,
                      });
                    }}
                  />
                )}
                <label>
                  Food name
                  <input
                    required
                    maxLength={200}
                    value={d.food.name}
                    onChange={(e) => setFood(i, "name", e.target.value)}
                  />
                </label>
                {d.assumption && <p>{d.assumption}</p>}
                <div className="fields-portion">
                  <label>
                    One serving
                    <input
                      required
                      maxLength={160}
                      placeholder="e.g. 6 dumplings (170 g)"
                      value={d.food.portion}
                      onChange={(e) => setFood(i, "portion", e.target.value)}
                    />
                  </label>
                  <label>
                    Servings eaten
                    <input
                      type="number"
                      required
                      min="0.001"
                      max="1000"
                      step="any"
                      inputMode="decimal"
                      value={d.servings || ""}
                      onChange={(e) =>
                        update(i, { servings: Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
                <div className="nutrition-caption">Nutrition per serving</div>
                <div className="nutri-fields">
                  {(
                    [
                      ["calories", "kcal"],
                      ["protein", "Protein (g)"],
                      ["carbs", "Carbs (g)"],
                      ["fat", "Fat (g)"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        required
                        min={0}
                        max={100000}
                        step="any"
                        inputMode="decimal"
                        value={
                          Number.isFinite(d.food[key])
                            ? Math.round(d.food[key] * 1000) / 1000
                            : ""
                        }
                        onChange={(e) =>
                          setFood(
                            i,
                            key,
                            e.target.value === ""
                              ? NaN
                              : Number(e.target.value),
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
                <div className="entry-summary">
                  <span>
                    {d.food.sourceUrl ? (
                      <a
                        href={d.food.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {d.food.source} <ExternalLink size={12} />
                      </a>
                    ) : (
                      d.food.source
                    )}
                  </span>
                  <strong>
                    {Number.isFinite(d.food.calories)
                      ? num(d.food.calories * d.servings) + " kcal total"
                      : "Enter calories"}
                  </strong>
                </div>
              </div>
            ))}
          </fieldset>
          <div className="modal-actions">
            {!existing && (
              <button
                type="button"
                disabled={saving}
                className="secondary"
                onClick={() => changeMode(mode === "manual" ? "search" : mode)}
              >
                <ChevronLeft size={16} />
                Back
              </button>
            )}
            <button className="primary" disabled={saving}>
              <Check size={17} />
              {saving
                ? "Saving…"
                : existing
                  ? "Save changes"
                  : drafts.length > 1
                    ? `Log ${drafts.length} foods`
                    : "Log food"}
            </button>
          </div>
        </form>
      )}
      {existing && (
        <div className="delete-area">
          {confirmDelete ? (
            <>
              <span>Delete this food from your diary?</span>
              <button className="danger" disabled={saving} onClick={remove}>
                Delete food
              </button>
              <button
                className="text-action"
                onClick={() => setConfirmDelete(false)}
              >
                Keep food
              </button>
            </>
          ) : (
            <button className="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={15} />
              Delete entry
            </button>
          )}
        </div>
      )}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </Modal>
  );
}
function FoodOption({
  food,
  select,
}: {
  food: FoodResult;
  select: () => void;
}) {
  return (
    <button className="result-row" onClick={select}>
      <span>
        <b>{food.name}</b>
        <small>{[food.brand, food.portion].filter(Boolean).join(" · ")}</small>
      </span>
      <span>
        {num(food.calories)} kcal <Plus size={15} />
      </span>
    </button>
  );
}
