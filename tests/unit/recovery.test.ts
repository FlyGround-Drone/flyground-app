import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { idleControls, type Snapshot, type Suspension, type WorkerRequest, type WorkerResponse } from "@/modules/sim/contracts";
import { ARENA, REFERENCE_DRONE } from "@/modules/sim/reference";

// Run the actual worker and both Wasm modules. Only the wall clock and
// message transport are controlled, so no sleeps or machine speed assumptions.
let now = 0, tick: () => void;
let snapshot: Snapshot, hold: Suspension;
const events: WorkerResponse[] = [];
const controls = { ...idleControls(), arm: true, throttle: 0.4 };
const send = (data: WorkerRequest) => self.onmessage!(new MessageEvent("message", { data }));
function advance(ms: number, live = true) {
  while (ms > 0) {
    const dt = Math.min(ms, 8);
    now += dt;
    if (live) send({ type: "controls", controls });
    tick();
    ms -= dt;
  }
}
function resume(automatic: boolean, id = hold.id) {
  send({ type: "continue", automatic, id, controls });
}
beforeAll(async () => {
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("onmessage", null);
  vi.stubGlobal("postMessage", (event: WorkerResponse) => {
    events.push(event);
    if ("snapshot" in event) snapshot = event.snapshot;
    if (event.type === "suspended") hold = event;
  });
  vi.stubGlobal("setInterval", (callback: () => void) => { tick = callback; });
  vi.spyOn(performance, "now").mockImplementation(() => now);
  await import("@/modules/sim/simulation.worker");
});
afterAll(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
beforeEach(async () => {
  events.length = 0;
  send({ type: "init", map: { ...ARENA, spawn: { x: 0, y: 0, z: 10 } }, profile: REFERENCE_DRONE });
  await vi.waitFor(() => expect(events.at(-1)?.type).toBe("ready"), { timeout: 10000 });
  send({ type: "resume", controls: idleControls() });
  send({ type: "controls", controls: { ...controls, throttle: 0 } });
  advance(8, false);
  advance(160);
  expect(snapshot.armed).toBe(true);
  expect(snapshot.motors.every(motor => motor > 0)).toBe(true);
  events.length = 0;
});

it.each([400, 1900, 2000, 5000])("recovers a %i ms input gap without simulating the wait", (ms) => {
  advance(256, false);
  expect(hold).toMatchObject({ automatic: true, reason: "input", throttle: 0.4 });
  const held = snapshot;
  advance(ms - 256, false);
  expect(snapshot).toEqual(held);
  expect(hold.automatic).toBe(ms < 2000);
  resume(true);
  if (ms >= 2000) {
    expect(events.at(-1)?.type).toBe("suspended");
    resume(false);
  }
  expect(events.at(-1)).toMatchObject({ type: "continued", armed: true });
  advance(24);
  expect(snapshot.time - held.time).toBeGreaterThan(0);
  expect(snapshot.time - held.time).toBeLessThan(0.025);
  expect(Math.abs(snapshot.position.z - held.position.z)).toBeLessThan(0.1);
  expect(snapshot.armed).toBe(true);
  expect(snapshot.motors.every(motor => motor > 0)).toBe(true);
});

it("absorbs an isolated worker stall, then requires a click for a repeated overload", () => {
  const before = snapshot.time;
  now += 170;
  send({ type: "controls", controls });
  tick();
  expect(hold).toMatchObject({ reason: "backlog", automatic: true });
  expect(snapshot.time - before).toBeLessThan(0.016);
  resume(true);
  advance(32);
  now += 170;
  tick();
  expect(hold).toMatchObject({ reason: "backlog", automatic: false });
  resume(true);
  expect(events.at(-1)?.type).toBe("suspended");
  resume(false);
  expect(events.at(-1)).toMatchObject({ type: "continued", armed: true });
});

it.each(["manual", "graphics", "context"] as const)("preserves the recorder and rejects stale resumes after %s", (reason) => {
  send({ type: "record", enabled: true });
  advance(100);
  send({ type: "suspend", reason });
  expect(hold).toMatchObject({ reason, automatic: false });
  const held = snapshot;
  send({ type: "resume", controls: idleControls() });
  resume(false, hold.id - 1);
  advance(5000);
  expect(snapshot).toEqual(held);
  expect(events.at(-1)?.type).toBe("suspended");
  resume(false);
  advance(100);
  send({ type: "record", enabled: false });
  const recording = events.at(-1);
  expect(recording?.type).toBe("recorded");
  if (recording?.type !== "recorded") return;
  expect(recording.frames).toHaveLength(4);
  expect(recording.frames.every(frame => frame.snapshot.armed)).toBe(true);
  expect(recording.frames[3].snapshot.time - recording.frames[0].snapshot.time).toBeCloseTo(0.15);
});

it("cancels a suspension on safety pause and cannot arm through a stale continuation", () => {
  advance(300, false);
  send({ type: "pause" });
  resume(true);
  advance(50);
  expect(snapshot.armed).toBe(false);
  expect(snapshot.motors).toEqual([0, 0, 0, 0]);
  expect(events.at(-1)?.type).toBe("paused");
});

it("expires automatic recovery even when the worker timer has not fired again", () => {
  advance(256, false);
  now += 1744;
  resume(true);
  expect(events.at(-1)).toMatchObject({ type: "suspended", automatic: false });
  resume(false);
  expect(events.at(-1)).toMatchObject({ type: "continued", armed: true });
});

it("gives a verification hold priority over pending flight recovery", () => {
  advance(256, false);
  send({ type: "freeze", hold: "verification" });
  const held = snapshot;
  resume(true);
  send({ type: "suspend", reason: "manual" });
  send({ type: "pause" });
  advance(3000);
  expect(snapshot).toEqual(held);
  expect(events.at(-1)?.type).toBe("snapshot");
  send({ type: "thaw", hold: "verification", controls });
  advance(24);
  expect(snapshot.armed).toBe(true);
  expect(snapshot.time).toBeGreaterThan(held.time);
});

it("cannot use a continuation to arm an unarmed flight", () => {
  send({ type: "controls", controls: idleControls() });
  advance(8, false);
  expect(snapshot.armed).toBe(false);
  advance(256, false);
  expect(hold.snapshot.armed).toBe(false);
  resume(true);
  expect(events.at(-1)?.type).toBe("paused");
  expect(snapshot.armed).toBe(false);
});
