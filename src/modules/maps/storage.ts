import { createStore, get, update } from "idb-keyval";
import type { MapManifest } from "../sim/contracts";
import { validateMapFile } from "@flyground/editor/modules/maps/assets";
import { MAX_SCAN_BYTES, validateMap } from "@flyground/editor/modules/maps/schema";
export interface LocalMap { id: string; manifest: MapManifest; scan: Blob; model?: boolean; audio?: Blob; cover?: Blob; filename: string; savedAt: string }
// One atomic record enforces the small local quota even across concurrent tabs.
const store = () => createStore("flyground-maps-v1", "maps");
const KEY = "library", MAX_BYTES = 512_000_000, MAX_MAPS = 8;
export function mapBytes(map: LocalMap) {
  return map.scan.size + (map.audio?.size ?? 0) + (map.cover?.size ?? 0) +
    (map.manifest.mesh ? new Blob([JSON.stringify(map.manifest.mesh)]).size : 0);
}
export async function listLocalMaps(): Promise<LocalMap[]> {
  const rows = await get<LocalMap[]>(KEY, store()) ?? [];
  if (!Array.isArray(rows) || rows.length > MAX_MAPS) throw new Error("Local map storage is invalid.");
  return rows.map(row => {
    const manifest = validateMap(row.manifest);
    if (!(row.scan instanceof Blob) || mapBytes(row) > MAX_SCAN_BYTES || manifest.id !== row.id) throw new Error("A saved map is invalid. Remove it before importing again.");
    return { ...row, manifest };
  });
}
export async function saveLocalMap(map: LocalMap) {
  validateMap(map.manifest);
  if (mapBytes(map) > MAX_SCAN_BYTES) throw new Error("A map can contain up to 128 MB of files.");
  validateMapFile(map.model ? "model" : "scan", await map.scan.arrayBuffer());
  if (map.audio) validateMapFile("audio", await map.audio.arrayBuffer());
  if (map.cover) validateMapFile("cover", await map.cover.arrayBuffer());
  await update<LocalMap[]>(KEY, rows => {
    const next = [...(rows ?? []).filter(row => row.id !== map.id), map];
    if (next.length > MAX_MAPS || next.reduce((sum,r)=>sum+mapBytes(r)+JSON.stringify(r.manifest).length*2,0) > MAX_BYTES) throw new Error("Your local map library is full (8 maps / 512 MB). Remove a map and try again.");
    return next;
  }, store());
}
export async function removeLocalMap(id: string) { await update<LocalMap[]>(KEY, rows => (rows ?? []).filter(row => row.id !== id), store()); }
