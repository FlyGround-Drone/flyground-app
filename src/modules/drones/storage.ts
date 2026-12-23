export * from "./library";
import { store, fleetKey, discardDraft, type Hangar, type Row, type Draft } from "./library";
import { get, update } from "idb-keyval";
import { buildSchema } from "./schema";
const key = fleetKey("local");
export async function getHangar(): Promise<Hangar> {
  return { owner: "local", rows: (await get<Row[]>(key, store)) ?? [] };
}
export async function saveDraft(draft: Draft, clear = true) {
  const build = buildSchema.parse({ ...draft.build, savedAt: new Date().toISOString() });
  await update<Row[]>(key, (rows = []) => {
    const row = rows.find(row => row.build.id === build.id);
    if ((row?.tag ?? null) !== draft.expected) throw Error("Aircraft changed in another tab.");
    return [{ build, legacy: draft.legacy, visual: draft.visual, tag: crypto.randomUUID() },
      ...rows.filter(r => r.build.id !== build.id)];
  }, store);
  if (clear) await discardDraft(draft.owner);
  return getHangar();
}
export async function removeBuild(id: string, owner: string, tag: string) {
  await update<Row[]>(fleetKey(owner), (rows = []) => {
    if (rows.find(row => row.build.id === id)?.tag !== tag) throw Error("Aircraft changed in another tab.");
    return rows.filter(r => r.build.id !== id);
  }, store);
  return getHangar();
}
