import * as T from "three";
import { roundGeometry } from "./primitives";
import { rotation } from "./transforms";
import { grid, blocks, nearby, scenery, type Grid } from "./ground";
import { degrees, parts, type Piece, type MapProjectV3 } from "./project";
import { loadModel } from "../render/load-model";
import { normalized, meshes } from "./models";
import type { Asset } from "./library";

export async function palette(assets: Asset[]) {
  const models = new Map<string, T.Mesh[]>(),
    textures = new Map<string, ImageBitmap>(),
    cleanup: Array<() => void> = [];
  const release = () => cleanup.forEach((fn) => fn());
  try {
    for (const asset of assets) {
      if (asset.type === "model") {
        const model = await loadModel(asset.data);
        cleanup.push(model.dispose);
        models.set(asset.id, meshes(model.scene));
      } else if (asset.type !== "geometry") {
        const image = await createImageBitmap(new Blob([asset.data]));
        textures.set(asset.id, image);
        cleanup.push(() => image.close());
      }
    }
    return { models, textures, release };
  } catch (e) {
    release();
    throw e;
  }
}
export type Palette = Awaited<ReturnType<typeof palette>>;
export function dispose(root: T.Object3D) {
  const materials = new Set<T.Material>(),
    geos = new Set<T.BufferGeometry>();
  root.traverse((obj) => {
    if (obj instanceof T.InstancedMesh) obj.dispose();
    if (obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.Sprite) {
      if (!(obj instanceof T.Sprite)) geos.add(obj.geometry);
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m);
    }
  });
  geos.forEach((g) => g.dispose());
  materials.forEach((m) => {
    if ("map" in m && m.map instanceof T.Texture && m.map.userData.studio) m.map.dispose();
    m.dispose();
  });
}
function texture(image: ImageBitmap | HTMLCanvasElement) {
  const map = new T.CanvasTexture(image);
  map.userData.studio = true;
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}
export function geometry(o: Piece, source?: T.Mesh) {
  if (source) return normalized(source).geometry;
  if (o.hull) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(o.hull.vertices, 3));
    g.setIndex(o.hull.indices);
    g.computeVertexNormals();
    return g;
  }
  switch (o.kind) {
    case "ball":
    case "cone":
    case "cylinder":
      return roundGeometry(o.kind);
    default:
      return new T.BoxGeometry();
  }
}
// Match ProjectColliders.attach even when the visible part has a cut or a model.
function collisionGeometry(o: Piece) {
  if (o.collision === "mesh" && o.hull) return geometry(o);
  if (o.collision === "shape") return geometry({ ...o, hull: undefined });
  return new T.BoxGeometry();
}
export function transform(o: Piece) {
  const { x, y, z } = o.position,
    d = o.dimensions;
  return new T.Matrix4().compose(new T.Vector3(x, y, z), rotation(o), new T.Vector3(d.x, d.y, d.z));
}
export function objects(
  rows: Piece[],
  lib?: Palette,
  selected: string[] = [],
  diagnostic = false,
  simple = false,
  batch = true,
) {
  const root = new T.Group(),
    groups = new Map<string, Piece[]>();
  for (const o of rows) {
    const name = JSON.stringify([
      o.kind,
      o.asset,
      o.part,
      o.hull ? o.id : "",
      o.color,
      o.texture,
      o.repeat,
      o.turn,
      diagnostic ? o.collision : "",
      selected.includes(o.id),
    ]);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(o);
  }
  let triangles = 0;
  for (const items of groups.values()) {
    const o = items[0],
      source = !simple && o.asset ? lib?.models.get(o.asset)?.[o.part ?? 0] : undefined;
    const image = o.texture ? lib?.textures.get(o.texture) : undefined;
    const g = diagnostic && o.collision !== "none" ? collisionGeometry(o) : geometry(o, source);
    triangles += ((g.index?.count ?? g.attributes.position.count) / 3) * (batch ? 1 : items.length);
    if (triangles > 2400000) {
      g.dispose();
      dispose(root);
      throw Error("budget");
    }
    const m =
      !diagnostic && source && !Array.isArray(source.material)
        ? (source.material.clone() as T.MeshStandardMaterial)
        : new T.MeshStandardMaterial({ roughness: 0.84 });
    m.color.multiply(new T.Color(o.color));
    if (image && !diagnostic) {
      m.map = texture(image);
      m.map.repeat.setScalar(o.repeat ?? 1);
      m.map.rotation = (o.turn ?? 0) * degrees;
    }
    if (selected.includes(o.id) && m.emissive) m.emissive.setHex(0x88501b);
    if (diagnostic) {
      m.color.set(o.collision === "none" ? "#9aa4aa" : "#ff5522");
      m.wireframe = true;
    }
    if (items.length > 1 && !simple && batch) {
      const inst = new T.InstancedMesh(g, m, items.length);
      items.forEach((v, i) => inst.setMatrixAt(i, transform(v)));
      inst.userData.ids = items.map((v) => v.id);
      root.add(inst);
    } else
      for (const v of items) {
        const mesh = new T.Mesh(g, simple ? new T.MeshBasicMaterial({ color: m.color }) : m);
        mesh.applyMatrix4(transform(v));
        mesh.userData.id = v.id;
        root.add(mesh);
      }
    if (simple) m.dispose();
  }
  return root;
}
function soil(p: MapProjectV3, lib?: Palette) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d")!,
    scale = 1024 / p.span;
  ctx.fillStyle = "#91ab71";
  ctx.fillRect(0, 0, 1024, 1024);
  for (const s of p.strokes)
    if (s.tool === "paint") {
      const image = s.material.texture && lib?.textures.get(s.material.texture);
      ctx.save();
      const pattern = image && ctx.createPattern(image, "repeat");
      if (pattern && image)
        pattern.setTransform(
          new DOMMatrix().rotate(s.material.turn ?? 0).scale(1024 / image.width / (s.material.repeat ?? 4)),
        );
      ctx.fillStyle = pattern || s.material.color;
      ctx.globalAlpha = Math.min(1, s.strength);
      ctx.beginPath();
      for (const [x, y] of s.points) {
        ctx.moveTo(512 + x * scale + s.radius * scale, 512 - y * scale);
        ctx.arc(512 + x * scale, 512 - y * scale, s.radius * scale, 0, 2 * Math.PI);
      }
      ctx.fill();
      ctx.restore();
    }
  // Fixed texture grain prevents visible flicker after each stroke.
  const pixels = ctx.getImageData(0, 0, 1024, 1024);
  let seed = 47;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const shade = (seed >>> 28) - 8;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += shade;
  }
  ctx.putImageData(pixels, 0, 0);
  return texture(canvas);
}
export function land(p: MapProjectV3, lib?: Palette, simple = false, g: Grid = grid(p)) {
  const group = new T.Group();
  if (p.relief !== "none") {
    const material = simple
      ? new T.MeshBasicMaterial({ color: "#8caa68", side: T.DoubleSide })
      : new T.MeshStandardMaterial({ map: soil(p, lib), side: T.DoubleSide, roughness: 0.97 });
    for (const block of blocks(g, simple)) {
      const geo = new T.BufferGeometry(),
        uv = block.samples.flatMap((s) => [(s % g.side) / g.n, Math.floor(s / g.side) / g.n]);
      geo.setAttribute("position", new T.BufferAttribute(block.vertices, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(new T.BufferAttribute(block.indices, 1));
      geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, material);
      mesh.userData.land = true;
      group.add(mesh);
    }
  }
  if (p.atmosphere.water !== undefined) {
    const water = new T.Mesh(
      new T.PlaneGeometry(p.span, p.span),
      new T.MeshBasicMaterial({ color: "#4c9baa", transparent: true, opacity: 0.65 }),
    );
    water.position.z = p.atmosphere.water;
    group.add(water);
  }
  return group;
}
export function light(p: MapProjectV3) {
  const a = (p.atmosphere.hour * Math.PI) / 12 - Math.PI / 2,
    sun = new T.DirectionalLight("#fff1d2", Math.max(0, Math.sin(a)) * 2.2);
  sun.position.set(Math.cos(a), -0.4, Math.sin(a));
  const lights = new T.Group();
  lights.add(sun, new T.HemisphereLight("#fffcf2", "#d8cbb1", 0.45 + Math.max(0, Math.sin(a)) * 1.6));
  return lights;
}
export function baseTiles(p: MapProjectV3, root: T.Group, simple = false) {
  const tiles = new Map<string, T.Group>();
  return (x: number, y: number) => {
    const next = nearby(p, x, y);
    for (const [k, g] of tiles)
      if (!next.includes(k)) {
        root.remove(g);
        dispose(g);
        tiles.delete(k);
      }
    for (const k of next)
      if (!tiles.has(k)) {
        // SVGRenderer needs real meshes with their individual transforms.
        const group = objects(scenery(p, k), undefined, [], false, simple);
        tiles.set(k, group);
        root.add(group);
      }
  };
}
export function fullScene(p: MapProjectV3, lib?: Palette, simple = false, batch = true) {
  const group = new T.Group();
  group.rotation.x = -Math.PI / 2;
  group.add(land(p, lib, simple), objects(parts(p), lib, [], false, simple, batch));
  if (!simple) group.add(light(p));
  return group;
}
