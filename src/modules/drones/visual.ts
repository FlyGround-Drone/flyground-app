import type { DroneProfile } from "../sim/contracts";
import { visualFor } from "./appearance";
export * from "./appearance";
import { validateAircraftModel } from "@flyground/editor/modules/drones/model";
export async function modelBytes(profile: DroneProfile, tilt: number, signal: AbortSignal, visual = visualFor(profile)) {
  if (!visual?.file || !Number.isFinite(tilt)) return;
  const bytes = await visual.file.arrayBuffer();
  signal.throwIfAborted();
  validateAircraftModel(bytes);
  return bytes;
}
