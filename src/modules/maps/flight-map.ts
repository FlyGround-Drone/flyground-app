import type { PlayableMap } from "@/modules/maps/worlds";
import { validateMapFile, fileLimits } from "@flyground/editor/modules/maps/assets";
import { listLocalMaps } from "./storage";
export { boundedFetch } from "@flyground/editor/modules/catalog/fetch";
import type { ScanAsset } from "@flyground/editor/modules/maps/scan";
export { loadScanBytes, type ScanAsset } from "@flyground/editor/modules/maps/scan";
export interface FlightMap {
  library?: ArrayBuffer;
  hosted?: { id: string; revision: number };
  manifest: PlayableMap;
  scan?: ScanAsset;
  model?: ArrayBuffer;
  audio?: ArrayBuffer;
  worldSounds?: Record<string, ArrayBuffer>;
  dispose: () => void;
}

export async function localFlightMap(id: string, signal: AbortSignal): Promise<FlightMap> {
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
