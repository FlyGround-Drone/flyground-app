import { get, set } from "idb-keyval";
import { defaults, librarySchema, type OsdSettings } from "./profiles";

const key = "flyground.osd.local.v1";
export type SavedOsd = { owner: string | null; settings: OsdSettings; revision: number; offline?: boolean };
export const guest: SavedOsd = { owner: "local", settings: defaults, revision: 0 };
export async function loadOsd(id: string | null, signal: AbortSignal): Promise<SavedOsd> {
  const local = await get(key);
  signal.throwIfAborted();
  return local && local.owner === id ? librarySchema.parse(local) : guest;
}
export async function saveOsd(source: SavedOsd, settings: OsdSettings): Promise<SavedOsd> {
  const next = librarySchema.parse({ owner: "local", revision: source.revision + 1, settings });
  await set(key, next);
  return next;
}
