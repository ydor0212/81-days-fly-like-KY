/**
 * pose:sync-assets — materialise the offline MediaPipe assets under `public/mediapipe/`.
 *
 * Model: copy from the local workout-pose-lab checkout when available (dev), otherwise
 * download from the official URL with retries. Either way the SHA-256 must match the lock
 * value, otherwise the build fails.
 *
 * WASM: copied from `node_modules/@mediapipe/tasks-vision/wasm` (pinned 1.3.0).
 *
 * Usage: npm run pose:sync-assets
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");

const MODEL_NAME = "pose_landmarker_full.task";
const MODEL_SHA256 = "4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task";

const PUBLIC_DIR = join(ROOT, "public", "mediapipe");
const MODEL_DIR = join(PUBLIC_DIR, "models");
const WASM_DIR = join(PUBLIC_DIR, "wasm");

function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function findLocalModel(): string | null {
  const candidates = [
    process.env.POSE_MODEL_PATH,
    join(ROOT, "..", "workout-pose-lab", "models", MODEL_NAME),
    join(ROOT, "..", "..", "workout-pose-lab", "models", MODEL_NAME),
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function downloadModel(): Promise<void> {
  const target = join(MODEL_DIR, MODEL_NAME);
  const attempts = 3;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      console.log(`[model] downloading (attempt ${attempt}/${attempts})`);
      const response = await fetch(MODEL_URL, { redirect: "follow" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      writeFileSync(target, buffer);
      return;
    } catch (error) {
      if (attempt === attempts) {
        throw new Error(`model download failed after ${attempts} attempts: ${(error as Error).message}`);
      }
      await new Promise((done) => setTimeout(done, 3000 * attempt));
    }
  }
}
function syncWasm(): void {
  const source = join(ROOT, "node_modules", "@mediapipe", "tasks-vision", "wasm");
  if (!existsSync(source)) {
    throw new Error(`missing ${source}; run npm install first`);
  }
  mkdirSync(WASM_DIR, { recursive: true });
  let copied = 0;
  for (const entry of readdirSync(source)) {
    if (!entry.endsWith(".wasm") && !entry.endsWith(".js") && !entry.endsWith(".data")) {
      continue;
    }
    copyFileSync(join(source, entry), join(WASM_DIR, entry));
    copied += 1;
  }
  if (copied === 0) {
    throw new Error(`no wasm/js assets found in ${source}`);
  }
  console.log(`[wasm] copied ${copied} files`);
}

async function main(): Promise<void> {
  mkdirSync(MODEL_DIR, { recursive: true });
  const target = join(MODEL_DIR, MODEL_NAME);

  if (existsSync(target) && sha256File(target) === MODEL_SHA256) {
    console.log("[model] already present and verified, skipping download");
  } else {
    const local = findLocalModel();
    if (local) {
      copyFileSync(local, target);
      console.log(`[model] copied from ${local}`);
    } else {
      await downloadModel();
    }
  }

  const digest = sha256File(target);
  if (digest !== MODEL_SHA256) {
    throw new Error(`model SHA-256 mismatch: expected ${MODEL_SHA256}, got ${digest}`);
  }
  console.log(`[model] verified sha256=${digest} (${statSync(target).size} bytes)`);

  syncWasm();
  writeManifest();
  console.log("[done] public/mediapipe is ready");
}

interface AssetEntry {
  file: string;
  sha256: string;
  bytes: number;
}

function hashDir(root: string, suffix: RegExp): AssetEntry[] {
  if (!existsSync(root)) {
    return [];
  }
  return readdirSync(root)
    .filter((entry) => suffix.test(entry))
    .sort()
    .map((entry) => {
      const full = join(root, entry);
      return { file: entry, sha256: sha256File(full), bytes: statSync(full).size };
    });
}

function writeManifest(): void {
  const manifest = {
    model: { file: MODEL_NAME, sha256: MODEL_SHA256, bytes: statSync(join(MODEL_DIR, MODEL_NAME)).size },
    wasm: hashDir(WASM_DIR, /\.(wasm|js)$/),
    generated_at: new Date().toISOString(),
  };
  const target = join(PUBLIC_DIR, "assets-manifest.json");
  writeFileSync(target, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
  console.log(`[manifest] ${target} (${manifest.wasm.length} wasm assets)`);
}

main().catch((error) => {
  console.error(`[fatal] ${(error as Error).message}`);
  process.exit(1);
});
