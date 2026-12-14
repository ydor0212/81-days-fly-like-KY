/**
 * pose:check-sync — detect drift in the generated engine.
 *
 * Two modes, and the CI runs the first one only (CI has no access to workout-cool):
 *  1. self-integrity (always): strip the provenance header, re-hash the body and compare it
 *     with both the header and `.source-hashes.json`. A hand-edited engine file fails here.
 *  2. cross-repository (only when the source checkout exists / POSE_ENGINE_SRC is set):
 *     compare against the current workout-cool engine so an outdated sync fails too.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");

const ENGINE_FILES = ["landmarks.ts", "angles.ts", "smoothing.ts", "counter.ts", "thresholds.ts", "calibration.ts", "form.ts"];
const TARGET_DIR = join(ROOT, "src", "pose", "engine");
const META_FILE = join(TARGET_DIR, ".source-hashes.json");
const SOURCE_DIR = process.env.POSE_ENGINE_SRC ?? resolve(ROOT, "..", "workout-cool", "src", "shared", "lib", "pose");

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf-8").digest("hex");
}

function splitHeader(content: string): { header: string; body: string } {
  const newline = content.indexOf("\n");
  if (newline === -1) {
    return { header: "", body: content };
  }
  return { header: content.slice(0, newline), body: content.slice(newline + 1) };
}

function main(): number {
  if (!existsSync(META_FILE)) {
    console.error(`[fatal] ${META_FILE} missing; run npm run pose:sync-engine first`);
    return 1;
  }
  const meta = JSON.parse(readFileSync(META_FILE, "utf-8")) as { hashes: Record<string, string> };
  const problems: string[] = [];

  for (const file of ENGINE_FILES) {
    const path = join(TARGET_DIR, file);
    if (!existsSync(path)) {
      problems.push(`${file}: missing`);
      continue;
    }
    const { header, body } = splitHeader(readFileSync(path, "utf-8"));
    const bodyHash = sha256(body);
    const expected = meta.hashes[file];
    if (!expected) {
      problems.push(`${file}: not listed in .source-hashes.json`);
      continue;
    }
    if (bodyHash !== expected) {
      problems.push(`${file}: body hash ${bodyHash.slice(0, 12)}… != recorded ${expected.slice(0, 12)}…`);
    }
    if (!header.includes(expected)) {
      problems.push(`${file}: provenance header does not match the recorded hash`);
    }
  }

  // Optional cross-repository check: only when the workout-cool checkout is present.
  if (existsSync(SOURCE_DIR)) {
    for (const file of ENGINE_FILES) {
      const sourcePath = join(SOURCE_DIR, file);
      if (!existsSync(sourcePath)) {
        continue;
      }
      const sourceHash = sha256(readFileSync(sourcePath, "utf-8"));
      if (meta.hashes[file] !== sourceHash) {
        problems.push(`${file}: out of date versus ${SOURCE_DIR} (rerun pose:sync-engine)`);
      }
    }
    console.log(`[info] cross-repo check ran against ${SOURCE_DIR}`);
  } else {
    console.log("[info] source checkout not available; self-integrity check only");
  }

  if (problems.length > 0) {
    console.error("[fail] engine drift detected:");
    for (const problem of problems) {
      console.error(`  - ${problem}`);
    }
    return 1;
  }
  console.log(`[ok] ${ENGINE_FILES.length} engine files verified`);
  return 0;
}

process.exit(main());
