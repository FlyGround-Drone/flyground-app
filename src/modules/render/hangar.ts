import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { DroneProfile } from "../sim/contracts";
import { aircraft } from "./aircraft";

// All aircraft arrive in metres. One 0.1-unit grid square represents 25 mm.
const unitsPerMetre = 4;
const rearX = 1.75;
const rearZ = -2.77;
const rearSurface = -0.225;

function placeOnBench(model: T.Group, surface: number, shadow: T.Mesh) {
  model.scale.multiplyScalar(unitsPerMetre);
  const bounds = new T.Box3().setFromObject(model, true);
  model.position.y += surface - bounds.min.y;
  const size = bounds.getSize(new T.Vector3());
  shadow.scale.set(size.x, size.z, 1);
  const center = bounds.getCenter(new T.Vector3());
  center.y = surface + size.y / 2;
  return { center, span: Math.max(size.x, size.y, size.z) };
}

// One batch for the building, benches, strip lighting and measuring grid.
export function workshop(neighbors: DroneProfile[]) {
  const room = new T.Group();
  const parts: T.BufferGeometry[] = [];
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, angle = 0) {
    const geo = new T.BoxGeometry(w, h, d).rotateZ(angle).translate(x, y, z);
    const tint = new T.Color(color);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    parts.push(geo.setAttribute("color", new T.BufferAttribute(colors, 3)));
  }
  const steel = "#203239",
    edge = "#41565b",
    lamp = "#b9e8f0",
    warm = "#ff9d40";
  box(0, -1.15, 0, 22, 0.15, 22, steel);
  for (let i = -5; i <= 5; i++) {
    box(i * 1.6, 2, -5.7, 1.58, 7, 0.1, "#31464c");
    box(i * 1.6, 1.2, -5.61, 0.07, 5, 0.1, steel);
    box(i * 1.6 + 0.8, 1.37, -5.6, 1.37, 1.55, 0.09, "#8cb0b9");
    for (let j = 0; j < 4; j++) box(i * 1.6 + 0.8, 0.6 + j * 0.4, -5.52, 1.43, 0.035, 0.1, edge);
    box(i * 1.6 + 0.8, 1.37, -5.52, 0.04, 1.55, 0.1, edge);
    box(i * 1.6 + 0.8, 0.34, -5.52, 1.31, 0.04, 0.14, lamp);
    box(0, i * 0.16, -4.12, 3, 0.145, 0.05, "#293a40");
  }
  for (const side of [-1, 1]) {
    box(side * 5.2, 1.1, 0, 0.2, 6, 12, steel);
    for (let i = -2; i < 3; i++) {
      box(side * 5.05, 1.2, i * 2, 0.24, 5, 0.12, edge);
      box(side * 4.9, 0.45, i * 2, 0.08, 1.9, 0.045, lamp);
      box(side * 3.1, 2.4, i * 2, 4.25, 0.25, 0.13, steel, side * -0.38);
      box(side * 3.1, 2.25, i * 2, 3.8, 0.04, 0.1, lamp, side * -0.38);
    }
    box(side * 1.55, 0.85, -4.1, 0.12, 4, 0.2, steel);
    box(side * 1.47, 0.85, -3.96, 0.035, 3, 0.04, warm);
    box(side * rearX, -0.67, rearZ, 2.18, 0.72, 2.2, steel);
    box(side * rearX, rearSurface - 0.045, rearZ, 2.3, 0.09, 2.3, edge);
    box(side * rearX, -0.24, rearZ + 1.16, 2.18, 0.025, 0.02, lamp);
    for (let i = 0; i < 4; i++) box(side * rearX, -0.45 - i * 0.16, rearZ + 1.12, 2.08, 0.12, 0.02, edge);
  }
  box(0, -0.12, 0, 5.25, 0.23, 3.1, steel);
  box(0, -0.03, 0, 5.28, 0.053, 3.11, "#809599");
  box(0, -0.012, 0, 4.9, 0.024, 2.96, "#424f51");
  for (let i = -24; i <= 24; i++) {
    box(i * 0.1, 0.001, 0, 0.002, 0.001, 2.9, "#566464");
    if (Math.abs(i) < 15) box(0, 0.001, i * 0.1, 4.8, 0.001, 0.002, "#566464");
  }
  for (const s of [-1, 1]) {
    box(0, 0.002, s * 1.07, 3.18, 0.002, 0.012, "#9aa9a5");
    box(s * 1.59, 0.002, 0, 0.012, 0.002, 2.15, "#9aa9a5");
    for (let i = -9; i <= 9; i++) box(s * 1.66, 0.002, i * 0.11, i % 5 ? 0.046 : 0.097, 0.002, 0.009, warm);
    for (let i = -16; i <= 16; i++) box(i * 0.1, 0.002, s * 1.14, 0.009, 0.002, i % 5 ? 0.046 : 0.097, warm);
    box(0, -0.089, s * 1.56, 5.1, 0.032, 0.01, warm);
  }
  room.add(new T.Mesh(mergeGeometries(parts), new T.MeshLambertMaterial({ vertexColors: true })));
  // A soft contact shadow avoids real-time shadow maps on mobile.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 3, 64, 64, 64);
  gradient.addColorStop(0, "#000d");
  gradient.addColorStop(0.55, "#0007");
  gradient.addColorStop(1, "#0000");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.006;
  room.add(shadow);
  for (const [i, p] of neighbors.slice(0, 2).entries()) {
    const neighbor = aircraft(p, false);
    const contact = shadow.clone();
    const x = i ? rearX : -rearX;
    contact.position.set(x, rearSurface + shadow.position.y, rearZ);
    neighbor.rotation.y = i ? Math.PI + 0.12 : -0.12;
    neighbor.position.set(x, 0, rearZ);
    placeOnBench(neighbor, rearSurface, contact);
    room.add(neighbor, contact);
  }
  room.rotation.y = Math.atan2(1, 0.77);
  room.position.y = -0.16;
  return {
    room,
    place(model: T.Group) {
      return placeOnBench(model, room.position.y, shadow);
    },
  };
}
