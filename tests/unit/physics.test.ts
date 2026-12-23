import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { Physics, GRAVITY, thrustCurve } from "../../src/modules/sim/physics";
import { Firmware, type FirmwareModule } from "../../src/modules/sim/firmware";
import { ARENA, REFERENCE_DRONE } from "../../src/modules/sim/reference";
import { defaultTuning, PARAMETERS } from "../../src/modules/sim/tuning";
import { idleControls } from "../../src/modules/sim/contracts";
import { rotate, unrotate, enuToNed } from "@flyground/editor/modules/sim/math";

beforeAll(async () => { await RAPIER.init(); });
async function firmware() {
  // Native ESM import avoids bundling Emscripten's generated environment loader.
  const url = pathToFileURL("public/firmware/controller.mjs").href;
  const create = (await import(/* @vite-ignore */ url)).default;
  return new Firmware(await create({ print: () => {} }) as FirmwareModule);
}
describe("SI physics and PX4 control libraries", () => {
  it("keeps ENU/FRD conversions reversible", () => {
    const q = { x: 1, y: 0, z: 0, w: 0 }, v = { x: 2, y: 3, z: 4 };
    expect(rotate(v, q)).toEqual({ x: 2, y: -3, z: -4 });
    expect(unrotate(rotate(v, q), q)).toEqual(v);
  });
  it("integrates gravity with a 1ms step and the configured mass/inertia", () => {
    const p = new Physics(REFERENCE_DRONE, { ...ARENA, spawn: { x: 0, y: 0, z: 10 }, boxes: [] });
    expect(p.body.mass()).toBeCloseTo(0.55);
    for (let i = 0; i < 1000; i++) p.integrate([0, 0, 0, 0]);
    expect(p.body.translation().z).toBeGreaterThan(5);
    expect(p.body.translation().z).toBeLessThan(6);
    expect(p.body.angvel().x).toBeCloseTo(0);
    p.free();
  });
  it("balances thrust against weight and models motor spool-up", () => {
    const p = new Physics({ ...REFERENCE_DRONE, dragCoefficient: 0, battery: { ...REFERENCE_DRONE.battery, resistanceOhm: 0 } }, { ...ARENA, spawn: { x: 0, y: 0, z: 5 }, boxes: [] });
    const weightFraction = REFERENCE_DRONE.massKg * GRAVITY / (4 * REFERENCE_DRONE.maxThrustN);
    const hover = (-0.4 + Math.sqrt(0.16 + 2.4 * weightFraction)) / 1.2;
    expect(thrustCurve(hover, 0.6)).toBeCloseTo(weightFraction);
    p.integrate([hover, hover, hover, hover]);
    expect(p.motorState[0]).toBeGreaterThan(0);
    expect(p.motorState[0]).toBeLessThan(hover * 0.1);
    for (let i = 0; i < 500; i++) p.integrate([hover, hover, hover, hover]);
    expect(Math.abs(p.body.linvel().z)).toBeLessThan(0.5);
    expect(Math.abs(p.body.angvel().x)).toBeLessThan(0.001);
    p.free();
  });
  it("stops at a thin wall at high speed using CCD", () => {
    const p = new Physics(REFERENCE_DRONE, { ...ARENA, spawn: { x: -0.5, y: 0, z: 2 }, boxes: [{ id: "wall", position: { x: 0, y: 0, z: 2 }, half: { x: 0.01, y: 10, z: 10 }, collision: true, color: "#fff" }] });
    p.body.setLinvel({ x: 500, y: 0, z: 0 }, true);
    for (let i = 0; i < 10; i++) p.integrate([0, 0, 0, 0]);
    expect(p.body.translation().x).toBeLessThan(0);
    p.free();
  });
  it.each([20, -20])("reports a supplied %s degree nose-up attitude with the pilot display convention", async degrees => {
    const f = await firmware(), angle = degrees * Math.PI / 180;
    const sensor = { angularVelocityFrd: { x: 0, y: 0, z: 0 },
      specificForceFrd: { x: Math.sin(angle) * GRAVITY, y: 0, z: -Math.cos(angle) * GRAVITY },
      attitudeNed: { w: Math.cos(angle/2)*Math.SQRT1_2, x: -Math.sin(angle/2)*Math.SQRT1_2, y: Math.sin(angle/2)*Math.SQRT1_2, z: Math.cos(angle/2)*Math.SQRT1_2 } };
    for (let i = 0; i < 5000; i++) f.step(sensor, idleControls());
    // Pilot pitch is positive nose-down; body FRD +Y is nose-up.
    expect(f.module._fg_attitude(1)).toBeCloseTo(-degrees, 0);
    expect(Math.abs(f.module._fg_attitude(0))).toBeLessThan(0.5);
  });
  it("takes off under the real firmware in Angle mode, then responds to roll", async () => {
    const f = await firmware(), p = new Physics();
    const input = idleControls();
    for (let i = 0; i < 300; i++) p.step(f, input);
    input.arm = true;
    for (let i = 0; i < 300; i++) p.step(f, input);
    expect(f.module._fg_armed()).toBe(1);
    input.throttle = 0.53;
    for (let i = 0; i < 1800; i++) p.step(f, input);
    expect(p.body.translation().z).toBeGreaterThan(0.5);
    expect(Math.abs(f.module._fg_attitude(0))).toBeLessThan(10);
    input.roll = 0.25;
    for (let i = 0; i < 500; i++) p.step(f, input);
    expect(f.module._fg_attitude(0)).toBeGreaterThan(3);
    expect(p.body.linvel().y).toBeLessThan(-0.1);
    p.free();
  });
  it.each(["pitch", "yaw"] as const)("preserves the physical %s sign through firmware, motors and sensors", async axis => {
    const f = await firmware(), p = new Physics(), input = idleControls();
    for (let i = 0; i < 200; i++) p.step(f, input);
    input.arm = true;
    for (let i = 0; i < 250; i++) p.step(f, input);
    input.throttle = 0.5;
    for (let i = 0; i < 1000; i++) p.step(f, input);
    input[axis] = 0.3;
    for (let i = 0; i < 400; i++) p.step(f, input);
    if (axis === "pitch") {
      expect(f.module._fg_attitude(1)).toBeGreaterThan(3);
      expect(p.body.linvel().x).toBeGreaterThan(0.1);
    } else {
      const forward = rotate({ x: 1, y: 0, z: 0 }, p.body.rotation());
      expect(forward.y).toBeLessThan(-0.08);
      expect(f.module._fg_attitude(2)).toBeGreaterThan(2);
      expect(f.module._fg_attitude(2)).toBeLessThan(120);
    }
    p.free();
  });
  it("rate controls change actual motor demand and are rejected while armed", async () => {
    async function demand(rate: number) {
      const f = await firmware(), input = idleControls();
      f.configure({ ...defaultTuning(), roll_rate_max: rate, roll_expo: 0, roll_superexpo: 0.2 });
      const sensor = { angularVelocityFrd: { x: 0, y: 0, z: 0 }, specificForceFrd: { x: 0, y: 0, z: -GRAVITY }, attitudeNed: { w: Math.SQRT1_2, x: 0, y: 0, z: Math.SQRT1_2 } };
      for (let i = 0; i < 200; i++) f.step(sensor, input);
      input.arm = true;
      for (let i = 0; i < 250; i++) f.step(sensor, input);
      expect(f.module._fg_set_param(PARAMETERS.findIndex(p => p.name === "roll_rate_max"), 100)).toBe(0);
      input.mode = "acro"; input.throttle = 0.45; input.roll = 0.3;
      let motors: number[] = [];
      for (let i = 0; i < 160; i++) motors = f.step(sensor, input);
      return Math.max(...motors) - Math.min(...motors);
    }
    expect(await demand(600)).toBeGreaterThan((await demand(120)) * 1.5);
  });
  it("balances an offset center of mass with the aircraft's actual motor geometry", async () => {
    const profile = { ...REFERENCE_DRONE, centerOfMassFrd: { x: 0.02, y: -0.01, z: 0 } };
    const f = await firmware(); f.configure(defaultTuning(), profile);
    const s = { angularVelocityFrd: { x: 0, y: 0, z: 0 }, specificForceFrd: { x: 0, y: 0, z: -GRAVITY }, attitudeNed: enuToNed({ x: 1, y: 0, z: 0, w: 0 }) };
    const c = idleControls(); f.step(s, c); c.arm = true; f.step(s, c); c.throttle = 0.45;
    const motors = f.step(s, c);
    expect(Math.max(...motors) - Math.min(...motors)).toBeGreaterThan(0.05);
    // Test steady thrust balance separately from nonlinear motor spool-up transients.
    const p = new Physics(profile, { ...ARENA, spawn: { x: 0, y: 0, z: 10 }, boxes: [] });
    motors.forEach((value, i) => { p.motorState[i] = value; });
    for (let i = 0; i < 300; i++) p.integrate(motors);
    const rate = p.body.angvel(); expect(Math.hypot(rate.x, rate.y, rate.z)).toBeLessThan(0.01); p.free();
  });
  it("requires arm release after an unsafe request and rejects singular motor allocation", async () => {
    const f = await firmware(), c = idleControls();
    const s = { angularVelocityFrd: { x: 0, y: 0, z: 0 }, specificForceFrd: { x: 0, y: 0, z: -GRAVITY }, attitudeNed: enuToNed({ x: 1, y: 0, z: 0, w: 0 }) };
    f.step(s, c); c.arm = true; c.throttle = 0.2;
    expect(f.step(s, c)).toEqual([0, 0, 0, 0]); expect(f.module._fg_armed()).toBe(0);
    c.throttle = 0; f.step(s, c); expect(f.module._fg_armed()).toBe(0);
    c.arm = false; f.step(s, c); c.arm = true; f.step(s, c); expect(f.module._fg_armed()).toBe(1);
    c.arm = false; f.step(s, c);
    expect(() => f.configure(defaultTuning(), { ...REFERENCE_DRONE, motors: REFERENCE_DRONE.motors.map(m => ({ ...m, positionFrd: { x: 0, y: 0, z: 0 } })) })).toThrow("motor layout");
    c.arm = true; expect(f.step(s, c)).toEqual([0, 0, 0, 0]); expect(f.module._fg_flags() & 4).toBe(4);
  });
});
