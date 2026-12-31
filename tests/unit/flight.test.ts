import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";
import { flight, measure } from "../../scripts/flight-metrics";
import { catalog } from "@/modules/catalog/state";
import { aircraft } from "@/modules/drones/aircraft";
import { Drive, Rotor } from "@/modules/sim/propulsion";

beforeAll(async () => {
  await RAPIER.init();
});
const { profile } = catalog.drones[0].build;

it("completes braking, dive recovery, a full roll, motor restart and wake exit", async () => {
  const result = await measure(profile);
  for (const metrics of Object.values(result))
    for (const value of Object.values(metrics)) expect(Number.isFinite(value)).toBe(true);
  expect(result.brake.distance).toBeGreaterThan(0);
  expect(result.dive.loss).toBeGreaterThan(0);
  expect(result.roll.loss).toBeGreaterThan(0);
  expect(result.restart.riseMs).toBeLessThan(250);
  expect(result.wash.rms).toBeGreaterThan(0);
  expect(result.wash.lastAbove1Ms).toBeLessThan(1000);
});

it("changes the response to the same throttle step when a single component changes", () => {
  const parts = profile.parts!;
  function acceleration(change: Partial<typeof parts>) {
    const build = { ...parts, ...change };
    const drive = new Drive(build),
      rotor = new Rotor(drive, 0);
    for (let i = 0; i < 50; i++) rotor.step(0.65, drive.maxV);
    return (4 * rotor.thrust) / aircraft(build).massKg;
  }
  const stock = acceleration({});
  expect(acceleration({ camera: true })).toBeLessThan(stock);
  expect(acceleration({ pack: "long" })).toBeLessThan(stock);
  for (const change of [{ blades: 2 }, { diameter: 114 }, { pitch: 4.5 }, { kv: 1900 }])
    expect(acceleration(change)).not.toBeCloseTo(stock, 2);
});

it.each([1, 0.5, 0.2])("holds the practice idle and tracks yaw at %s charge", async (charge) => {
  for (const pitch of [4, 4.5]) {
    const { p, input, step, rate, hover } = await flight(
      aircraft({ ...profile.parts!, pitch }),
      undefined,
      charge,
    );
    try {
      input.throttle = 0;
      let min = Infinity,
        max = 0,
        current = 0,
        drift = 0;
      for (let ms = 0; ms < 500; ms++) {
        step();
        if (ms < 400) continue;
        current += p.pack!.current / 100;
        drift = Math.max(drift, Math.abs(rate().z));
        for (const r of p.rotors) {
          min = Math.min(min, r.rpm);
          max = Math.max(max, r.rpm);
        }
      }
      expect(current).toBeGreaterThanOrEqual(0.5);
      expect(current).toBeLessThan(0.6);
      expect(min).toBeGreaterThan(540);
      expect(max).toBeLessThan(660);
      expect(max - min).toBeLessThan(60);
      expect(drift).toBeLessThan(Math.PI / 180);

      input.throttle = hover;
      for (let i = 0; i < 500; i++) step();
      // The practice curve requests 45.96 deg/s at 40% yaw.
      input.yaw = 0.4;
      const yaw = () => (rate().z * 180) / Math.PI;
      let rise = Infinity,
        peak = 0;
      for (let ms = 1; ms <= 500; ms++) {
        step();
        const speed = yaw();
        if (speed >= 0.9 * 45.96) rise = Math.min(rise, ms);
        peak = Math.max(peak, speed);
      }
      expect(rise).toBeLessThan(220);
      expect(peak).toBeLessThan(1.1 * 45.96);
      expect(Math.abs(yaw() - 45.96)).toBeLessThan(2);
      input.yaw = 0;
      for (let i = 0; i < 600; i++) step();
      expect(Math.abs(yaw())).toBeLessThan(1);
    } finally {
      p.free();
    }
  }
});
