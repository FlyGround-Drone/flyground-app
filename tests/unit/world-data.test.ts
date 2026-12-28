import { expect, it } from "vitest";
import { ARENA } from "../../src/modules/sim/reference";
import { launchHeading, installWorldData } from "../../src/platform/environment";
import { WorldData, worldBytes } from "../../src/platform/world-data";

it("keeps local flights self-contained and rejects external geometry in the worker", () => {
  expect(WorldData({ map: ARENA, children: "local" })).toBe("local");
  expect(worldBytes(ARENA)).toBeUndefined();
  expect(launchHeading(ARENA)).toBe(0);
  expect(() => installWorldData(ARENA)).not.toThrow();
  expect(() => installWorldData(ARENA, new Uint8Array(1))).toThrow("Unexpected");
});
