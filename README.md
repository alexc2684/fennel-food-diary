# Fennel food diary

A private, iPhone-installable food diary with calorie and macro goals, portion scaling, meal history, packaged-food lookup, and private database storage. [Open the hosted PWA](https://fennel-food-diary.vercel.app).

Log foods by name, SKU or barcode, English voice note, photo, or manual entry. Every estimate opens an editable review before saving. Whisper runs on-device. The Food-101 classifier suggests dish categories and typical portions. The camera cannot measure the amount eaten. Recent diary entries help resolve descriptions such as “my last breakfast”. Trends summarizes seven or thirty days. Use **Settings → Agent export** for machine-readable JSON.

## Scan a packaged food

Open **Food lookup → Scan barcode**. Point the rear camera at a UPC/EAN, or select a barcode image. Review the matched product and set the amount eaten. If the product is missing, scan its nutrition label, check the values, and save it with the barcode for future scans. The same label reader is available from manual entry.

The browser uses the ZXing decoder shipped by NutriTrace’s PWA. The camera flow, product review, and Tesseract-based nutrition-label reader run in Fennel. See [barcode implementation and licensing](BARCODE.md) and [label OCR and provenance](LABEL-OCR.md).

## Run on your computer

Install Node 22.13 or newer. From the repository root run:

```sh
npm ci
cp .env.example .env.local
npm run dev:gateway
```

In a second terminal run `npm run dev` and open `http://localhost:3000`. The development service listens on `127.0.0.1:8787`, uses one local test identity, and stores its SQLite database in the ignored `.wrangler/` folder. Use the exact local hostnames in `.env.example` for the browser sign-in round trip.

```sh
npm test
npm run typecheck
npm run build
```

## Hosted architecture

Vercel serves the Next.js PWA, product search, session cookie, and same-origin API. A private ChatGPT Site provides the account identity and a managed Cloudflare D1 (SQLite) database. Both hosted entry points access the same owner-scoped records. The repository includes the web app, private gateway, and SQL migrations. Creating a Vercel deployment alone does not provision a private ChatGPT Site.

1. Provision an owner-private ChatGPT Site with a `DB` D1 binding. Set `FENNEL_WEB_ORIGIN` to the exact HTTPS origin of your Vercel production domain.
2. Put the Site’s own hosting manifest in `gateway/.openai/hosting.json` with its `project_id`, `d1` set to `DB`, and `r2` set to `null`. Run `npm run build:gateway` and publish `gateway/dist` through the Sites Worker publishing workflow. The build includes the migrations under `.openai/drizzle`. Use a private Sites gateway that validates the visitor identity headers. The local sign-in simulator is for loopback development only.
3. Import this repository into Vercel as a Next.js project. Configure the production environment variables below, and deploy `main`.

| Variable | Vercel production value |
| --- | --- |
| `FENNEL_APP_ORIGIN` | Canonical HTTPS origin of the Vercel app |
| `FENNEL_SITE_ORIGIN` | HTTPS origin of your private ChatGPT Site |
| `FENNEL_SITE_SERVICE_TOKEN` | Private service-access secret for that specific Site |

ChatGPT sign-in returns a single-use code to the fixed Vercel origin. The Vercel server must present a browser-bound PKCE verifier to exchange it for a session. The private gateway stores hashed codes and tokens, scopes each operation to the authenticated owner, and revokes the session on sign-out. The Sites service credential conveys no user identity. Configure credentials only for trusted production deployments.

## Diary data and agent access

The ChatGPT Site and the Vercel PWA read and write the same D1 database. Sign in with the same ChatGPT account on each device. Each meal and daily goal belongs to the authenticated user. The database checks the stored update timestamp before applying an edit, so a stale edit can be retried after refreshing.

**Settings → Agent export** downloads JSON containing meals and goals, stable record IDs, portion counts, nutrient totals for the logged servings, sources, and timestamps. An authenticated browser session can also read the same records as JSON from `GET /api/diary`. The Site owner can inspect the `diary_records` table through the Sites database viewer or its connected tools.

For self-hosted installations upgrading from a version with a paired workbook, export the current diary from the old release before upgrading. That release kept workbook-only updates in Google Sheets. Import those exported records into the owner's database before switching traffic.

## iPhone installation

Open the production URL in Safari and sign in. Choose **Share → Add to Home Screen**. Enable **Open as Web App** if prompted. In the installed PWA choose **Use a sign-in code**. Open the linked code page in Safari or in Fennel on a device already signed in with ChatGPT. Create a five-minute code, then enter it in the PWA. The app receives its own first-party session cookie. The private Site hashes codes before storage and consumes each code atomically. Creating a new code replaces your previous unused code.

The first model download needs an internet connection. Photos and recordings are processed on-device. Connectivity is required to access the private diary.

## Open-source software and data

Original Fennel code is available under the [MIT License](LICENSE). Third-party models, software, and nutrition datasets have their own terms. The browser loads pinned models and a pinned Transformers.js release on demand. No model weights are included in this repository.

- [Whisper tiny English](https://huggingface.co/Xenova/whisper-tiny.en) and [Food-101 image classifier](https://huggingface.co/onnx-community/swin-finetuned-food101-ONNX) run through [Transformers.js](https://github.com/huggingface/transformers.js).
- Live packaged-food records come from [Open Food Facts](https://world.openfoodfacts.org/data) under the Open Database License. Offline staples cite [USDA FoodData Central](https://fdc.nal.usda.gov/). The included Trader Joe’s entries link to their manufacturer labels.
