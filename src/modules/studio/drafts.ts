import { readDraft, localDraft, type LoadedDraft } from "./local-drafts";
import { validateMap } from "@flyground/editor/modules/maps/schema";
import type { Draft } from "@flyground/editor/modules/studio/document";
import { createStore, del, get, set, values } from "idb-keyval";
export * from "@flyground/editor/modules/studio/document";

const projects = createStore("flyground-projects-v1", "maps");
export function getProject(id: string) { return get<Draft>(id, projects); }
export function listProjects() { return values<Draft>(projects); }
export function deleteProject(id: string) { return del(id, projects); }
export function saveProject(d: Draft) {
  validateMap(d.manifest);
  return set(d.id, d, projects);
}

export async function openDraft(
  user: string,
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<LoadedDraft | undefined> {
  signal.throwIfAborted();
  const id = params.get("id"),
    draft = params.get("draft");
  if (draft) return readDraft(user, draft);
  if (id) {
    const saved = await getProject(id);
    if (saved) return saved;
    return localDraft(id);
  }
}
export const restoreSnapshot: (snapshot: Draft, current: Draft) => Draft = snapshot => snapshot;
export { testFlight } from "./local-drafts";
