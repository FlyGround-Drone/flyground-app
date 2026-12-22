import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ARENA, REFERENCE_DRONE } from "../../src/modules/sim/reference";
import { Physics } from "../../src/modules/sim/physics";
import {
  airVelocity,
  conditionsSchema,
  estimatedRadius,
  FREE_FLIGHT,
  liftGain,
  STILL_AIR,
} from "../../src/modules/sim/conditions";
import { Calibration, bindingDown, compatible, deviceKey, selectDevice } from "../../src/modules/input/radio";
import { gamepadControls, InputController } from "../../src/modules/input/controller";
import { defaultSettings, readSettings, remember, settingsSchema } from "../../src/modules/input/settings";

beforeAll(async () => {
  await RAPIER.init();
});

describe("flight conditions", () => {
  it("uses a compass bearing, repeatable gusts and quadratic relative drag", () => {
    expect(conditionsSchema.safeParse({ ...FREE_FLIGHT, windMs: 11 }).success).toBe(false);
    const v = { x: 2, y: 0, z: 1 },
      wind = { ...STILL_AIR, windMs: 5 };
    expect(airVelocity(v, STILL_AIR, 10)).toEqual(v);
    expect(airVelocity(v, wind, 0).x).toBeCloseTo(-3);
    const gust = { ...wind, gusts: true, bearing: 0 };
    expect(airVelocity(v, gust, 2)).toEqual(airVelocity(v, gust, 2));
    expect(airVelocity(v, gust, 2).y).not.toEqual(airVelocity(v, gust, 1).y);
    const p = new Physics(REFERENCE_DRONE, { ...ARENA, boxes: [] }, wind);
    p.integrate([0, 0, 0, 0]);
    expect(p.body.linvel().x).toBeCloseTo(((25 * 0.018) / 0.55) * 0.001, 6);
    p.free();
  });
  it("adds bounded lift only over collidable surfaces and ignores cosmetic prop radius", () => {
    const radius = estimatedRadius(REFERENCE_DRONE);
    expect(liftGain(0, radius)).toBeCloseTo(1.09);
    expect(liftGain(4 * radius, radius)).toBe(1);
    const speed = (groundEffect: boolean, solid: boolean, propRadiusM = 0.07) => {
      const map = { ...ARENA, boxes: [{ ...ARENA.boxes[0], collision: solid }] };
      const p = new Physics({ ...REFERENCE_DRONE, visual: { propRadiusM } }, map, { ...STILL_AIR, groundEffect });
      for (let i = 0; i < 60; i++) p.integrate([0.7, 0.7, 0.7, 0.7]);
      const result = p.body.linvel().z;
      p.free();
      return result;
    };
    expect(speed(true, true)).toBeGreaterThan(speed(false, true));
    expect(speed(true, true, 0.02)).toBe(speed(true, true));
    expect(speed(true, false)).toBe(speed(false, false));
  });
});

const makePad = (axes: number[], id = "FPV Radio") =>
  ({ id, connected: true, index: 0, mapping: "", axes, buttons: [] }) as unknown as Gamepad;
describe("controller profiles", () => {
  it("detects non-standard channels and full travel without centering a radio throttle", () => {
    const settings = defaultSettings(),
      rest = [0, 0.03, 0.94, 0, 0.02, -1],
      pad = makePad(rest);
    const receiver = selectDevice(settings, pad);
    expect(receiver.calibrated).toBe(false);
    const c = new Calibration(pad.axes, receiver);
    c.sample([0.8, 0.85, ...rest.slice(2)]);
    expect(c.step).toBe(0);
    for (const [index, direction] of [
      [2, -1],
      [4, 1],
      [0, -1],
      [1, -1],
    ]) {
      const values = [...rest];
      values[index] = direction * 0.91;
      c.sample(values);
      if (index !== 2) {
        values[index] = -direction * 0.96;
        c.sample(values);
      }
      c.sample(rest);
    }
    expect(c.step).toBe(4);
    settings.gamepad = { ...receiver, axes: c.axes, calibrated: true, armButton: -6 };
    expect(settingsSchema.safeParse(settings).success).toBe(true);
    expect(gamepadControls(pad, settings).throttle).toBe(0);
    const moved = makePad([-0.91, 0, -0.91, 0, 0.91, 1]);
    expect(gamepadControls(moved, settings)).toMatchObject({ throttle: 1, roll: 1, pitch: 1 });
    expect(bindingDown(moved, -6)).toBe(true);
    expect(compatible(moved, settings.gamepad)).toBe(true);
    expect(compatible(makePad(rest, "Replacement"), settings.gamepad)).toBe(false);
    expect(compatible(makePad([NaN, ...rest.slice(1)]), settings.gamepad)).toBe(false);
    const saved = remember(settings);
    expect(selectDevice({ ...saved, gamepad: defaultSettings().gamepad }, { ...pad, index: 3 })).toMatchObject({
      index: 3,
      key: deviceKey(pad),
      axes: c.axes,
    });
    settings.gamepad.pauseButton = -3;
    expect(settingsSchema.safeParse(settings).success).toBe(false);
  });
  it("migrates existing calibration, keys, camera and graphics", () => {
    const { axes } = defaultSettings().gamepad;
    axes.pitch.deadzone = 0.2;
    const value = readSettings({
      version: 1,
      gamepad: { axes, index: 3, armButton: 1, pauseButton: 2, throttleCentered: false },
      layout: "azerty",
      tilt: 22,
      software: true,
    });
    expect(value).toMatchObject({
      version: 2,
      layout: "azerty",
      tilt: 22,
      software: true,
      gamepad: { axes, index: 3, armButton: 1, throttleCentered: false },
    });
  });
  it("requires low throttle and neutral sticks to arm", () => {
    const input = new InputController();
    input.controls.yaw = 0.13;
    expect(input.canArm()).toBe(false);
    input.clear();
    expect(input.canArm()).toBe(true);
  });
});
