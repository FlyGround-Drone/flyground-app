import { describe, expect, it } from "vitest";
import { legacyBuild, legacyReplay } from "../fixtures/legacy-flight";
import { buildSchema, readBuild } from "../../src/modules/drones/schema";
import { readReplay, replaySchema } from "../../src/modules/replays/contracts";
import { defaultTuning } from "../../src/modules/sim/tuning";

describe("controller migration", () => {
  it("prepares a review draft without changing the old physical model or applying old tuning", () => {
    const original = legacyBuild(), before = structuredClone(original), draft = readBuild(original);
    expect(original).toEqual(before);
    expect(draft).toMatchObject({ version: 2, needsReview: true, mode: "angle", revision: 1 });
    expect(draft.profile).toEqual({ ...original.profile, firmware: { name: "PX4", version: "1.17.0" } });
    expect(draft.tuning).toEqual(defaultTuning());
    expect(draft.tuning.p_roll).not.toBe(original.tuning.p_roll);
    expect(readBuild({ ...original, mode: "acro" }).mode).toBe("acro");
    expect(readBuild({ ...draft, needsReview: false }).needsReview).toBe(false);
  });
  it("rejects unknown versions, invalid old settings, impossible physics and obsolete active modes", () => {
    const original = legacyBuild();
    expect(() => readBuild({ ...original, version: 99 })).toThrow("unsupported flight model");
    expect(() => readBuild({ ...original, tuning: { ...original.tuning, p_roll: 999 } })).toThrow();
    expect(() => readBuild({ ...original, profile: { ...original.profile, inertiaKgM2: { x: 0.5, y: 0.001, z: 0.001 } } })).toThrow();
    expect(buildSchema.safeParse({ ...readBuild(original), mode: "horizon" }).success).toBe(false);
  });
  it("keeps historical replay metadata and samples together without relabeling the controller", () => {
    const old = legacyReplay(), replay = readReplay(old);
    expect(replay).toMatchObject({ abi: 2, firmware: "2026.6.2", build: { version: 1, mode: "horizon", tuning: old.build.tuning } });
    expect(replay.frames).toEqual(old.frames);
    expect(replaySchema.safeParse({ ...old, abi: 3, firmware: "1.17.0" }).success).toBe(false);
    expect(replaySchema.safeParse({ ...old, build: readBuild(old.build) }).success).toBe(false);
    expect(replaySchema.safeParse({ ...old, build: { ...old.build, profile: { ...old.build.profile, centerOfMassFrd: { x: 0.5, y: 0, z: 0 } } } }).success).toBe(false);
    expect(() => readReplay({ ...old, abi: 99 })).toThrow("unsupported flight model");
  });
});
