import { createStore, del, get, set, update } from "idb-keyval";
import { buildSchema, storedBuildSchema, readBuild, type DroneBuild } from "./schema";
import { catalog, defaultDrone } from "@/modules/catalog/state";
import type { AircraftRecord } from "./hangar";
import { withVisual, type Visual } from "@/modules/drones/visual";
import { getHangar } from "@/modules/drones/storage";
import { missingBuild } from "@/platform/builds";

export const store = createStore("flyground-drones-v1", "builds");
export type Pending = {
  expected: string | null;
  deleted?: boolean;
  visual?: Visual;
  conflict?: boolean;
  remoteTag?: string | null;
  remoteName?: string;
};
type Legacy = Extract<AircraftRecord["build"], { version: 1 }>;
export type Row = Omit<AircraftRecord, "build"> & {
  build: DroneBuild;
  legacy?: Legacy;
  visual?: Visual;
  pending?: Pending;
};
export function importedCopy(input: unknown) {
  const build = personalCopy(readBuild(input));
  const parsed = storedBuildSchema.parse(input);
  const legacy =
    parsed.version === 1
      ? { ...parsed, id: build.id, revision: 1, profile: { ...parsed.profile, id: build.id } }
      : undefined;
  return { build, legacy };
}
export type Hangar = { owner: string | null; rows: Row[]; offline?: boolean; failure?: string };
export type Draft = {
  build: DroneBuild;
  legacy?: Legacy;
  visual?: Visual;
  expected: string | null;
  owner: string | null;
};
export const fleetKey = (id: string) => "fleet:" + id;
const draftKey = (id: string | null) => "draft:" + (id ?? "guest");
export function builtinBuild(id?: string) {
  const entry = id ? catalog.drones.find((d) => d.id === id) : defaultDrone();
  if (!entry) throw new Error("This aircraft is no longer available.");
  return structuredClone(entry.build);
}
export function personalCopy(input: DroneBuild) {
  const id = "local-" + crypto.randomUUID();
  return buildSchema.parse({
    ...input,
    id,
    revision: 1,
    profile: { ...input.profile, id, confidence: "experimental" },
  });
}
export function visualOf(row: Row, owner?: string | null): Visual {
  return { ...(row.pending?.visual ?? row.visual), appearance: row.appearance, owner: owner ?? undefined };
}
export function available(fleet: Hangar) {
  return fleet.rows
    .filter((row) => !row.pending?.deleted)
    .map((row) => {
      withVisual(row.build.profile, visualOf(row, fleet.owner));
      return row.build;
    });
}
export async function listBuilds() {
  return available(await getHangar());
}
export async function loadBuild(id?: string) {
  if (!id || !id.startsWith("local-")) return builtinBuild(id);
  const build = (await listBuilds()).find((b) => b.id === id);
  if (!build) throw new Error(missingBuild);
  if (build.needsReview) throw new Error("Review and save this aircraft in the workshop before flying.");
  return build;
}
export async function writeDraft(draft: Draft) {
  await set(draftKey(draft.owner), draft, store);
}
export async function draftFor(id: string | null) {
  return get<Draft>(draftKey(id), store);
}
export async function discardDraft(id: string | null) {
  await del(draftKey(id), store);
}
export async function exportBuild(id: string) {
  if (!id.startsWith("local-")) return JSON.stringify(builtinBuild(id), null, 2);
  const row = (await getHangar()).rows.find((r) => r.build.id === id);
  if (!row) throw new Error(missingBuild);
  return JSON.stringify(row.legacy ?? row.build, null, 2);
}
const favoriteKey = "favorites";
export async function listFavorites(): Promise<string[]> {
  const value = await get<unknown>(favoriteKey, store);
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((id) => typeof id === "string"))
    throw new Error("Saved favorites could not be read.");
  return value;
}
export async function saveFavorites(ids: string[]) {
  await update(favoriteKey, () => ids, store);
}
