import { createStore, get, update } from "idb-keyval";
import { readReplay, type Replay } from "./contracts";
const store = createStore("flyground-replays-v1", "replays"), KEY = "library";
export const MAX_REPLAY_BYTES = 12_000_000;
export async function listReplays(): Promise<Replay[]> {
  const rows = await get<unknown[]>(KEY, store) ?? [];
  if (!Array.isArray(rows) || rows.length > 6) throw new Error("Replay storage is invalid.");
  return rows.map(readReplay);
}
export async function saveReplay(input: Replay) {
  const replay = readReplay(input);
  if (JSON.stringify(replay).length * 2 > MAX_REPLAY_BYTES) throw new Error("Replay exceeds the 12 MB local budget.");
  await update<Replay[]>(KEY, rows => {
    const next = [...(rows ?? []).filter(r => r.id !== replay.id), replay];
    if (next.length > 6 || JSON.stringify(next).length * 2 > 40_000_000) throw new Error("Replay storage is full (6 recordings / 40 MB). Export and remove a recording first.");
    return next;
  }, store);
}
export async function removeReplay(id: string) { await update<Replay[]>(KEY, rows => (rows ?? []).filter(row => row.id !== id), store); }
