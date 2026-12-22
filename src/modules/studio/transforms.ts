import { Euler, Group, Quaternion, Vector3 } from "three";
import type { Vec3 } from "../maps/contracts";
import { degrees, pointAt, type Piece } from "./project";

export type Delta = { move: Vec3; rotate?: Quaternion; scale: Vec3 };
type Angles = Pick<Piece, "roll" | "pitch" | "yaw">;

export function rotation({ roll, pitch, yaw }: Angles) {
  return new Quaternion().setFromEuler(new Euler(roll * degrees, -pitch * degrees, yaw * degrees, "ZYX"));
}

// A shared parent can stretch along the pieces' axes when they are aligned.
// Different orientations would introduce shear that a Piece cannot store.
export function resizeFrame(active: Piece[]) {
  const frame = rotation(active[0]);
  const uniform = active.some((o) => Math.abs(rotation(o).dot(frame)) < 1 - 1e-12);
  const min = new Vector3(),
    max = new Vector3(Infinity, Infinity, Infinity);
  for (const o of active) {
    for (const axis of ["x", "y", "z"] as const) {
      min[axis] = Math.max(min[axis], 0.005 / o.dimensions[axis]);
      max[axis] = Math.min(max[axis], 2000 / o.dimensions[axis]);
    }
  }
  if (uniform) {
    min.setScalar(Math.max(min.x, min.y, min.z));
    max.setScalar(Math.min(max.x, max.y, max.z));
  }
  function constrain(scale: Vector3) {
    for (const k of ["x", "y", "z"] as const) {
      if (!Number.isFinite(scale[k])) scale[k] = 1;
    }
    if (uniform) {
      const factor = scale.toArray().reduce((a, b) => (Math.abs(b - 1) > Math.abs(a - 1) ? b : a));
      scale.setScalar(factor);
    }
    return scale.clamp(min, max);
  }
  return { frame, uniform, constrain };
}

export function selectionHandle(shapes: Group, pivot: Vec3, frame?: Quaternion) {
  const handle = new Group();
  handle.position.copy(pivot);
  if (frame) handle.quaternion.copy(frame);
  // Preserve the initial pose in the project's ENU frame before mounting it.
  handle.attach(shapes);
  return handle;
}

export function changed(o: Piece, pivot: Vec3, { move, rotate, scale }: Delta): Piece {
  if (o.locked) return o;
  const offset = new Vector3().copy(o.position).sub(pivot);
  if (scale.x === scale.y && scale.y === scale.z) offset.multiplyScalar(scale.x);
  else {
    const frame = rotation(o);
    offset.applyQuaternion(frame.clone().invert()).multiply(scale).applyQuaternion(frame);
  }
  let angles: Angles | undefined;
  if (rotate) {
    // The gizmo acts on the parent. Apply its rotation in the same frame
    // to both the part's offset from the pivot and its local orientation.
    offset.applyQuaternion(rotate);
    const e = new Euler().setFromQuaternion(rotation(o).premultiply(rotate), "ZYX");
    angles = { roll: e.x / degrees, pitch: -e.y / degrees, yaw: e.z / degrees };
  }
  const pos = offset.add(pivot).add(move);
  const size = new Vector3().copy(o.dimensions).multiply(scale);
  return {
    ...o,
    ...angles,
    position: pointAt(pos.x, pos.y, pos.z),
    dimensions: pointAt(size.x, size.y, size.z),
  };
}

// Numeric fields specify an absolute orientation of the first selected part.
export function orientSelection(anchor: Piece, value: Vec3) {
  const target = { roll: value.x, pitch: value.y, yaw: value.z };
  const rotate = rotation(target).multiply(rotation(anchor).invert());
  return (o: Piece) => {
    if (o.locked) return o;
    if (o.id === anchor.id) return { ...o, ...target };
    return changed(o, anchor.position, { move: pointAt(), rotate, scale: pointAt(1, 1, 1) });
  };
}
