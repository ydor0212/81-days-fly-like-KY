/**
 * pose:sync-engine — copy the single-source TypeScript pose engine into Rimline.
 *
 * Rimline must never hand-write landmarks/angles/smoothing/counter/thresholds/calibration.
 * The engine is copied from `workout-cool/src/shared/lib/pose` (env POSE_ENGINE_SRC overrides)
 * and every generated file starts with a provenance header:
 *
 *   // @generated from workout-cool/src/shared/lib/pose/<file>.ts sha256=<body sha256>
 *
 * The hash covers the body *after* the header line, so appending the header does not change it.
 * `pose:check-sync` re-computes it later (CI cannot fetch the other repository).
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");

const ENGINE_FILES = ["landmarks.ts", "angles.ts", "smoothing.ts", "counter.ts", "thresholds.ts", "calibration.ts", "form.ts"];
const SOURCE_DIR = process.env.POSE_ENGINE_SRC ?? resolve(ROOT, "..", "workout-cool", "src", "shared", "lib", "pose");
const TARGET_DIR = join(ROOT, "src", "pose", "engine");
const META_FILE = join(TARGET_DIR, ".source-hashes.json");
const FIXTURE_SRC = join(SOURCE_DIR, "__tests__", "fixtures");
const FIXTURE_DST = join(ROOT, "src", "pose", "__tests__", "fixtures");

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf-8").digest("hex");
}

function main(): void {
  if (!existsSync(SOURCE_DIR)) {
    console.error(`[fatal] engine source not found: ${SOURCE_DIR} (set POSE_ENGINE_SRC)`);
    process.exit(1);
  }
  mkdirSync(TARGET_DIR, { recursive: true });

  const hashes: Record<string, string> = {};
  for (const file of ENGINE_FILES) {
    const sourcePath = join(SOURCE_DIR, file);
    if (!existsSync(sourcePath)) {
      console.error(`[fatal] missing engine file: ${sourcePath}`);
      process.exit(1);
    }
    const body = readFileSync(sourcePath, "utf-8");
    const digest = sha256(body);
    const header = `// @generated from workout-cool/src/shared/lib/pose/${file} sha256=${digest}\n`;
    writeFileSync(join(TARGET_DIR, file), header + body, "utf-8");
    hashes[file] = digest;
    console.log(`[ok] ${file} sha256=${digest.slice(0, 12)}…`);
  }
  writeFileSync(META_FILE, `${JSON.stringify({ source: "workout-cool/src/shared/lib/pose", hashes }, null, 2)}\n`, "utf-8");

  // Golden fixtures are data (not engine) but must match the Python side; copy them too.
  if (existsSync(FIXTURE_SRC)) {
    mkdirSync(FIXTURE_DST, { recursive: true });
    let copied = 0;
    for (const entry of readdirSync(FIXTURE_SRC)) {
      if (entry.endsWith(".json")) {
        copyFileSync(join(FIXTURE_SRC, entry), join(FIXTURE_DST, entry));
        copied += 1;
      }
    }
    console.log(`[ok] fixtures copied: ${copied}`);
  } else {
    console.warn(`[warn] no fixtures at ${FIXTURE_SRC}`);
  }

  const thresholds = join(SOURCE_DIR, "exercise-thresholds.json");
  if (existsSync(thresholds)) {
    copyFileSync(thresholds, join(ROOT, "src", "pose", "exercise-thresholds.json"));
    console.log("[ok] exercise-thresholds.json copied");
  }

  console.log(`[done] engine -> ${TARGET_DIR}`);
}

main();
