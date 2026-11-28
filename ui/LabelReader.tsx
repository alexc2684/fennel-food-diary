"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { nutritionFields, type LabelDraft } from "../lib/nutrition-label";
import { scanNutritionLabel } from "../lib/nutrition-label-ocr";
import "./LabelReader.css";

export function LabelReader({
  onRead,
}: {
  onRead: (draft: LabelDraft) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const title = useId();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notices, setNotices] = useState<string[]>([]);
  const [values, setValues] = useState<Partial<
    Record<keyof LabelDraft, string>
  > | null>(null);
  const [imageUrl, setImageUrl] = useState("");
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(
    () => () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    },
    [imageUrl],
  );

  async function read(file?: File) {
    if (!file) return;
    pending.current?.abort();
    const task = new AbortController();
    pending.current = task;
    setBusy(true);
    setError("");
    setNotices([]);
    setValues(null);
    setImageUrl(URL.createObjectURL(file));
    try {
      const result = await scanNutritionLabel(
        file,
        (message) => {
          if (!task.signal.aborted) setStatus(message);
        },
        task.signal,
      );
      if (task.signal.aborted) return;
      setNotices(result.notices);
      setValues(
        Object.fromEntries(
          Object.entries(result.draft).map(([key, value]) => [
            key,
            String(value),
          ]),
        ),
      );
      setStatus("Check each value against the serving on your label.");
    } catch (err) {
      if (!task.signal.aborted) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not read this label. Try another photo.",
        );
        setStatus("");
      }
    } finally {
      if (!task.signal.aborted) setBusy(false);
    }
  }
  function choose(input: HTMLInputElement) {
    void read(input.files?.[0]);
    input.value = "";
  }
  function apply() {
    if (!values) return;
    const draft: LabelDraft = {};
    if (values.portion?.trim()) draft.portion = values.portion.trim();
    for (const [key] of nutritionFields) {
      const value = values[key]?.trim();
      if (!value) continue;
      const n = Number(value);
      if (
        !Number.isFinite(n) ||
        n < 0 ||
        n > (key === "calories" ? 10000 : 1000)
      ) {
        setError("Enter valid non-negative amounts per serving.");
        return;
      }
      draft[key] = n;
    }
    if (!Object.keys(draft).length) {
      setError("Enter at least one value from the label.");
      return;
    }
    onRead(draft);
    setValues(null);
    setImageUrl("");
    setError("");
    setNotices([]);
    setStatus("Label values applied to the food.");
  }

  return (
    <section className="label-reader" aria-labelledby={title}>
      <strong id={title}>Nutrition label</strong>
      <p>Include the serving size, calories and macros in one clear photo.</p>
      <input
        ref={cameraInput}
        type="file"
        hidden
        accept="image/*"
        capture="environment"
        onChange={(event) => choose(event.currentTarget)}
        aria-label="Take a nutrition label photo"
      />
      <input
        ref={fileInput}
        type="file"
        hidden
        accept="image/*"
        onChange={(event) => choose(event.currentTarget)}
        aria-label="Upload nutrition label photo"
      />
      <div className="label-reader-actions">
        <button
          type="button"
          onClick={() => cameraInput.current?.click()}
          disabled={busy}
        >
          <Camera size={16} /> Scan label
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
        >
          <ImagePlus size={16} /> Choose photo
        </button>
        {busy && (
          <button
            type="button"
            onClick={() => {
              pending.current?.abort();
              setStatus("");
              setBusy(false);
              setImageUrl("");
            }}
          >
            Cancel
          </button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
      {error && (
        <p role="alert" className="label-reader-error">
          {error}
        </p>
      )}
      {values && (
        <div className="label-reader-review">
          <details>
            <summary>View label photo</summary>
            <img src={imageUrl} alt="Your nutrition label for comparison" />
          </details>
          {notices.length > 0 && <p>{notices.join(" ")}</p>}
          <label>
            Serving size
            <input
              value={values.portion ?? ""}
              maxLength={100}
              placeholder="As printed on label"
              onChange={(e) =>
                setValues({ ...values, portion: e.target.value })
              }
            />
          </label>
          <div className="label-reader-fields">
            {nutritionFields.map(([key, label, unit]) => (
              <label key={key}>
                {label} ({unit})
                <input
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  placeholder="Check label"
                  value={values[key] ?? ""}
                  onChange={(e) =>
                    setValues({ ...values, [key]: e.target.value })
                  }
                />
              </label>
            ))}
          </div>
          <button type="button" className="label-reader-apply" onClick={apply}>
            Apply label values
          </button>
        </div>
      )}
    </section>
  );
}
export default LabelReader;
