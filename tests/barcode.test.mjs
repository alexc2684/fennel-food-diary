import test from "node:test";
import assert from "node:assert/strict";
import { BarcodeFormat, QRCodeWriter } from "@zxing/library";
import {
  cameraLease,
  createRetailDecoder,
  expandUpce,
  productCode,
  sameProduct,
} from "../lib/barcode.ts";

const left = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const invert = (bits) => bits.replace(/./g, (b) => (b === "0" ? "1" : "0"));
const even = left.map((bits) => invert([...bits].reverse().join("")));
const bars = (n, inverse = false) => (inverse ? invert(left[n]) : left[n]);
const parity = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

function ean13(value) {
  const lhs = [...value.slice(1, 7)]
    .map((n, i) => (parity[value[0]][i] === "L" ? left[n] : even[n]))
    .join("");
  const rhs = [...value.slice(7)].map((n) => bars(n, true)).join("");
  return "101" + lhs + "01010" + rhs + "101";
}
function rendered(width, height, ink) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (ink(x, y)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  return { width, height, data };
}
function printed(bits) {
  return rendered(
    (bits.length + 24) * 3,
    130,
    (x, y) => y >= 12 && y < 114 && bits[Math.floor(x / 3) - 12] === "1",
  );
}
test("decodes a rendered EAN-13 and ignores a QR containing the same GTIN", async () => {
  const read = await createRetailDecoder();
  const value = "3017620422003";
  assert.equal(read(printed(ean13(value))), value);
  const qr = new QRCodeWriter().encode(
    value,
    BarcodeFormat.QR_CODE,
    180,
    180,
    new Map(),
  );
  assert.equal(read(rendered(180, 180, (x, y) => qr.get(x, y))), undefined);
});
test("reads UPC-A and EAN-8 and rejects corrupted check digits", async () => {
  const read = await createRetailDecoder();
  const code = "4006381333931";
  assert.equal(read(printed(ean13(code))), code);
  assert.equal(read(printed(ean13("3017620422004"))), undefined);
  const short = "96385074";
  const ean8 =
    "101" +
    [...short.slice(0, 4)].map((n) => bars(n)).join("") +
    "01010" +
    [...short.slice(4)].map((n) => bars(n, true)).join("") +
    "101";
  assert.equal(read(printed(ean8)), short);
  assert.ok(sameProduct(read(printed(ean13("0016000275645"))), "016000275645"));
});
test("decodes a printed compressed UPC-E symbol into the exact GTIN-12", async () => {
  const read = await createRetailDecoder();
  const body = "425261";
  const checkFourParity = "GLGGLL";
  const encoded = [...body]
    .map((n, i) => (checkFourParity[i] === "L" ? left[n] : even[n]))
    .join("");
  assert.equal(read(printed("101" + encoded + "010101")), "042100005264");
});
test("keeps leading zeros, rejects invalid codes and expands UPC-E", () => {
  assert.equal(productCode("016000-275645"), "016000275645");
  assert.equal(productCode("00000000"), undefined);
  assert.equal(productCode("3017620422004"), undefined);
  assert.equal(expandUpce("04252614"), "042100005264");
  assert.ok(sameProduct("0016000275645", "016000275645"));
  assert.equal(sameProduct("96385074", "016000275645"), false);
});
test("closing the scanner releases active and late-arriving cameras and cancels scheduled scans", async () => {
  let stopped = 0,
    paused = 0,
    attempts = 0;
  const video = {
    srcObject: null,
    pause() {
      paused++;
    },
  };
  const stream = {
    getTracks() {
      return [
        {
          stop() {
            stopped++;
          },
        },
      ];
    },
  };
  const active = cameraLease(video);
  assert.equal(active.attach(stream), true);
  active.schedule(() => attempts++);
  active.stop();
  active.stop();
  const late = cameraLease(video);
  late.stop();
  assert.equal(late.attach(stream), false);
  assert.equal(video.srcObject, null);
  assert.equal(stopped, 2);
  assert.equal(paused, 1);
  await new Promise((r) => setTimeout(r, 245));
  assert.equal(attempts, 0);
});
