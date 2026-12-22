import type { DroneProfile } from "../sim/contracts";
import { Drive, propMassG } from "../sim/propulsion";
import { direction, frames, motors, payload, propellers, type Parts } from "./parts";

export function aircraft(parts: Parts): DroneProfile {
  const f = frames[parts.model],
    drive = new Drive(parts),
    m = motors[parts.motor],
    { pack, camera } = payload(parts);
  const locations = [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ].map(([front, right]) => {
    const [x, y] = front > 0 ? f.front : f.rear;
    return {
      positionFrd: { x: (front * x) / 1000, y: (right * y) / 1000, z: -f.diskHeight / 1000 },
      reactionSign: front * right * direction(parts.model),
    };
  });
  // Frame mass excludes the removable drive train. Distribute part of the frame
  // to the arms and guards, then apply the parallel-axis theorem to each box.
  const structure = f.dry - 4 * (motors[f.motors[0]].grams + propellers[f.props[0]].grams);
  const components = [
    { g: structure * 0.6, x: 0, y: 0, h: 0, size: f.base },
    { ...pack, y: 0 },
  ];
  if (camera) components.push({ ...camera, y: 0 });
  for (const { positionFrd: r } of locations) {
    const x = r.x * 1000,
      y = r.y * 1000;
    const rim = f.guardRadius > 0 ? 2 * f.guardRadius : m.width;
    components.push(
      { g: structure * 0.1, x: x * 0.81, y: y * 0.81, h: 0, size: [rim, rim, 8] },
      { g: m.grams, x, y, h: f.diskHeight * 0.36, size: [m.width, m.width, m.width * 0.72] },
      { g: propMassG(parts), x, y, h: f.diskHeight, size: [parts.diameter, parts.diameter, 2] },
    );
  }
  const g = components.reduce((s, c) => s + c.g, 0);
  const center = (key: "x" | "y" | "h") => components.reduce((s, c) => s + c[key] * c.g, 0) / g;
  const cx = center("x"),
    cy = center("y"),
    ch = center("h");
  let ix = 0,
    iy = 0,
    iz = 0;
  for (const c of components) {
    const [dx, dy, dz] = c.size;
    const x = (c.x - cx) ** 2 + (dx * dx) / 12,
      y = (c.y - cy) ** 2 + (dy * dy) / 12,
      z = (c.h - ch) ** 2 + (dz * dz) / 12;
    ix += c.g * (y + z);
    iy += c.g * (x + z);
    iz += c.g * (x + y);
  }
  const top = drive.staticPoint(1, drive.maxV),
    rim = f.guardRadius || parts.diameter / 2;
  return {
    version: 2,
    parts,
    id: f.id,
    name: f.name,
    confidence: "estimated",
    firmware: { name: "PX4", version: "1.17.0" },
    massKg: g / 1000,
    inertiaKgM2: { x: ix * 1e-9, y: iy * 1e-9, z: iz * 1e-9 },
    centerOfMassFrd: { x: cx / 1000, y: cy / 1000, z: -ch / 1000 },
    motors: locations,
    battery: {
      cells: pack.cells,
      capacityMah: pack.mah,
      resistanceOhm: pack.ohms,
      maxCellVoltage: pack.v,
      idleCurrentA: f.idleA,
    },
    visual: { propRadiusM: drive.radius },
    maxThrustN: top.thrust,
    // Retain summary values for the allocation adapter and profile comparisons.
    motorTimeConstantS: Math.max(
      0.002,
      drive.inertia /
        (drive.kt ** 2 / drive.resistance + drive.friction + (drive.torque * top.rpm * Math.PI) / 15),
    ),
    thrustQuadratic: Math.max(
      0,
      Math.min(1, 2 - (4 * drive.staticPoint(0.5, drive.maxV).thrust) / top.thrust),
    ),
    reactionTorqueM: drive.torque / drive.thrust,
    dragCoefficient: f.drag[0],
    angularDrag: f.angular,
    collisionHalfExtents: {
      x: (Math.max(f.front[0], f.rear[0]) + rim) / 1000,
      y: (Math.max(f.front[1], f.rear[1]) + rim) / 1000,
      z: Math.max(f.height, camera ? camera.h + camera.size[2] / 2 : 0) / 1000,
    },
  };
}
