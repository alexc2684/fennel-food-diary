/** GTINs stay strings so leading zeroes survive spreadsheet round trips. */
export function productCode(raw: string): string | undefined {
  const code = raw.trim().replace(/[ -]/g, "");
  if (!/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return;
  let weighted = 0;
  for (let i = code.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) {
    weighted += Number(code[i]) * weight;
  }
  return (10 - (weighted % 10)) % 10 === Number(code.at(-1)) ? code : undefined;
}

export function sameProduct(left: string, right: string): boolean {
  const a = productCode(left);
  const b = productCode(right);
  return !!a && !!b && a.padStart(14, "0") === b.padStart(14, "0");
}

// A UPC-E symbol carries a compressed GTIN-12. Expand using its symbology,
// since an eight-digit EAN-8 has a different check digit and lookup identity.
export function expandUpce(code: string): string | undefined {
  if (!/^[01]\d{7}$/.test(code)) return;
  const [system, a, b, c, d, e, last, check] = code;
  let body;
  if ("012".includes(last)) body = a + b + last + "0000" + c + d + e;
  else if (last === "3") body = a + b + c + "00000" + d + e;
  else if (last === "4") body = a + b + c + d + "00000" + e;
  else body = a + b + c + d + e + "0000" + last;
  return productCode(system + body + check);
}

/** Stream acquisition can resolve after the dialog was closed or replaced. */
export function cameraLease(video: HTMLVideoElement) {
  let live = true;
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    get active() {
      return live;
    },
    attach(next: MediaStream) {
      if (!live) {
        next.getTracks().forEach((track) => track.stop());
        return false;
      }
      stream = next;
      video.srcObject = next;
      return true;
    },
    schedule(fn: () => void) {
      if (live) timer = setTimeout(fn, 230);
    },
    stop() {
      if (!live) return;
      live = false;
      clearTimeout(timer);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        if (video.srcObject === stream) {
          video.pause();
          video.srcObject = null;
        }
        stream = undefined;
      }
    },
  };
}

export async function createRetailDecoder() {
  const {
    BarcodeFormat,
    DecodeHintType,
    MultiFormatReader,
    RGBLuminanceSource,
    BinaryBitmap,
    HybridBinarizer,
    NotFoundException,
    EAN13Reader,
    BitArray,
  } = await import("@zxing/library");
  const reader = new MultiFormatReader();
  reader.setHints(
    new Map<import("@zxing/library").DecodeHintType, unknown>([
      [
        DecodeHintType.POSSIBLE_FORMATS,
        [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
        ],
      ],
      [DecodeHintType.TRY_HARDER, true],
    ]),
  );
  // In 0.21.3 the UPC-E reader loses its decoded text. Reuse ZXing's public
  // symbol readers on UPC-E's six digits, parity/check digit and six-bar end.
  const endGuard = Int32Array.of(1, 1, 1, 1, 1, 1);
  const parityZero = [56, 52, 50, 49, 44, 38, 35, 42, 41, 37];
  function compressedRow(row: import("@zxing/library").BitArray) {
    const startGuard = EAN13Reader.findStartGuardPattern(row);
    let offset = startGuard[1],
      parity = 0,
      body = "";
    const widths = new Int32Array(4);
    for (let i = 0; i < 6; i++) {
      const digit = EAN13Reader.decodeDigit(
        row,
        widths,
        offset,
        EAN13Reader.L_AND_G_PATTERNS,
      );
      offset += widths[0] + widths[1] + widths[2] + widths[3];
      body += digit % 10;
      parity = (parity << 1) | Number(digit >= 10);
    }
    const end = EAN13Reader.findGuardPatternWithoutCounters(
      row,
      offset,
      true,
      endGuard,
    );
    const quietEnd = end[1] + (end[1] - end[0]);
    if (
      end[0] !== offset ||
      quietEnd > row.getSize() ||
      !row.isRange(end[1], quietEnd, false)
    )
      return;
    let system = 0,
      check = parityZero.indexOf(parity);
    if (check < 0) {
      system = 1;
      check = parityZero.indexOf(parity ^ 63);
    }
    return check < 0 ? undefined : expandUpce(String(system) + body + check);
  }
  function compressed(bitmap: import("@zxing/library").BinaryBitmap) {
    const matches = new Set<string>();
    let row = new BitArray(bitmap.getWidth());
    for (const fraction of [0.5, 0.48, 0.52, 0.33, 0.35, 0.65, 0.67]) {
      try {
        row = bitmap.getBlackRow(
          Math.floor(bitmap.getHeight() * fraction),
          row,
        );
      } catch {
        continue;
      }
      for (let direction = 0; direction < 2; direction++) {
        if (direction) row.reverse();
        try {
          const value = compressedRow(row);
          if (value && matches.has(value)) return value;
          if (value) {
            matches.add(value);
            break;
          }
        } catch {
          /* Try another direction or scan line. */
        }
      }
    }
  }
  return (
    frame: Pick<ImageData, "width" | "height" | "data">,
    rotated = false,
  ): string | undefined => {
    const { width, height, data } = frame;
    const gray = new Uint8ClampedArray(width * height);
    for (let pixel = 0, offset = 0; pixel < gray.length; pixel++, offset += 4) {
      const dst = rotated
        ? (pixel % width) * height + height - 1 - Math.floor(pixel / width)
        : pixel;
      gray[dst] =
        (data[offset] + (data[offset + 1] << 1) + data[offset + 2]) >> 2;
    }
    const source = new RGBLuminanceSource(
      gray,
      rotated ? height : width,
      rotated ? width : height,
    );
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    try {
      const result = reader.decodeWithState(bitmap);
      const value = result.getText();
      return result.getBarcodeFormat() === BarcodeFormat.UPC_E
        ? expandUpce(value)
        : productCode(value);
    } catch (e) {
      if (e instanceof NotFoundException) return compressed(bitmap);
      throw e;
    } finally {
      reader.reset();
    }
  };
}

export function framePixels(
  canvas: HTMLCanvasElement,
  source: HTMLVideoElement | HTMLImageElement,
  maxSide: number,
) {
  const video = source instanceof HTMLVideoElement;
  const width = video ? source.videoWidth : source.naturalWidth;
  const height = video ? source.videoHeight : source.naturalHeight;
  if (!width || !height) return;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale)),
    h = Math.max(1, Math.round(height * scale));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Image capture is unavailable in this browser.");
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}
