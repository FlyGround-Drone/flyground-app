import * as T from "three";

// SVG has no depth buffer and creates paths for every visible triangle.
// Cluster close vertices on each rigid part, keeping the native colours,
// pivots and silhouette without sending thousands of screws to the DOM.
function cluster(source: T.BufferGeometry, pitch: number) {
  const { position, normal, color } = source.attributes;
  const cells = new Map<string, number>();
  const points: T.Vector3[] = [],
    counts: number[] = [],
    ids: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, i);
    const key = [p.x, p.y * 1.6, p.z].map((v) => Math.round(v / pitch)).join();
    let id = cells.get(key);
    if (id === undefined) {
      id = points.length;
      cells.set(key, id);
      points.push(p);
      counts.push(1);
    } else {
      points[id].add(p);
      counts[id]++;
    }
    ids.push(id);
  }
  points.forEach((v, i) => v.divideScalar(counts[i]));
  const vertices: number[] = [],
    tints: number[] = [];
  const drawn = new Set<number>();
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i],
      b = ids[i + 1],
      c = ids[i + 2];
    if (a === b || a === c || b === c) continue;
    const min = Math.min(a, b, c),
      max = Math.max(a, b, c);
    const key = (min * points.length + a + b + c - min - max) * points.length + max;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const light = 0.78 + 0.23 * normal.getY(i) + 0.08 * normal.getX(i);
    for (const id of [a, b, c]) {
      const v = points[id];
      vertices.push(v.x, v.y, v.z);
      tints.push(light * color.getX(i), light * color.getY(i), light * color.getZ(i));
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  geo.computeVertexNormals();
  return geo;
}

export function simplifyForSvg(rig: T.Group, spanMm: number) {
  rig.traverse((object) => {
    if (!(object instanceof T.Mesh) || !object.geometry.hasAttribute("color")) return;
    const { material, geometry } = object;
    const rotor = object.parent?.userData.blades;
    const pivot = object.parent === rig.userData.gimbal;
    object.geometry = cluster(geometry, spanMm / (rotor ? 48 : pivot ? 52 : 21));
    object.material = new T.MeshBasicMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      transparent: material.transparent,
      opacity: material.opacity,
    });
    material.dispose();
    geometry.dispose();
  });
}
