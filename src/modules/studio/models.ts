import * as T from "three";
import { validateModel } from "../maps/model";
import { MAX_SCAN_BYTES } from "../maps/schema";
import { loadModel } from "../render/load-model";
import { key, pointAt, type Piece } from "./project";
import type { Asset } from "./library";
import type { ManifoldToplevel } from "manifold-3d";
const align = (n: number) => Math.ceil(n / 4) * 4;
// Resolve only the files chosen together. The original document never reaches
// GLTFLoader. One GLB then passes the same structural checks as a direct import.
export async function embed(files: File[], maxBytes = MAX_SCAN_BYTES) {
  const file = files.find((f) => /\.gltf$/i.test(f.name));
  if (!file || file.size > 2e6 || files.reduce((s, f) => s + f.size, 0) > maxBytes)
    throw Error("budget");
  const doc = JSON.parse(await file.text());
  const chunks: Uint8Array[] = [];
  let total = 0;
  async function append(uri: string) {
    if (!uri || typeof uri !== "string" || (!uri.startsWith("data:") && /^[a-z]+:|^[/\\]|\.\./i.test(uri)))
      throw Error("uri");
    const name = decodeURIComponent(uri.split("/").pop()!);
    const matches = files.filter((f) => f.name === name);
    const length = uri.startsWith("data:") ? uri.length : matches.length === 1 ? matches[0].size : 0;
    if (!length || total + align(length) > maxBytes) throw Error("file");
    const data = uri.startsWith("data:")
      ? Uint8Array.from(atob(uri.split(",")[1]), (s) => s.charCodeAt(0))
      : new Uint8Array(await matches[0].arrayBuffer());
    const byteOffset = total;
    total += align(data.byteLength);
    chunks.push(data);
    return { buffer: 0, byteOffset, byteLength: data.length };
  }
  const offsets = [];
  if (doc.buffers.length > 64 || doc.bufferViews.length > 8192 || doc.images?.length > 64)
    throw Error("budget");
  for (const buffer of doc.buffers) {
    const entry = await append(buffer.uri);
    if (entry.byteLength !== buffer.byteLength) throw Error("size");
    offsets.push(entry.byteOffset);
  }
  for (const v of doc.bufferViews) {
    v.byteOffset = (v.byteOffset ?? 0) + offsets[v.buffer];
    v.buffer = 0;
  }
  for (const image of doc.images ?? [])
    if (image.uri) {
      image.bufferView = doc.bufferViews.push(await append(image.uri)) - 1;
      image.mimeType ??=
        /png/i.test(image.uri.slice(0, 32)) || /\.png$/i.test(image.uri) ? "image/png" : "image/jpeg";
      delete image.uri;
    }
  doc.buffers = [{ byteLength: total }];
  const json = new TextEncoder().encode(JSON.stringify(doc)),
    n = align(json.length);
  if (28 + n + total > maxBytes) throw Error("budget");
  const buffer = new ArrayBuffer(28 + n + total),
    bytes = new Uint8Array(buffer),
    view = new DataView(buffer);
  [0x46546c67, 2, buffer.byteLength, n, 0x4e4f534a].forEach((v, i) => view.setUint32(4 * i, v, true));
  bytes.fill(32, 20, 20 + n);
  bytes.set(json, 20);
  view.setUint32(20 + n, total, true);
  view.setUint32(24 + n, 0x004e4942, true);
  let at = 28 + n;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += align(chunk.length);
  }
  validateModel(buffer);
  return buffer;
}
export function geometryHull(geo: T.BufferGeometry) {
  const pos = geo.getAttribute("position");
  if (pos.count > 12000 || (geo.index?.count ?? pos.count) > 36000) return;
  const vertices: number[] = [],
    indices = geo.index ? Array.from(geo.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  for (let i = 0; i < pos.count; i++)
    vertices.push(
      ...new T.Vector3()
        .fromBufferAttribute(pos, i)
        .toArray()
        .map((n) => Math.round(n * 1e5) / 1e5),
    );
  return { vertices, indices };
}
export function normalized(mesh: T.Mesh) {
  const geometry = mesh.geometry
    .clone()
    .applyMatrix4(mesh.matrixWorld)
    .rotateX(Math.PI / 2);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!,
    center = bounds.getCenter(new T.Vector3()),
    d = bounds.getSize(new T.Vector3()).max(new T.Vector3(0.01, 0.01, 0.01));
  geometry.translate(-center.x, -center.y, -center.z).scale(1 / d.x, 1 / d.y, 1 / d.z);
  if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
  return { geometry, center, d };
}
export function meshes(scene: T.Object3D) {
  const result: T.Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((m) => {
    if (m instanceof T.Mesh) result.push(m);
  });
  return result;
}
export async function importPieces(data: ArrayBuffer, at = pointAt(), preserve = false) {
  validateModel(data);
  const model = await loadModel(data),
    asset: Asset = { id: key(), type: "model", data };
  try {
    const source = meshes(model.scene),
      group = key();
    const bounds = new T.Box3().setFromObject(model.scene, true),
      offset = bounds.getCenter(new T.Vector3());
    let remaining = 6000;
    const objects = source.map((mesh, part): Piece => {
      const { geometry, center, d } = normalized(mesh);
      if (!preserve) center.sub(new T.Vector3(offset.x, -offset.z, bounds.min.y));
      const hull = geometryHull(geometry);
      geometry.dispose();
      const precise = hull && hull.indices.length / 3 <= remaining;
      if (precise) remaining -= hull.indices.length / 3;
      return {
        id: key(),
        group,
        part,
        asset: asset.id,
        kind: "asset",
        name: mesh.name.slice(0, 80),
        position: pointAt(center.x + at.x, center.y + at.y, center.z + at.z),
        dimensions: pointAt(d.x, d.y, d.z),
        yaw: 0,
        pitch: 0,
        roll: 0,
        color: "#ffffff",
        collision: precise ? "mesh" : "box",
        hull: precise ? hull : undefined,
      };
    });
    return { objects, asset };
  } finally {
    model.dispose();
  }
}
let modulePromise: Promise<ManifoldToplevel> | undefined;
export async function opening(o: Piece, width: number, height: number, sill: number) {
  const path = "/studio/manifold.js";
  const mod = await (modulePromise ??= import(/* webpackIgnore: true */ path).then(async (m) => {
    const lib: ManifoldToplevel = await m.default();
    lib.setup();
    return lib;
  }));
  const { x, y, z } = o.dimensions,
    alongX = x >= y;
  if (width >= Math.max(x, y) || height + sill >= z) throw Error("opening");
  const m = o.hull;
  if (!m && o.kind !== "box") throw Error("mesh");
  const solid = m
    ? new mod.Manifold(
        new mod.Mesh({
          numProp: 3,
          vertProperties: new Float32Array(m.vertices),
          triVerts: new Uint32Array(m.indices),
        }).merge(),
      )
    : mod.Manifold.cube(1, true);
  const blade = mod.Manifold.cube(
    [alongX ? width / x : 2, alongX ? 2 : width / y, (height + (sill ? 0 : 0.01)) / z],
    true,
  );
  const positioned = blade.translate(0, 0, -0.5 + (sill + height / 2 - (sill ? 0 : 0.005)) / z),
    result = solid.subtract(positioned);
  try {
    if (result.isEmpty() || result.volume() >= solid.volume() - 1e-8) throw Error("cut");
    const shape = result.getMesh();
    return {
      ...o,
      kind: "box" as const,
      asset: undefined,
      part: undefined,
      collision: "mesh" as const,
      hull: { vertices: Array.from(shape.vertProperties), indices: Array.from(shape.triVerts) },
    };
  } finally {
    result.delete();
    positioned.delete();
    blade.delete();
    solid.delete();
  }
}
