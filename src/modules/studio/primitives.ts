import { ConeGeometry, CylinderGeometry, SphereGeometry } from "three";

export type RoundKind = "ball" | "cone" | "cylinder";

// Unit dimensions in ENU. Rendering and nonuniform collision shapes share
// the same segmentation and axis conventions.
export function roundGeometry(kind: RoundKind) {
  switch (kind) {
    case "ball":
      return new SphereGeometry(0.5, 12, 8);
    case "cone":
      return new ConeGeometry(0.5, 1, 16).rotateX(Math.PI / 2);
    case "cylinder":
      return new CylinderGeometry(0.5, 0.5, 1, 24).rotateX(Math.PI / 2);
  }
}
