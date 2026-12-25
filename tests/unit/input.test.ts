import { describe, expect, it, vi } from "vitest";
import { InputController, gamepadControls, normalizeAxis } from "../../src/modules/input/controller";
import { FlightInput, matchReceiver } from "../../src/modules/input/flight-input";
import { keyLabel, remapStickKeys } from "../../src/modules/input/keyboard";
import { defaultSettings, readSettings, settingsSchema } from "../../src/modules/input/settings";
import { STICK_LAYOUTS, STICK_MODES, stickPosition } from "../../src/modules/input/sticks";
import { FrameBudget } from "../../src/modules/render/quality";

describe("stick mode preferences", () => {
  it("uses mode 2 for new and existing pilots without replacing their preferences", () => {
    const { touchMode, keyboardMode, ...legacy } = defaultSettings();
    expect(touchMode).toBe(2);
    expect(keyboardMode).toBe(2);
    legacy.keys.throttleUp = "KeyE";
    for (const version of [1, 2]) {
      expect(readSettings({ ...legacy, version, source: "touch", layout: "azerty" })).toMatchObject({
        source: "touch", layout: "azerty", touchMode: 2, keyboardMode: 2, keys: legacy.keys,
      });
    }
    expect(readSettings({ ...legacy, touchMode: 3 })).toMatchObject({ touchMode: 3, keyboardMode: 2 });
    for (const invalid of [0, 1.5, 5, "2", null]) {
      expect(settingsSchema.safeParse({ ...legacy, touchMode: invalid }).success).toBe(false);
      expect(settingsSchema.safeParse({ ...legacy, keyboardMode: invalid }).success).toBe(false);
    }
  });
});

describe("keyboard stick modes", () => {
  it.each([
    { mode: 1, pitch: 0.4, yaw: -0.5, roll: 0.4, throttleKey: "ArrowUp" },
    { mode: 2, pitch: -0.4, yaw: -0.5, roll: 0.4, throttleKey: "KeyW" },
    { mode: 3, pitch: 0.4, yaw: 0.5, roll: -0.4, throttleKey: "ArrowUp" },
    { mode: 4, pitch: -0.4, yaw: 0.5, roll: -0.4, throttleKey: "KeyW" },
  ] as const)("maps physical positions and displays both sticks in mode $mode", ({ mode, pitch, yaw, roll, throttleKey }) => {
    const input = new InputController();
    const settings = defaultSettings();
    settings.keys = remapStickKeys(settings.keys, settings.keyboardMode, mode);
    settings.keyboardMode = mode;
    expect(settings.keys.throttleUp).toBe(throttleKey);
    for (const code of ["KeyW", "KeyA", "ArrowDown", "ArrowRight"]) input.pressed.add(code);
    const controls = input.sample(settings, 0.1);
    expect(controls).toMatchObject({ pitch, yaw, roll });
    expect(controls.throttle).toBeCloseTo(throttleKey === "KeyW" ? 0.038 : 0);
    const left = stickPosition(controls, STICK_LAYOUTS[mode].left);
    const right = stickPosition(controls, STICK_LAYOUTS[mode].right);
    expect(left.x).toBeLessThan(0);
    expect(right.x).toBeGreaterThan(0);
    expect(left.y).toBeCloseTo(throttleKey === "KeyW" ? -0.924 : 0.4);
    expect(right.y).toBe(throttleKey === "KeyW" ? -0.4 : -1);
  });

  it("keeps custom keys on the same stick without changing shortcuts or creating duplicates", () => {
    const keys = { ...defaultSettings().keys, throttleUp: "KeyE", yawRight: "KeyB", arm: "KeyM" };
    const swapped = remapStickKeys(keys, 2, 3);
    expect(swapped).toMatchObject({ pitchForward: "KeyE", rollRight: "KeyB", arm: "KeyM" });
    for (const from of STICK_MODES) {
      for (const to of STICK_MODES) {
        const next = remapStickKeys(remapStickKeys(keys, 2, from), from, to);
        expect(next).toEqual(remapStickKeys(keys, 2, to));
        expect(remapStickKeys(next, to, 2)).toEqual(keys);
        expect(new Set(Object.values(next))).toEqual(new Set(Object.values(keys)));
      }
    }
  });

  it("labels the same physical positions for both keyboard layouts", () => {
    const codes = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyZ", "KeyQ", "ArrowUp"];
    expect(codes.map((code) => keyLabel(code, "qwerty"))).toEqual(["W", "A", "S", "D", "Z", "Q", "Up"]);
    expect(codes.map((code) => keyLabel(code, "azerty"))).toEqual(["Z", "Q", "S", "D", "W", "A", "Up"]);
  });
});

