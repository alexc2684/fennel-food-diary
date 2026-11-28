import { dishDraft } from "./dishes";

type Progress = (message: string) => void;
type Prediction = { label: string; score: number };
type Payload =
  | { kind: "voice"; samples: Float32Array<ArrayBuffer> }
  | {
      kind: "photo";
      pixels: Uint8ClampedArray<ArrayBuffer>;
      width: number;
      height: number;
    };

function infer<T>(payload: Payload, progress?: Progress): Promise<T> {
  return new Promise((resolve, reject) => {
    const worker = new Worker("/inference-worker.js", { type: "module" });
    const finish = () => {
      clearTimeout(timeout);
      worker.terminate();
    };
    const timeout = setTimeout(() => {
      finish();
      reject(
        new Error(
          "The model took too long. Keep the app open on a good connection and try again.",
        ),
      );
    }, 5 * 60_000);
    worker.onerror = () => {
      finish();
      reject(
        new Error(
          "Your browser could not start the on-device model. Try the current version of Safari or enter the food by hand.",
        ),
      );
    };
    worker.onmessage = ({ data }) => {
      if (data.status === "progress") {
        progress?.(data.text);
      } else {
        finish();
        if (data.status === "done") resolve(data.result);
        else reject(new Error(data.text || "The model could not finish."));
      }
    };
    const buffer =
      payload.kind === "voice" ? payload.samples.buffer : payload.pixels.buffer;
    worker.postMessage(payload, [buffer]);
  });
}

export async function classifyPhoto(file: File, progress?: Progress) {
  if (!file.size || file.size > 35 * 1024 * 1024)
    throw new Error("Choose a photo smaller than 35 MB.");
  progress?.("Preparing your photo…");
  const url = URL.createObjectURL(file);
  let pixels: ImageData;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // The browser applies EXIF orientation while decoding. Scaling here keeps
    // full-resolution iPhone images and their metadata out of the worker.
    const scale = Math.min(
      1,
      512 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    throw new Error(
      "This browser could not open the photo. Try a JPEG, PNG, or a new camera photo.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
  const predictions = await infer<Prediction[]>(
    {
      kind: "photo",
      pixels: new Uint8ClampedArray(pixels.data),
      width: pixels.width,
      height: pixels.height,
    },
    progress,
  );
  return predictions.map(({ label, score }) => ({
    ...dishDraft(label),
    score,
  }));
}

export async function transcribeAudio(
  blob: Blob,
  progress?: Progress,
): Promise<string> {
  if (!blob.size)
    throw new Error(
      "The recording was empty. Record a short meal description.",
    );
  if (blob.size > 18 * 1024 * 1024)
    throw new Error("Record a meal description under two minutes.");
  progress?.("Preparing your recording…");
  // OfflineAudioContext decodes the Safari recorder's AAC/MP4 and resamples
  // to Whisper's native 16 kHz without requiring a speaker or audio output.
  const context = new OfflineAudioContext(1, 1, 16_000);
  let audio: AudioBuffer;
  try {
    audio = await context.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error(
      "This recording could not be decoded. Record it again or use keyboard dictation.",
    );
  }
  if (audio.duration > 120)
    throw new Error("Record a meal description under two minutes.");
  const samples = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const channel = audio.getChannelData(c);
    for (let i = 0; i < samples.length; i++)
      samples[i] += channel[i] / audio.numberOfChannels;
  }
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak < 0.001)
    throw new Error(
      "No speech was audible. Check your microphone and try again.",
    );
  const transcript = await infer<string>({ kind: "voice", samples }, progress);
  if (!transcript)
    throw new Error(
      "No speech was recognized. Try speaking closer to your microphone.",
    );
  return transcript;
}
