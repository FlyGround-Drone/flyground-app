import RAPIER from "@dimforge/rapier3d-compat";
import type { Vec3 } from "../maps/contracts";
import { alignmentQuaternion, multiplyQuaternion } from "../maps/geometry";
import { roundGeometry, type RoundKind } from "./primitives";
import { blocks, grid, nearby, scenery } from "./ground";
import { parts, pointAt, type MapProjectV3, type Piece } from "./project";

export function orientation(o: Piece) {
  const rotation = (v: Vec3) => alignmentQuaternion({ scale: 1, offset: pointAt(), rotation: v });
  return multiplyQuaternion(
    rotation(pointAt(0, 0, o.yaw)),
    multiplyQuaternion(rotation(pointAt(0, -o.pitch)), rotation(pointAt(o.roll))),
  );
}
function stretchedShape(kind: RoundKind, { x, y, z }: Vec3) {
  const mesh = roundGeometry(kind).scale(x, y, z);
  const vertices = new Float32Array(mesh.attributes.position.array);
  const hull = RAPIER.ColliderDesc.convexHull(vertices);
  const shape = hull ?? RAPIER.ColliderDesc.trimesh(vertices, new Uint32Array(mesh.index!.array));
  mesh.dispose();
  return shape;
}

export class ProjectColliders {
  private tiles = new Map<string, RAPIER.Collider[]>();
  private stamp = "";
  constructor(
    private world: RAPIER.World,
    private project: MapProjectV3,
    spawn: Vec3,
  ) {
    if (project.relief !== "none")
      for (const { vertices, indices } of blocks(grid(project)))
        world.createCollider(
          RAPIER.ColliderDesc.trimesh(vertices, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(
            0.65,
          ),
        );
    for (const o of parts(project)) if (o.collision !== "none") this.attach(o);
    this.update(spawn);
  }
  private attach(o: Piece) {
    const { x, y, z } = o.dimensions,
      p = o.position;
    let rotation = orientation(o);
    let shape = RAPIER.ColliderDesc.cuboid(x / 2, y / 2, z / 2);
    if (o.collision === "shape" && o.kind === "ball") {
      shape = x === y && y === z ? RAPIER.ColliderDesc.ball(x / 2) : stretchedShape(o.kind, o.dimensions);
    }
    if (o.collision === "shape" && (o.kind === "cylinder" || o.kind === "cone")) {
      if (x !== y) shape = stretchedShape(o.kind, o.dimensions);
      else {
        shape =
          o.kind === "cylinder"
            ? RAPIER.ColliderDesc.cylinder(z / 2, x / 2)
            : RAPIER.ColliderDesc.cone(z / 2, x / 2);
        // Only Rapier's native round primitives use the Y axis for height.
        rotation = multiplyQuaternion(rotation, { x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 });
      }
    }
    if (o.collision === "mesh" && o.hull) {
      const factors = [x, y, z];
      shape = RAPIER.ColliderDesc.trimesh(
        new Float32Array(o.hull.vertices.map((a, i) => a * factors[i % 3])),
        new Uint32Array(o.hull.indices),
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
      );
    }
    return this.world.createCollider(
      shape.setTranslation(p.x, p.y, p.z).setRotation(rotation).setFriction(0.6),
    );
  }
  update(p: Vec3) {
    if (!this.project.world) return;
    const keys = nearby(this.project, p.x, p.y),
      stamp = keys.join();
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    for (const [k, list] of this.tiles)
      if (!keys.includes(k)) {
        for (const c of list) this.world.removeCollider(c, false);
        this.tiles.delete(k);
      }
    for (const k of keys)
      if (!this.tiles.has(k))
        this.tiles.set(
          k,
          scenery(this.project, k)
            .filter((o) => o.collision !== "none")
            .map((o) => this.attach(o)),
        );
  }
}
