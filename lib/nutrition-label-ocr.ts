import type { Worker } from "tesseract.js";
import { readNutritionLabel } from "./nutrition-label";

export async function scanNutritionLabel(
  file: File,
  progress: (message: string) => void,
  signal: AbortSignal,
) {
  if (!file.size || file.size > 35 * 1024 * 1024)
    throw new Error("Choose a label photo smaller than 35 MB.");
  const imageUrl = URL.createObjectURL(file);
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let interrupt: (error: Error) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = reject;
  });
  const cancel = () =>
    interrupt(new DOMException("Scan cancelled", "AbortError"));
  signal.addEventListener("abort", cancel, { once: true });
  let finished = false;
  const run = async () => {
    progress("Preparing the label photo…");
    const img = new Image();
    img.src = imageUrl;
    try {
      await img.decode();
    } catch {
      throw new Error(
        "This photo could not be opened. Choose a JPEG or PNG, or retake it.",
      );
    }
    if (finished || signal.aborted)
      throw new DOMException("Scan cancelled", "AbortError");
    const scale = Math.min(
      2,
      2200 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser could not prepare the image.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    progress("Loading the on-device label reader…");
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    if (finished || signal.aborted)
      throw new DOMException("Scan cancelled", "AbortError");
    worker = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath:
        "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
      corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2",
      langPath:
        "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
      errorHandler: () =>
        interrupt(
          new Error(
            "The label reader could not start. Check your connection for the initial download, then try again.",
          ),
        ),
      logger: (event) => {
        if (!finished && event.status === "recognizing text")
          progress(`Reading the label · ${Math.round(event.progress * 100)}%`);
      },
    });
    // createWorker may finish after cancellation while downloading language data.
    if (finished || signal.aborted) {
      await worker.terminate();
      throw new DOMException("Scan cancelled", "AbortError");
    }
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    const { data } = await worker.recognize(canvas);
    return readNutritionLabel(data.text);
  };
  try {
    if (signal.aborted) throw new DOMException("Scan cancelled", "AbortError");
    timer = setTimeout(
      () =>
        interrupt(
          new Error(
            "The label reader timed out. Check your connection, then try a close-up.",
          ),
        ),
      120000,
    );
    return await Promise.race([run(), interrupted]);
  } finally {
    finished = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    URL.revokeObjectURL(imageUrl);
    if (worker) await worker.terminate();
  }
}
