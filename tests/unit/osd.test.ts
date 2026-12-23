import { describe, expect, it } from "vitest";
import {
  presets,
  defaults,
  selected,
  settingsSchema,
  canPlace,
  nearest,
  place,
  profileSchema,
  profileLimit,
} from "../../src/modules/osd/profiles";
import { duration, imageSettings, luminance, motion, progress } from "../../src/modules/osd/video";
import { telemetry } from "../../src/modules/osd/telemetry";
import type { Snapshot } from "../../src/modules/sim/contracts";

describe("pilot goggles", () => {
  it("keeps the normal display by default and stores just the preset reference", () => {
    expect(defaults).toEqual({ version: 1, start: false, active: "digital", custom: [] });
    expect(selected(defaults)).toBe(presets.digital);
    expect(selected({ ...defaults, active: "analog" }).items.map((i) => i.kind)).toEqual([
      "voltage",
      "timer",
      "throttle",
      "mode",
      "warnings",
    ]);
    for (const preset of Object.values(presets)) {
      const custom = { ...preset, name: "Mine", id: crypto.randomUUID() };
      expect(profileSchema.parse(custom)).toEqual(custom);
      expect(settingsSchema.safeParse({ ...defaults, active: custom.id }).success).toBe(false);
      expect(settingsSchema.safeParse({ ...defaults, active: custom.id, custom: [custom] }).success).toBe(
        true,
      );
      expect(settingsSchema.safeParse({ ...defaults, custom: [custom, custom] }).success).toBe(false);
      expect(settingsSchema.safeParse({ ...defaults, custom: [preset] }).success).toBe(false);
      expect(
        settingsSchema.safeParse({
          ...defaults,
          custom: Array.from({ length: profileLimit + 1 }, () => ({ ...custom, id: crypto.randomUUID() })),
        }).success,
      ).toBe(false);
    }
  });
  it("rejects malformed, duplicate, overlapping or clipped instruments", () => {
    const base = { ...presets.digital, id: crypto.randomUUID(), name: "Racing" };
    const timer = place("timer", 0, 16);
    for (const patch of [
      { name: " " },
      { quality: 102 },
      { auto: 1 },
      { brightness: -1 },
      { type: "unknown" },
      { items: [timer, place("timer", 10, 2)] },
      { items: [timer, place("mode", 1, 15)] },
      { items: [place("mode", 29, 16)] },
      { items: [{ ...timer, opacity: 0 }] },
      { items: [{ ...timer, size: 160 }] },
    ]) {
      expect(profileSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
    const items = [timer, place("mode", 5, 16)];
    expect(canPlace(items, { ...timer, x: 1 })).toBe(false);
    expect(nearest(items, timer, (i) => i.y < 16)).toEqual({ ...timer, y: 15 });
    expect(nearest(items, timer, () => false)).toBeUndefined();
    expect(items[0].y).toBe(16);
  });
  it("reverses an in-progress animation continuously and skips motion when requested", () => {
    const wear = motion(1, 100, false);
    const at = 100 + duration * 0.4;
    const remove = motion(0, at, false, wear);
    expect(progress(wear, at)).toBeCloseTo(0.4);
    expect(progress(remove, at)).toEqual(progress(wear, at));
    expect(progress(remove, at + duration * 0.4)).toBe(0);
    expect(progress(motion(1, at, true), at)).toBe(1);
    expect(progress(motion(0, at, true), at)).toBe(0);
  });
  it("combines link loss with quality and adapts exposure only in digital auto mode", () => {
    for (const profile of Object.values(presets)) {
      const good = imageSettings(profile, 1, 0.2),
        weak = imageSettings(profile, 0.25, 0.2);
      expect(weak.damage).toBeGreaterThan(good.damage);
      expect(weak.lines).toBeLessThan(good.lines);
      expect(imageSettings({ ...profile, quality: 20 }, 1, 0.2).lines).toBeLessThan(good.lines);
      expect(imageSettings({ ...profile, auto: false }, 1, 0.9).brightness).toBeCloseTo(1);
      expect(imageSettings(profile, 1, 0.8).brightness < good.brightness).toBe(profile.type === "digital");
      expect(weak.grain > good.grain && weak.tear > good.tear).toBe(profile.type === "analog");
    }
    expect(luminance(new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]))).toBeCloseTo(0.5);
  });
  it("reports relative ENU telemetry, never guesses missing current or reception", () => {
    const s = {
      time: 75.8,
      attitude: [0, 0, -90],
      position: { x: 4, y: 3, z: 120 },
      velocity: { x: 3, y: 4, z: -2 },
      voltage: 16,
      batteryRemaining: 0.75,
    } as Snapshot;
    const data = telemetry(s, { x: 10, y: 3, z: 100 }, 4, 1200, 0.35);
    expect(data).toMatchObject({
      heading: 0,
      home: 90,
      timer: "01:15",
      speed: 5,
      climb: -2,
      height: 20,
      distance: 6,
      cell: 4,
      battery: 75,
      consumed: 300,
      throttle: 35,
    });
    expect(data.current).toBeUndefined();
    expect(data.signal).toBeUndefined();
  });
});
