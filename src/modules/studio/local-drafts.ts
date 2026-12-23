import { Quaternion } from "three";
import { alignmentQuaternion, IDENTITY_TRANSFORM } from "@flyground/editor/modules/maps/geometry";
import { changed } from "@flyground/editor/modules/studio/transforms";
import { type LocalMap, listLocalMaps } from "../maps/storage";
import { validateMap, validateSplatBytes } from "@flyground/editor/modules/maps/schema";
import type { FlightMap } from "@/modules/maps/load";
import type { MapManifest } from "../sim/contracts";
import { pointAt } from "@flyground/editor/modules/studio/project";
import { pack, unpack } from "@flyground/editor/modules/studio/library";
import { importPieces } from "@flyground/editor/modules/studio/models";
import { blank, drafts, type Draft } from "@flyground/editor/modules/studio/document";
// A standalone collision file has no part IDs. Confirm its replacement before
// the editor mounts or autosaves. The flag never enters the saved project.
export type LoadedDraft = Draft & { replacesCollision?: boolean };
export async function convert(source: MapManifest, model?: ArrayBuffer): Promise<LoadedDraft> {
  const d = blank(source.name);
  const p = source.studio ?? {
    ...d.manifest.studio,
    relief: "none" as const,
    starts: [{ ...d.manifest.studio.starts[0], position: source.spawn }],
  };
  d.manifest = { ...source, id: d.id, studio: p };
  if (model) {
    const { objects, asset } = await importPieces(model, undefined, true);
    const t = source.transform ?? IDENTITY_TRANSFORM;
    const q = alignmentQuaternion(t);
    // importPieces baked Rx(90°) into both centers and vertices. Undo it
    // in the source frame before applying the saved world alignment.
    const delta = {
      move: t.offset,
      rotate: new Quaternion(q.x, q.y, q.z, q.w).multiply(new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)),
      scale: pointAt(t.scale, t.scale, t.scale),
    };
    d.manifest.studio = {
      ...p,
      objects: [...p.objects, ...objects.map((piece) => changed(piece, pointAt(), delta))],
    };
    delete d.manifest.mesh;
    delete d.manifest.softwareMesh;
    d.assets.push(asset);
    if (source.mesh || source.softwareMesh) return { ...d, replacesCollision: true };
  }
  return d;
}
export async function readDraft(user: string, draft: string) {
  const d = (await drafts(user)).find((d) => d.id === draft);
  if (!d) throw Error("missing");
  validateMap(d.manifest);
  if (d.assets.length) unpack(await pack(d.assets).arrayBuffer());
  return d;
}
export async function localDraft(id: string) {
  const row: LocalMap | undefined = (await listLocalMaps()).find((r) => r.id === id);
  if (!row) throw Error("missing");
  const d = await convert(row.manifest, row.model ? await row.scan.arrayBuffer() : undefined);
  return { ...d, scan: row.model ? undefined : row.scan, audio: row.audio, cover: row.cover };
}
export async function testFlight(d: Draft, hosted?: FlightMap["hosted"]): Promise<FlightMap> {
  const manifest = validateMap(d.manifest),
    library = d.assets.length ? await pack(d.assets).arrayBuffer() : undefined;
  if (library) unpack(library);
  if (d.scan) validateSplatBytes(await d.scan.arrayBuffer());
  const url = d.scan && URL.createObjectURL(d.scan);
  return {
    manifest,
    ...(hosted ? { hosted } : {}),
    library,
    scan: url ? { previewUrl: url, local: true } : undefined,
    audio: await d.audio?.arrayBuffer(),
    dispose() {
      if (url) URL.revokeObjectURL(url);
    },
  };
}