describe("touch stick modes", () => {
  it.each([
    { mode: 1, left: { pitch: -0.5, yaw: 0.125 }, right: { throttle: 0.75, roll: -1 } },
    { mode: 2, left: { throttle: 0.25, yaw: 0.125 }, right: { pitch: 0.5, roll: -1 } },
    { mode: 3, left: { pitch: -0.5, roll: 0.125 }, right: { throttle: 0.75, yaw: -1 } },
    { mode: 4, left: { throttle: 0.25, roll: 0.125 }, right: { pitch: 0.5, yaw: -1 } },
  ] as const)("maps and independently releases both sticks in mode $mode", ({ mode, left, right }) => {
    const input = new FlightInput();
    const settings = { ...defaultSettings(), source: "touch" as const, touchMode: mode };
    expect(input.initial(settings)).toBe("");
    const neutral = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
    const expected = { ...left, ...right };
    for (const first of ["left", "right"] as const) {
      input.clear();
      input.setTouch("left", 0.125, -0.5);
      input.setTouch("right", -1, 0.5);
      expect(input.sample(settings, 0)).toMatchObject(expected);
      input.releaseTouch(first);
      const held = first === "left" ? right : left;
      expect(input.touch).toEqual({ ...neutral, throttle: expected.throttle, ...held });
      input.releaseTouch(first === "left" ? "right" : "left");
      expect(input.touch).toEqual({ ...neutral, throttle: expected.throttle });
    }
    expect(input.initial({ ...settings, touchMode: 2 })).toBe("");
    expect(input.touch).toEqual(neutral);
    input.setTouch("left", 0, 1);
    expect(input.touch.throttle).toBe(1);
  });

  it("returns a right-hand throttle to hover only after lift and clears it on disarm", () => {
    const input = new FlightInput();
    const settings = { ...defaultSettings(), source: "touch" as const, touchMode: 3 as const };
    input.setMode("angle", true);
    input.initial(settings);
    input.toggleArm();
    input.releaseTouch("right");
    expect(input.sample(settings, 0).throttle).toBe(0);
    input.setTouch("right", 0.4, 1);
    expect(input.sample(settings, 0).throttle).toBe(1);
    input.releaseTouch("left");
    expect(input.touch.throttle).toBe(1);
    input.releaseTouch("right");
    expect(input.sample(settings, 0)).toMatchObject({ throttle: 0.5, yaw: 0 });
    input.toggleArm();
    expect(input.touch.throttle).toBe(0);
  });
});

