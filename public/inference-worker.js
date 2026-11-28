// Both the runtime and model snapshots are pinned. A new worker is used for
// each request so iOS can reclaim the model's WASM heap after the result is returned.
const runtimeUrl =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const models = {
  photo: {
    task: "image-classification",
    name: "onnx-community/swin-finetuned-food101-ONNX",
    revision: "e5e50bfc6425aa546f3b4421ca8bd79d0dd610b8",
  },
  voice: {
    task: "automatic-speech-recognition",
    name: "Xenova/whisper-tiny.en",
    revision: "79fb389fc764e7c395bd330e9531d9d32ada7049",
  },
};

self.onmessage = async ({ data }) => {
  const progress = (text) => self.postMessage({ status: "progress", text });
  const model = models[data.kind];
  try {
    progress("Opening the on-device model…");
    const { pipeline, RawImage, env } = await import(runtimeUrl);
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.proxy = false;

    const downloads = new Map();
    let lastUpdate = 0;
    const processor = await pipeline(model.task, model.name, {
      revision: model.revision,
      device: "wasm",
      dtype: "q8",
      progress_callback(event) {
        if (event.status !== "progress") return;
        downloads.set(event.file, event.loaded || 0);
        if (Date.now() - lastUpdate < 400) return;
        lastUpdate = Date.now();
        const mb = [...downloads.values()].reduce((a, b) => a + b, 0) / 1000000;
        progress(
          `Loading the ${data.kind === "photo" ? "photo" : "voice"} model · ${Math.round(mb)} MB`,
        );
      },
    });
    if (data.kind === "voice") {
      progress("Transcribing on this device…");
      const result = await processor(data.samples, {
        chunk_length_s: 20,
        stride_length_s: 3,
        do_sample: false,
      });
      self.postMessage({ status: "done", result: result.text.trim() });
    } else {
      progress("Identifying the dish…");
      const photo = new RawImage(data.pixels, data.width, data.height, 4);
      const result = await processor(photo, { top_k: 3 });
      self.postMessage({ status: "done", result });
    }
  } catch (error) {
    // Avoid leaking provider URLs, internal filenames or local user media in UI.
    console.warn("On-device inference failed", error?.name, error?.message);
    self.postMessage({
      status: "error",
      text: "The on-device model could not run. Check your connection for the first download, then retry or enter the food by hand.",
    });
  }
};
