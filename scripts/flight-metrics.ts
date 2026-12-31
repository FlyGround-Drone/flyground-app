// Fixed pilot inputs and initial velocities for comparing two revisions locally.
import { pathToFileURL } from "node:url";
import RAPIER from "@dimforge/rapier3d-compat";
import { unrotate } from "@flyground/editor/modules/sim/math";
import { aircraft } from "../src/modules/drones/aircraft";
import { stockParts } from "../src/modules/drones/parts";
import { idleControls, type Controls, type DroneProfile } from "../src/modules/sim/contracts";
import { Firmware } from "../src/modules/sim/firmware";
import { Physics } from "../src/modules/sim/physics";
import { G, performance as bench } from "../src/modules/sim/propulsion";
import { ARENA } from "../src/modules/sim/reference";
import { aircraftTuning } from "../src/modules/sim/tuning";

export async function flight(
  profile: DroneProfile,
  tuning = aircraftTuning(profile.parts!.model),
  charge = 1,
) {
  const url = pathToFileURL("public/firmware/controller.mjs").href;
  const create = (await import(/* @vite-ignore */ url)).default;
  const fw = new Firmware(await create({ print: () => {} }));
  fw.configure(tuning, profile);
  const p = new Physics(profile, { ...ARENA, spawn: { x: 0, y: 0, z: 100 }, boxes: [] });
  const pack = p.pack!;
  pack.remaining = charge;
  pack.voltage = p.voltage = pack.openCircuit(charge);
  const input: Controls = { ...idleControls(), mode: "acro" };
  const hover = bench(profile.parts!, profile.massKg).hover;
  const step = () => p.step(fw, input);
  step();
  input.arm = true;
  step();
  input.throttle = hover;
  for (let i = 0; i < 400; i++) step();
  if (!fw.module._fg_armed()) {
    p.free();
    throw Error("Failed to arm " + profile.name);
  }
  const rate = () => unrotate(p.body.angvel(), p.body.rotation());
  return { p, input, step, rate, hover };
}

type Flight = Awaited<ReturnType<typeof flight>>;
const degrees = 180 / Math.PI;
const maneuvers = {
  brake({ p, input, step }: Flight) {
    p.body.setLinvel({ x: 10, y: 0, z: 0 }, true);
    input.mode = "angle";
    input.pitch = -0.3;
    let speed = 10,
      peak = 0,
      distance = 0;
    for (let ms = 1; ms <= 5000; ms++) {
      step();
      const v = p.body.linvel(),
        next = Math.hypot(v.x, v.y);
      peak = Math.max(peak, (speed - next) * 1000);
      distance += (speed + next) / 2000;
      if (next <= 1) return { distance, ms, peak };
      speed = next;
    }
  },
  dive({ p, input, step, hover }: Flight) {
    p.body.setLinvel({ x: 0, y: 0, z: -10 }, true);
    input.throttle = Math.min(1, hover * 1.35);
    const start = p.body.translation().z;
    for (let ms = 1; ms <= 5000; ms++) {
      step();
      const v = p.body.linvel();
      if (v.z >= 0) return { ms, loss: start - p.body.translation().z, residual: Math.hypot(v.x, v.y) };
    }
  },
  roll({ p, input, step, rate }: Flight) {
    const start = p.body.translation().z;
    const duration = Math.round(360000 / aircraftTuning(p.profile.parts!.model).roll_rate_max);
    let loss = 0,
      rotation = 0;
    input.roll = 1;
    for (let ms = 1; ms <= duration + 2000; ms++) {
      if (ms === duration + 1) {
        input.roll = 0;
        input.mode = "angle";
      }
      step();
      const speed = rate().x * degrees;
      rotation += speed / 1000;
      loss = Math.max(loss, start - p.body.translation().z);
      const q = p.body.rotation();
      // In ENU, the FRD down axis points down within five degrees of level.
      if (
        ms > duration &&
        rotation > 330 &&
        Math.abs(speed) < 10 &&
        q.x ** 2 + q.y ** 2 > Math.cos(2.5 / degrees) ** 2
      )
        return { loss, settleMs: ms - duration };
    }
  },
  restart({ p, input, step, hover }: Flight) {
    input.throttle = 0;
    for (let i = 0; i < 500; i++) step();
    input.throttle = hover;
    const thrust: number[] = [];
    let peak = -Infinity;
    for (let i = 0; i < 500; i++) {
      const v = p.body.linvel().z;
      step();
      peak = Math.max(peak, (p.body.linvel().z - v) * 1000);
      thrust.push(p.rotors.reduce((sum, r) => sum + r.thrust, 0));
    }
    const settled = thrust.slice(-100).reduce((a, b) => a + b) / 100;
    const index = thrust.findIndex((t) => t >= 0.9 * settled);
    if (settled > 0 && index >= 0) return { riseMs: 1 + index, peak };
  },
  wash({ p, step, rate, input, hover }: Flight) {
    // Fix the entry speed from disk loading at 1.225 kg/m³, independently of
    // either revision's instantaneous wake state after the warmup.
    const diskArea = Math.PI * p.drive!.radius ** 2;
    const descent = Math.sqrt((p.profile.massKg * G) / (4 * 2 * 1.225 * diskArea));
    p.body.setLinvel({ x: 0, y: 0, z: -descent }, true);
    for (let i = 0; i < 300; i++) step();
    // Recover with a crosswind and no roll or pitch demand.
    p.conditions = { ...p.conditions, windMs: 8 };
    input.throttle = Math.min(1, hover * 1.35);
    let peak = 0,
      energy = 0,
      lastSwingMs = 0;
    // A sustained wind can leave a slow pitch drift. Measure peak-to-peak
    // motion in 100 ms windows so this does not count as persistent buffeting.
    for (let end = 100; end <= 3000; end += 100) {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (let i = 0; i < 100; i++) {
        step();
        const { x, y } = rate();
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        if (end <= 1000) {
          const speed = Math.hypot(x, y) * degrees;
          peak = Math.max(peak, speed);
          energy += speed ** 2;
        }
      }
      if (Math.max(maxX - minX, maxY - minY) * degrees > 1) lastSwingMs = end;
    }
    return { peak, rms: Math.sqrt(energy / 1000), lastSwingMs };
  },
};

export async function measure(profile: DroneProfile) {
  const results: Record<string, Record<string, number>> = {};
  for (const [name, run] of Object.entries(maneuvers)) {
    const f = await flight(profile);
    try {
      const metrics = run(f);
      if (!metrics) throw Error(profile.name + " did not complete " + name);
      results[name] = metrics;
    } finally {
      f.p.free();
    }
  }
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  RAPIER.init().then(async () =>
    console.log(JSON.stringify(await measure(aircraft(stockParts("practice"))))),
  );
}