describe("input normalization and interruption", () => {
  it("recognizes the first arm and pause presses after releasing both during a hold", () => {
    const pad = {
      id: "Standard gamepad", mapping: "standard", connected: true, index: 0,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
    };
    vi.stubGlobal("navigator", { getGamepads: () => [pad] });
    vi.stubGlobal("document", { hidden: false, hasFocus: () => true });
    try {
      const input = new FlightInput();
      const settings = matchReceiver({ ...defaultSettings(), source: "gamepad" });
      expect(input.initial(settings)).toBe("");
      input.toggleArm();
      input.buttonEdge(0, true);
      input.buttonEdge(1, true);
      input.freeze();
      pad.buttons[0].pressed = true;
      expect(input.continuation(settings, 0)).toBe("release");
      pad.buttons[0].pressed = false;
      expect(input.continuation(settings, 0)).toMatchObject({ arm: true });
      // The next press can arrive before the first normal input frame.
      expect(input.buttonEdge(0, true)).toBe(true);
      expect(input.buttonEdge(1, true)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([true, false])("releases both touch sticks during a flight hold (center hold %s)", centerHold => {
    const input = new FlightInput(), settings = defaultSettings();
    settings.source = "touch";
    input.setMode("angle", centerHold);
    input.toggleArm();
    input.setTouch("left", 1, 1);
    input.setTouch("right", 1, -1);
    expect(input.sample(settings, 0).throttle).toBe(1);
    input.freeze();
    expect(input.sample(settings, 0)).toMatchObject({
      arm: true, throttle: centerHold ? 0.5 : 1, yaw: 0, roll: 0, pitch: 0,
    });
  });

  it("applies asymmetric calibration, inversion, deadzones and clamping", () => {
    const c = { index: 0, min: -0.8, center: 0.1, max: 0.9, invert: false, deadzone: 0.1 };
    expect(normalizeAxis(0.12, c)).toBe(0);
    expect(normalizeAxis(-0.8, c)).toBe(-1);
    expect(normalizeAxis(0.9, { ...c, invert: true })).toBe(-1);
    expect(normalizeAxis(4, c)).toBe(1);
    expect(normalizeAxis(NaN, c)).toBe(0);
  });
  it("distinguishes centered and full-range radio throttle", () => {
    const s = defaultSettings();
    const pad = { axes: [0, 0, 0, 0], buttons: [] };
    expect(gamepadControls(pad, s).throttle).toBe(0);
    s.gamepad.throttleCentered = false;
    expect(gamepadControls(pad, s).throttle).toBe(0.5);
    pad.axes[1] = 1;
    expect(gamepadControls(pad, s).throttle).toBe(0);
    pad.axes[1] = -1;
    expect(gamepadControls(pad, s).throttle).toBe(1);
  });
  it("clears held keys, throttle, arm and touch commands on interruption", () => {
    const input = new InputController(), s = defaultSettings();
    input.pressed.add("KeyW"); input.toggleArm();
    for (let i = 0; i < 100; i++) input.sample(s, 0.016);
    expect(input.controls.throttle).toBeGreaterThan(0.5);
    expect(input.canArm()).toBe(false);
    input.setTouch("left", 0.8, 0.8); input.clear();
    expect(input.controls).toMatchObject({ arm: false, throttle: 0, roll: 0, yaw: 0, pitch: 0 });
    expect(input.touch.throttle).toBe(0);
    expect(input.pressed.size).toBe(0);
  });
  it("retains touch throttle on normal release, with independent stick ownership", () => {
    const input = new InputController();
    input.setTouch("left", 0.4, 0.2); input.setTouch("right", -0.3, 0.7);
    input.releaseTouch("right");
    expect(input.touch).toEqual({ yaw: 0.4, throttle: 0.6, roll: 0, pitch: 0 });
    input.releaseTouch("left"); expect(input.touch.throttle).toBe(0.6); expect(input.touch.yaw).toBe(0);
  });
  it("rejects invalid persisted calibration and excessive settings", () => {
    const value = defaultSettings(); value.gamepad.axes.roll.center = 2;
    expect(settingsSchema.safeParse(value).success).toBe(false);
    expect(settingsSchema.safeParse({ ...defaultSettings(), fov: 500 }).success).toBe(false);
  });
});
describe("graphics budget", () => {
  it("backs off immediately after a stall in Auto and honors fixed quality", () => {
    const b = new FrameBudget();
    for (let i = 1; i <= 1800; i++) b.record(16, i * 16, "auto");
    expect(b.level).toBe(2);
    expect(b.record(400, 29200, "auto")).toBe(0);
    for (let i = 1; i < 600; i++) b.record(16, 29200 + i * 16, "auto");
    expect(b.level).toBe(0);
    expect(b.record(400, 41000, "high")).toBe(2);
  });
  it("reports sustained stalls instead of hiding them from fallback decisions", () => {
    const budget = new FrameBudget();
    for (let i = 1; i <= 30; i++) budget.record(600, i * 600, "auto");
    expect(budget.level).toBe(0);
    expect(budget.p95).toBe(600);
    expect(budget.fps).toBeCloseTo(1000 / 600);
  });
  it("starts low, waits for sustained headroom, and downgrades without oscillation", () => {
    const b = new FrameBudget(); expect(b.level).toBe(0);
    for (let i = 1; i < 650; i++) b.record(16, i * 16, "auto");
    expect(b.level).toBe(0);
    for (let i = 650; i < 920; i++) b.record(16, i * 16, "auto");
    expect(b.level).toBe(1);
    for (let i = 1; i < 100; i++) b.record(55, 14720 + i * 55, "auto");
    expect(b.level).toBe(0);
    for (let i = 1; i < 150; i++) b.record(16, 20220 + i * 16, "auto");
    expect(b.level).toBe(0);
  });
});
