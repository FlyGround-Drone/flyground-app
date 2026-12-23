import * as T from "three";
import { loadModel } from "@flyground/editor/modules/render/load-model";
import { neutral, type Alignment } from "../drones/hangar";
import { visualFor } from "@/modules/drones/visual";
import type { DroneProfile } from "../sim/contracts";

export async function fittedModel(bytes: ArrayBuffer, profile: DroneProfile, alignment: Alignment = neutral) {
  const model = await loadModel(bytes);
  const root = new T.Group();
  const deg = Math.PI / 180;
  const pivot = new T.Group();
  pivot.rotation.set(alignment.roll * deg, alignment.yaw * deg, alignment.pitch * deg, "YZX");
  pivot.add(model.scene);
  root.add(pivot);
  const bounds = new T.Box3().setFromObject(pivot);
  const size = bounds.getSize(new T.Vector3());
  const span = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(span) || span < 1e-6) {
    model.dispose();
    throw new Error("Empty aircraft model.");
  }
  pivot.position.copy(bounds.getCenter(new T.Vector3())).negate();
  const h = profile.collisionHalfExtents;
  root.scale.setScalar((alignment.scale * 2 * Math.max(h.x, h.y)) / span);
  return { root, dispose: model.dispose };
}

// Only already prepared bytes can be attached in a viewport. Keep the native
// rig alive and hidden so the camera and motor updates remain independent.
export function attachAppearance(drone: T.Group, profile: DroneProfile, redraw: () => void) {
  const visual = visualFor(profile);
  if (!visual?.file) return;
  let closed = false;
  let release: (() => void) | undefined;
  const children = [...drone.children];
  void visual.file
    .arrayBuffer()
    .then((bytes) => fittedModel(bytes, profile, visual.alignment ?? visual.appearance))
    .then((model) => {
      if (closed) return model.dispose();
      const mount = new T.Group();
      mount.scale.setScalar(1 / drone.scale.x);
      mount.add(model.root);
      for (const child of children) child.visible = false;
      drone.add(mount);
      release = () => {
        drone.remove(mount);
        model.dispose();
        for (const child of children) child.visible = true;
      };
      redraw();
    })
    .catch(() => {
      /* The procedural airframe remains available. */
    });
  return () => {
    closed = true;
    release?.();
  };
}
