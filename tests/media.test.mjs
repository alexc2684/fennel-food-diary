import assert from "node:assert/strict";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
const { dishDraft } = await tsImport("../lib/dishes.ts", import.meta.url);
const { classifyPhoto, transcribeAudio } = await tsImport(
  "../lib/media.ts",
  import.meta.url,
);

test("photo estimates declare a specific serving and derive energy from the assumed macros", () => {
  assert.deepEqual(dishDraft("grilled_salmon"), {
    label: "Grilled salmon",
    portion: "1 cooked fillet (140 g)",
    protein: 31,
    carbs: 0,
    fat: 17,
    calories: 275,
  });
  assert.equal(dishDraft("pizza").portion, "1 medium cheese slice (107 g)");
  assert.throws(
    () => dishDraft("not a classifier label"),
    /No portion reference/,
  );
});

test("empty recordings and invalid photos fail before a worker or model is opened", async () => {
  await assert.rejects(transcribeAudio(new Blob([])), /recording was empty/);
  await assert.rejects(
    classifyPhoto(new File([], "empty.jpg")),
    /Choose a photo/,
  );
});
