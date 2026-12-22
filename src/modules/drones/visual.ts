import type { DroneProfile } from "../sim/contracts";
import { maxAircraftBytes, validateAircraftModel } from "./model";
import type { Alignment, Appearance } from "./hangar";
import { frames, stockParts } from "./parts";

export interface Visual {
  appearance?: Appearance;
  file?: Blob;
  alignment?: Alignment;
  resourceId?: string;
  unavailable?: boolean;
  owner?: string;
}
// UI-only sidecars keep file data out of physics, worker messages and replay snapshots.
const visuals = new WeakMap<DroneProfile, Visual>();
export function withVisual(profile: DroneProfile, visual: Visual) {
  visuals.set(profile, visual);
}
export function visualFor(profile: DroneProfile) {
  return visuals.get(profile);
}
export function stockModel(profile: DroneProfile, tilt: number) {
  const parts = profile.parts;
  if (!parts || frames[parts.model].tilt !== tilt) return;
  const stock = stockParts(parts.model);
  if ((Object.keys(stock) as (keyof typeof stock)[]).every((k) => parts[k] === stock[k])) return parts.model;
}
export async function modelBytes(profile: DroneProfile, tilt: number, signal: AbortSignal, visual = visualFor(profile)) {
  if (!visual?.file || !Number.isFinite(tilt)) return;
  const bytes = await visual.file.arrayBuffer();
  signal.throwIfAborted();
  validateAircraftModel(bytes);
  return bytes;
}
export async function importVisual(files: File[]) {
  if (files.length > 128 || files.reduce((total, file) => total + file.size, 0) > maxAircraftBytes)
    throw new Error("Aircraft model too large.");
  const bytes =
    files.length === 1 && /\.glb$/i.test(files[0].name)
      ? await files[0].arrayBuffer()
      : await (await import("../studio/models")).embed(files, maxAircraftBytes);
  validateAircraftModel(bytes);
  return new Blob([bytes], { type: "model/gltf-binary" });
}

export async function prepareChase(profile: DroneProfile, tilt: number, signal: AbortSignal) {
  const visual = visualFor(profile);
  if (visual?.file || !(visual?.appearance?.custom || (profile.catalog && !visual?.appearance))) return;
  const bytes = await modelBytes(profile, tilt, signal, visual);
  if (bytes) withVisual(profile, { ...visual, unavailable: false, file: new Blob([bytes]) });
}
