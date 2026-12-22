import { boundedFetch } from "../catalog/fetch";
import type { PlayableMap } from "./worlds";
import { ARENA } from "../sim/reference";
import { getProject, testFlight } from "../studio/drafts";
import { MAX_SCAN_BYTES, validateSplatBytes } from "./schema";
import { validateMapFile, fileLimits } from "./assets";
import { listLocalMaps } from "./storage";
export { boundedFetch } from "../catalog/fetch";
export interface ScanAsset {
  previewUrl: string;
  detailUrl?: string;
  local: boolean;
}
export interface FlightMap {
  library?: ArrayBuffer;
  manifest: PlayableMap;
  scan?: ScanAsset;
  model?: ArrayBuffer;
  audio?: ArrayBuffer;
  worldSounds?: Record<string, ArrayBuffer>;
  dispose: () => void;
}

export async function loadFlightMap(
  id: string | null,
  signal: AbortSignal,
): Promise<FlightMap> {
  if (!id || id === ARENA.id) return { manifest: ARENA, dispose() {} };
  const saved = await getProject(id);
  signal.throwIfAborted();
  if (saved) return testFlight(saved);
  const row = (await listLocalMaps()).find((row) => row.id === id);
  if (!row) throw new Error("This map is not in this browser. Open your local library to import it again.");
  signal.throwIfAborted();
  const bytes = await row.scan.arrayBuffer();
  validateMapFile(row.model ? "model" : "scan", bytes);
  if (row.audio && row.audio.size > fileLimits.audio) throw new Error("Invalid media file.");
  const audio = await row.audio?.arrayBuffer();
  if (audio) validateMapFile("audio", audio);
  signal.throwIfAborted();
  if (row.model) return { manifest: row.manifest, model: bytes, audio, dispose: () => {} };
  const url = URL.createObjectURL(row.scan);
  return {
    manifest: row.manifest,
    audio,
    scan: { previewUrl: url, local: true },
    dispose: () => URL.revokeObjectURL(url),
  };
}
export async function loadScanBytes(url: string, signal: AbortSignal, progress?: (fraction: number) => void) {
  const bytes = await boundedFetch(url, MAX_SCAN_BYTES, signal, progress);
  validateSplatBytes(bytes);
  return bytes;
}
