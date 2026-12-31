import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";
import { measure } from "../../scripts/flight-metrics";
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
