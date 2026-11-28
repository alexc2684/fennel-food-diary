# Nutrition-label scanning

In the food editor, tap **Scan label** for a new camera photo or **Choose photo** for an existing image. Include the serving size, calories, protein, total carbohydrate and total fat. Open **View label photo** to compare the suggested numbers. Edit the fields and tap **Apply label values**, then finish the food and confirm its diary entry.

Fennel reads printed English labels on the device. The first scan downloads pinned browser worker, WebAssembly and English recognition data from jsDelivr. The photo stays in the browser. Camera capture requires a device with camera support. File upload works on desktop browsers.

The reader accepts one clearly identified serving basis. An unreadable value stays blank. A per-100-gram or dual-column panel prompts for a crop or manual values. A single serving can itself weigh 100 g. Energy in kJ, percent daily values and values for individual fat types are excluded from the calorie and total macro fields. These distinctions follow the FDA’s explanation of serving and package columns. [FDA serving size guide](https://www.fda.gov/food/nutrition-facts-label/serving-size-nutrition-facts-label)

## Implementation and origins

- Dietry’s Cloud Pro mobile scanner photographs the nutrition table and prefills a food for confirmation. Its published Community Edition has a Dart barcode scanner. The workflow informed Fennel’s photo-to-review step. [Dietry manual](https://dietry.de/manual.html) · [Community source snapshot](https://github.com/tcriess/dietry/tree/289d959ba4317c893738892e969520d8aaca3016)
- NutriTrace keeps an unknown barcode in the food editor and lets a configured vision provider extract fields from a package label. Its editor inspired pairing barcode lookup with label entry. [NutriTrace foods guide](https://traceapps.github.io/docs/nutritrace/foods/#scan-label-ai-ocr)
- Fennel uses Tesseract.js 6.0.1, tesseract.js-core 6.1.2 and @tesseract.js-data/eng 1.0.0. The component requests a dedicated English LSTM worker when the user selects a photo and releases it after recognition. The serving-basis parser and review component are original TypeScript. [Tesseract.js API](https://github.com/naptha/tesseract.js/blob/v6.0.1/docs/api.md) · [Apache 2.0 license](https://github.com/naptha/tesseract.js/blob/v6.0.1/LICENSE.md)

The parser tests cover single servings, other nutrition bases, two-column values, kJ/kcal, percent daily values and missing amounts. Chrome and Apple WebKit 17.2.1 tests of the actual component and OCR engine read a synthetic dumpling label as six dumplings (170 g), 250 kcal, 16 g protein, 29 g carbohydrate and 7 g fat, and applied those values only after confirmation. Both tests used a 390 × 844 viewport.
