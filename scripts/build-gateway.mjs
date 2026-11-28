import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
const root = new URL("../gateway/", import.meta.url);
const manifest = JSON.parse(
  await readFile(new URL(".openai/hosting.json", root), "utf8"),
);
if (!manifest.project_id || manifest.d1 !== "DB")
  throw Error(
    "Set the private Sites project ID and DB binding in gateway/.openai/hosting.json.",
  );
await mkdir(new URL("dist/.openai", root), { recursive: true });
await build({
  entryPoints: [new URL("worker.ts", root).pathname],
  outfile: new URL("dist/server/index.js", root).pathname,
  format: "esm",
  platform: "browser",
  target: "es2022",
  bundle: true,
});
await writeFile(
  new URL("dist/.openai/hosting.json", root),
  JSON.stringify(manifest),
);
await cp(new URL("migrations/", root), new URL("dist/.openai/drizzle/", root), {
  recursive: true,
});
