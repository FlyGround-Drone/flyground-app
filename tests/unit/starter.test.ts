import { expect, test } from "vitest";
import { catalog } from "@/modules/catalog/state";
import { buildSchema } from "@/modules/drones/schema";
import { personalCopy } from "@/modules/drones/storage";
import { validateMap } from "@flyground/editor/modules/maps/schema";
import { ARENA } from "@/modules/sim/reference";
import { validTrainingStart } from "@/platform/environment";

test("starter aircraft are flyable and editable with distinct assistance", () => {
  expect(catalog.drones.map(d => d.build.assistance)).toEqual(["off", "position"]);
  for (const {build} of catalog.drones) {
    expect(buildSchema.parse(build)).toEqual(build);
    expect(personalCopy(build).id).toMatch(/^local-/);
    expect(build.profile.maxThrustN * 4).toBeGreaterThan(build.profile.massKg * 9.81);
  }
  expect(validTrainingStart(validateMap(ARENA))).toBe(true);
});
