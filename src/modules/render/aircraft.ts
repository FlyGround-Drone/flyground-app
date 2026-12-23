import { customModel } from "@/platform/renderer";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { DroneProfile } from "../sim/contracts";

// Body axes in the display group: +X forward, +Y up, +Z right.
export function aircraft(profile: DroneProfile,detail=true,tilt?:number) {
  const custom = customModel(profile, detail, tilt);
  if (custom) return custom;
  const { collisionHalfExtents: h } = profile;
  const drone = new T.Group(),
    body = new T.Group();
  const scale = h.x / 0.13;
  const accent = profile.id.startsWith("air")
    ? "#6de3cf"
    : profile.id.startsWith("cine")
      ? "#ffc55f"
      : profile.id.startsWith("assisted")
        ? "#eaeadd"
        : "#ff6626";
  const carbon = "#1e2528",
    black = "#101418",
    steel = "#819195";
  function part(geometry: T.BufferGeometry, x: number, y: number, z: number, color: string, parent = body) {
    const material = new T.MeshStandardMaterial({
      color,
      roughness: 0.43,
      metalness: color === steel ? 0.45 : 0.06,
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function box(x: number, y: number, z: number, w: number, d: number, t: number, color: string, r = 0.0015) {
    return part(new RoundedBoxGeometry(w, d, t, 2, r), x, y, z, color);
  }
  function cylinder(x: number, y: number, z: number, r: number, d: number, color: string) {
    return part(new T.CylinderGeometry(r, r, d, 20), x, y, z, color);
  }
  for (const sign of [-1, 1]) {
    box(0, 0.012 * sign, 0, 0.131, 0.004, 0.046, carbon);
    for (const x of [-0.052, -0.026, 0.018, 0.052]) {
      cylinder(x, 0, sign * 0.019, 0.003, 0.026, accent);
      cylinder(x, 0.015, sign * 0.019, 0.0023, 0.003, steel);
    }
    box(0.051, 0.008, sign * 0.019, 0.032, 0.04, 0.004, carbon, 0.003).rotation.z = 0.15;
    box(-0.068, 0.011, sign * 0.011, 0.049, 0.004, 0.004, black).rotation.z = -0.42;
  }
  box(-0.009, 0.033, 0, 0.078, 0.034, 0.037, black, 0.006);
  for (let i = 0; i < 4; i++) box(-0.009, 0.021 + i * 0.0075, 0, 0.075, 0.0068, 0.038, carbon);
  for (const x of [-0.032, 0.014]) {
    box(x, 0.033, 0, 0.01, 0.038, 0.041, accent, 0.002);
    box(x, 0.053, 0, 0.013, 0.003, 0.023, carbon);
  }
  box(0.052, 0.009, 0, 0.023, 0.025, 0.032, accent, 0.004);
  for (const [x, r, c] of [
    [0.065, 0.013, black],
    [0.071, 0.011, steel],
    [0.073, 0.01, black],
    [0.075, 0.007, "#253d54"],
  ] as const) {
    cylinder(x, 0.012, 0, r, 0.005, c).rotation.z = 1.77;
  }
  box(-0.074, 0.039, 0, 0.005, 0.075, 0.005, carbon).rotation.z = 0.39;
  box(-0.089, 0.075, 0, 0.017, 0.018, 0.017, accent, 0.006);
  for (let i = 0; i < 3; i++) box(-0.005, -0.004 + i * 0.005, 0, 0.064, 0.003, 0.037, i === 1 ? "#6c8369" : steel);
  const props: T.Group[] = [];
  for (const motor of profile.motors) {
    const x = motor.positionFrd.x / scale,
      z = motor.positionFrd.y / scale,
      y = -motor.positionFrd.z / scale;
    const radius = (profile.visual?.propRadiusM ?? 0.0635) / scale;
    box(x * 0.5, y - 0.009, z * 0.5, Math.hypot(x, z) + 0.02, 0.007, 0.018, carbon, 0.003).rotation.y =
      -Math.atan2(z, x);
    cylinder(x, y, z, 0.014, 0.026, black);
    cylinder(x, y + 0.005, z, 0.0145, 0.009, accent);
    cylinder(x, y + 0.012, z, 0.012, 0.006, carbon);
    cylinder(x, y - 0.012, z, 0.015, 0.006, steel);
    const rotor = new T.Group();
    rotor.position.set(x, y + 0.019, z);
    drone.add(rotor);
    props.push(rotor);
    for (let i = 0; i < 3; i++) {
      const blade = new T.Shape();
      blade.moveTo(0, 0);
      blade.bezierCurveTo(0.26, 0.13, 0.8, 0.18, 1, 0.04);
      blade.lineTo(0.98, -0.04);
      blade.quadraticCurveTo(0.65, -0.13, 0, -0.04);
      const geo = new T.ExtrudeGeometry(blade, { depth: 0.038, bevelEnabled: false, curveSegments: 7 });
      geo.scale(radius, radius, radius);
      geo.rotateX(Math.PI * 0.42);
      geo.rotateY((i * Math.PI * 2) / 3);
      part(geo, 0, 0, 0, accent, rotor);
    }
    cylinder(x, y + 0.023, z, 0.005, 0.009, steel);
    if (profile.visual)
      part(new T.TorusGeometry(radius * 1.07, 0.003, 6, 40), x, y + 0.01, z, carbon).rotation.x = Math.PI / 2;
  }
  // Batch static details and each rotor into a single draw with baked vertex colors.
  function batch(group: T.Group) {
    const parts = group.children.map((child) => {
      const mesh = child as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
      mesh.updateMatrix();
      const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrix);
      const colors = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) mesh.material.color.toArray(colors, i);
      geo.setAttribute("color", new T.BufferAttribute(colors, 3));
      mesh.geometry.dispose();
      mesh.material.dispose();
      return geo;
    });
    const merged = mergeGeometries(parts);
    group
      .clear()
      .add(
        new T.Mesh(merged, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.44, metalness: 0.1 })),
      );
  }
  batch(body);
  props.forEach(batch);
  drone.add(body);
  drone.scale.setScalar(scale);
  drone.userData.props = props;
  return drone;
}
