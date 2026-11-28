"use client";
import { useEffect, useRef, useState } from "react";
import { ImagePlus, ScanBarcode, X } from "lucide-react";
import { cameraLease, createRetailDecoder, framePixels } from "@/lib/barcode";
import "./barcode.css";

export function BarcodeScanner({
  onScan,
  disabled,
}: {
  onScan: (code: string) => void;
  disabled: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const lease = useRef<ReturnType<typeof cameraLease> | null>(null);
  const generation = useRef(0);
  const [live, setLive] = useState(false);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  const callback = useRef(onScan);
  callback.current = onScan;

  function cancel() {
    generation.current++;
    lease.current?.stop();
    lease.current = null;
    setLive(false);
    setReading(false);
  }
  useEffect(() => {
    const leave = () => cancel();
    const visibility = () => {
      if (document.hidden) leave();
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      generation.current++;
      lease.current?.stop();
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled]);

  async function start() {
    cancel();
    setMessage("");
    const preview = video.current;
    if (!preview || !navigator.mediaDevices?.getUserMedia) {
      setMessage(
        "Choose a barcode photo or type the digits. Live scanning requires a camera and HTTPS.",
      );
      return;
    }
    const active = cameraLease(preview);
    lease.current = active;
    setLive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (!active.attach(stream)) return;
      await preview.play();
      const decode = await createRetailDecoder();
      const canvas = document.createElement("canvas");
      let frame = 0;
      const tick = () => {
        if (!active.active) return;
        try {
          const pixels = framePixels(canvas, preview, 1120);
          const code = pixels && decode(pixels, ++frame % 3 === 0);
          if (code) {
            cancel();
            callback.current(code);
            return;
          }
          active.schedule(tick);
        } catch {
          cancel();
          setMessage(
            "Could not read the camera. Choose a photo or type the barcode digits.",
          );
        }
      };
      tick();
    } catch (e) {
      if (!active.active) return;
      cancel();
      setMessage(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Camera access is off. Choose a barcode photo or type the digits."
          : "Could not open the camera. Choose a barcode photo or type the digits.",
      );
    }
  }
  async function readPhoto(file?: File) {
    if (!file) return;
    cancel();
    const id = generation.current;
    setMessage("");
    setReading(true);
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = objectUrl;
      await img.decode();
      if (id !== generation.current) return;
      const decode = await createRetailDecoder();
      if (id !== generation.current) return;
      const pixels = framePixels(document.createElement("canvas"), img, 1800);
      const code = pixels && (decode(pixels) ?? decode(pixels, true));
      if (code) callback.current(code);
      else
        setMessage(
          "No retail barcode found. Use a close, sharp image of the whole barcode or type its digits.",
        );
    } catch {
      if (id === generation.current)
        setMessage(
          "Could not read that image. Try a JPEG or PNG with the whole barcode in view.",
        );
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (id === generation.current) setReading(false);
    }
  }
  return (
    <section className="barcode-capture" aria-label="Scan a package barcode">
      <div className="barcode-actions">
        <button
          type="button"
          className="secondary"
          disabled={disabled || reading}
          onClick={live ? cancel : start}
        >
          {live ? <X size={17} /> : <ScanBarcode size={18} />}{" "}
          {live ? "Stop camera" : "Scan barcode"}
        </button>
        <label className="secondary file-button">
          <ImagePlus size={17} /> {reading ? "Reading photo…" : "Barcode photo"}
          <input
            aria-label="Choose a barcode photo"
            type="file"
            accept="image/*"
            disabled={disabled || reading}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              void readPhoto(file);
            }}
          />
        </label>
      </div>
      <div className="barcode-viewfinder" hidden={!live}>
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="Live rear camera"
        />
        <span aria-hidden="true" />
      </div>
      {live && <p>Center the entire barcode in the frame.</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
