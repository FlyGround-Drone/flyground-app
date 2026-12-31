import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";
import { rotate, unrotate } from "@flyground/editor/modules/sim/math";
import { catalog } from "@/modules/catalog/state";
import { frames } from "@/modules/drones/parts";
import { STILL_AIR } from "@/modules/sim/conditions";
import { Physics } from "@/modules/sim/physics";
import { Drive, G, Rotor } from "@/modules/sim/propulsion";
import { ARENA } from "@/modules/sim/reference";
import { flight } from "../../scripts/flight-metrics";

beforeAll(async () => {
  await RAPIER.init();
});
const { profile } = catalog.drones[0].build;
const parts = profile.parts!;
const drive = new Drive(parts);
const hover = (profile.massKg * G) / 4;

it("builds a wake only on a powered descent through the rotor's own flow", () => {
  const stopped = new Rotor(drive, 0);
  for (let i = 0; i < 500; i++) stopped.step(0, drive.maxV, 0.8);
  expect(stopped.wake).toBe(0);
  expect(stopped.thrust).toBe(0);

  const command = drive.commandFor(hover, drive.maxV);
  function descend(ratio: number, cross = 0) {
    const rotor = new Rotor(drive, 0);
    for (let i = 0; i < 500; i++) rotor.step(command, drive.maxV);
    let thrust = 0;
    for (let i = 0; i < 1000; i++) {
      rotor.step(command, drive.maxV, ratio * rotor.induced, cross);
      if (i >= 500) thrust += rotor.thrust / 500;
    }
    return { rotor, thrust };
  }
  expect(descend(-1).rotor.wake).toBe(0);
  expect(descend(0).thrust).toBeCloseTo(hover, 4);
  expect(descend(2.5).rotor.wake).toBe(0);
  const a = descend(1),
    b = descend(1);
  expect(a).toEqual(b);
  expect(a.rotor.wake).toBeGreaterThan(0.9);
  expect(a.thrust).toBeLessThan(hover);
  expect(descend(0.25).rotor.wake).toBeLessThan(a.rotor.wake);
  expect(descend(1, 10).rotor.wake).toBeLessThan(a.rotor.wake);
  for (let i = 0; i < 50; i++) {
    a.rotor.step(command, drive.maxV);
    b.rotor.step(command, drive.maxV, 0, 10);
  }
  expect(b.rotor.wake).toBeGreaterThan(0);
  expect(b.rotor.wake).toBeLessThan(a.rotor.wake / 2);
});

it("opposes relative airspeed in the tilted disk plane and preserves reference drag", () => {
  const q = { x: Math.cos(Math.PI / 12), y: 0, z: Math.sin(Math.PI / 12), w: 0 };
  function drag(speed: number, windMs: number, rpmRatio: number) {
    const p = new Physics(profile, { ...ARENA, boxes: [] }, { ...STILL_AIR, windMs });
    try {
      const v = rotate({ x: speed, y: 0, z: 0 }, q);
      p.body.setRotation(q, true);
      p.body.setLinvel({ ...v, x: v.x + windMs }, true);
      const thrust = hover * rpmRatio ** 2;
      for (const r of p.rotors) r.speed = Math.sqrt(thrust / drive.thrust);
      const command = thrust ? drive.commandFor(thrust, p.voltage) : 0;
      p.integrate([command, command, command, command]);
      const force = unrotate(p.body.userForce(), q);
      expect(force.z).toBeCloseTo(-4 * p.rotors[0].thrust, 4);
      expect(force.y).toBeCloseTo(0, 5);
      return -force.x;
    } finally {
      p.free();
    }
  }
  const reference = frames[parts.model].drag[0] * 8 ** 2;
  expect(drag(8, 4, 1)).toBeCloseTo(reference, 5);
  expect(drag(-8, 0, 1)).toBeCloseTo(-reference, 5);
  expect(drag(0, 4, 1)).toBeCloseTo(0, 5);
  expect(drag(8, 0, 0)).toBeLessThan(reference);
  expect(drag(8, 0, 1.5)).toBeGreaterThan(reference);
});

it("damps pure yaw through local hub velocities without net lateral force", () => {
  for (const yaw of [-4, 4]) {
    const p = new Physics(profile, { ...ARENA, boxes: [] });
    try {
      p.body.setAngvel({ x: 0, y: 0, z: yaw }, true);
      p.integrate([0.6, 0.6, 0.6, 0.6]);
      const force = p.body.userForce();
      expect(Math.hypot(force.x, force.y)).toBeCloseTo(0, 6);
      expect(p.body.userTorque().z / yaw).toBeLessThan(-profile.angularDrag);
    } finally {
      p.free();
    }
  }
});

it("mirrors banked turns in Angle mode", async () => {
  async function turn(sign: number) {
    const { p, input, step } = await flight(profile);
    try {
      input.mode = "angle";
      input.roll = sign * 0.3;
      input.yaw = sign * 0.35;
      for (let i = 0; i < 500; i++) step();
      return p.body.linvel();
    } finally {
      p.free();
    }
  }
  const left = await turn(-1),
    right = await turn(1);
  expect(left.y).toBeGreaterThan(0.2);
  expect(right.y).toBeCloseTo(-left.y, 2);
  expect(right.x).toBeCloseTo(left.x, 2);
  expect(right.z).toBeCloseTo(left.z, 2);
});
