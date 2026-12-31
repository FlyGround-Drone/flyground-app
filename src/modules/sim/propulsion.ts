import { frames, motors, packs, propellers, type Parts } from "../drones/parts";
import { clamp } from "@flyground/editor/modules/sim/math";
export const DT = 0.001,
  G = 9.80665;
const rpmPerRad = 60 / (2 * Math.PI),
  rho = 1.225;
export function propMassG(p: Parts) {
  const presets = frames[p.model].props.map((id) => propellers[id]);
  const ref = presets.find((v) => v.blades === p.blades && v.pitch === p.pitch) ?? presets[0];
  return ref.grams * (p.diameter / ref.diameter) ** 2.5 * (p.blades / ref.blades) ** 0.78;
}
/** Effective DC motor + propeller. SI internally, datasheet pitch in inches, KV in rpm/V. */
export class Drive {
  readonly kt: number;
  readonly resistance: number;
  readonly friction: number;
  readonly inertia: number;
  readonly thrust: number;
  readonly torque: number;
  readonly radius: number;
  readonly pitchM: number;
  readonly inducedFactor: number;
  readonly wakeStep: number;
  readonly motor;
  readonly maxV: number;
  readonly maxRpm: number;
  constructor(p: Parts) {
    const m = (this.motor = motors[p.motor]),
      r = m.ref,
      b = packs[p.pack],
      d = p.diameter / 1000;
    this.maxV = b.cells * b.v;
    this.kt = rpmPerRad / p.kv;
    this.resistance = ((r.v - r.rpm / m.kv) / r.a) * (m.kv / p.kv) ** 2;
    this.friction = (m.loss * r.a * (rpmPerRad / m.kv)) / (r.rpm / rpmPerRad);
    // Scale dimensionless static Ct and Cq around each reference prop. Pitch labels
    // alone don't identify blade sections. Exponents are estimates, especially for ducts.
    const speed2 = rho * (r.rpm / 60) ** 2,
      refD = r.mm / 1000;
    const ct = (r.g * G) / 1000 / (speed2 * refD ** 4),
      cq = ((1 - m.loss) * r.a * (rpmPerRad / m.kv)) / (speed2 * refD ** 5);
    const pitch = ((p.pitch / r.pitch) * refD) / d,
      blades = p.blades / r.blades;
    this.thrust = ((ct * rho * d ** 4) / (4 * Math.PI ** 2)) * pitch ** 0.24 * blades ** 0.64;
    this.torque = ((cq * rho * d ** 5) / (4 * Math.PI ** 2)) * pitch ** 0.47 * blades ** 0.8;
    this.radius = d / 2;
    this.pitchM = p.pitch * 0.0254;
    this.inducedFactor = 1 / (2 * rho * Math.PI * this.radius ** 2);
    this.wakeStep = DT / (8 * this.radius);
    this.inertia = (0.27 * propMassG(p) * this.radius ** 2 + 0.28 * m.grams * (m.width / 2000) ** 2) / 1000;
    this.maxRpm = this.staticPoint(1, this.maxV).rpm;
  }
  duty(command: number) {
    const u = clamp(command, 0, 1);
    return u * (1 - this.motor.drive * (1 - u));
  }
  // Solve steady torque balance, including the phase current ceiling.
  staticPoint(command: number, volts: number) {
    const d = this.duty(command),
      k = this.kt,
      r = this.resistance;
    const solve = (b: number, c: number) => (2 * c) / (b + Math.sqrt(b * b + 4 * this.torque * c));
    const w = Math.min(
      solve(this.friction + (k * k) / r, (k * volts * d) / r),
      solve(this.friction, k * this.motor.limit),
    );
    const phase = ((this.torque * w + this.friction) * w) / k;
    return {
      limited: phase >= this.motor.limit - 1e-6,
      rpm: w * rpmPerRad,
      thrust: this.thrust * w * w,
      current: phase * Math.min(d, (phase * r + k * w) / Math.max(volts, 0.01)),
    };
  }
  commandFor(thrust: number, volts: number) {
    const w = Math.sqrt(Math.max(0, thrust) / this.thrust);
    const d = clamp(
      (this.kt * w + (this.resistance * (this.torque * w + this.friction) * w) / this.kt) /
        Math.max(0.01, volts),
      0,
      1,
    );
    const a = this.motor.drive;
    return (2 * d) / (1 - a + Math.sqrt((1 - a) ** 2 + 4 * a * d));
  }
}

export class Rotor {
  speed = 0;
  thrust = 0;
  reaction = 0;
  current = 0;
  induced = 0;
  wake = 0;
  phase = 0;
  get rpm() {
    return this.speed * rpmPerRad;
  }
  constructor(
    readonly drive: Drive,
    readonly index: number,
  ) {}
  step(command: number, v: number, down = 0, cross = 0) {
    const m = this.drive,
      w = this.speed,
      d = m.duty(command);
    // Recirculation peaks near one induced velocity of descent, fading smoothly
    // at hover and in fast dives. The low-speed floor must not create a wake.
    const flow = Math.max(0.8, this.induced),
      ratio = down / flow,
      lateral = cross / flow,
      band = Math.max(0, ratio * (2 - ratio));
    const ingestion = w > 0 ? (band * band * (this.induced / flow)) / (1 + lateral * lateral) : 0;
    // Crossflow both prevents re-entry and carries an existing wake away.
    this.wake += (ingestion - this.wake) * (1 - Math.exp(-m.wakeStep * (flow + cross)));
    this.phase += DT * (45 + flow * 4 + this.index * 5);
    const turbulence =
      this.wake * (0.16 + 0.1 * Math.sin(this.phase + this.index * 2) + 0.05 * Math.sin(2.31 * this.phase));
    // Only the clean fraction of the disk gets the positive axial inflow gain.
    const advance =
      clamp(down / Math.max(2, (w * m.pitchM) / (2 * Math.PI)), -1.6, 1) * (down > 0 ? 1 - this.wake : 1);
    const load = m.torque * (1 + 0.18 * advance - 0.42 * turbulence);
    // Backward Euler for back EMF and viscous loss. Current-limited acceleration
    // and active braking, with no energy credit for dissipation in the ESC.
    const emf = m.kt * w,
      limit = m.motor.limit;
    const phase = clamp((d * v - emf) / m.resistance, -0.65 * limit, limit);
    const damping = Math.abs(phase) < limit && phase > -0.65 * limit ? m.kt ** 2 / m.resistance : 0;
    const dw =
      ((phase * m.kt - (m.friction + load * w) * w) * DT) /
      (m.inertia + DT * (damping + m.friction + 2 * load * w));
    this.speed = Math.max(0, w + dw);
    const current = phase - (damping * (this.speed - w)) / m.kt;
    this.current =
      Math.max(0, current) * Math.min(d, (emf + m.resistance * Math.max(0, current)) / Math.max(v, 0.01));
    this.reaction = current * m.kt - m.friction * this.speed;
    this.thrust =
      m.thrust * this.speed ** 2 * (1 + 0.36 * advance - turbulence + 0.06 * clamp(lateral - 0.4, 0, 1));
    const target = Math.sqrt(this.thrust * m.inducedFactor);
    this.induced += (target - this.induced) * (1 - Math.exp((-DT * Math.max(1, target)) / (3 * m.radius)));
  }
}

export class Pack {
  remaining = 1;
  current = 0;
  polarization = 0;
  voltage: number;
  readonly spec;
  readonly idle: number;
  constructor(p: Parts) {
    this.spec = packs[p.pack];
    this.idle = frames[p.model].idleA;
    this.voltage = this.spec.v * this.spec.cells;
  }
  openCircuit(s: number) {
    return (
      this.spec.cells * (3.25 + 0.4 * (1 - Math.exp(-s * 19)) + 0.29 * s + (this.spec.v - 3.94) * s ** 7)
    );
  }
  resistance(s: number) {
    return this.spec.ohms * (1 + 0.6 * (1 - s) ** 3);
  }
  step(amps: number) {
    const b = this.spec;
    this.current = this.remaining > 0 ? amps + this.idle : 0;
    this.remaining = Math.max(0, this.remaining - (this.current * DT) / (b.mah * 3.6));
    const s = this.remaining;
    const open = this.openCircuit(s);
    const drop = this.current * this.resistance(s);
    this.polarization += (drop - this.polarization) * (DT / 0.55);
    this.voltage = s > 0 ? Math.max(b.cells * 2.7, open - 0.73 * drop - 0.27 * this.polarization) : 0;
  }
}

/** Short static sweep with settled pack sag at fixed full charge. */
export function performance(p: Parts, mass: number, throttleLimit = 1, motorLimit = 1) {
  const drive = new Drive(p),
    pack = new Pack(p);
  function measure(u: number) {
    const command = Math.min(u * throttleLimit, motorLimit);
    let v = drive.maxV;
    for (let i = 0; i < 14; i++) {
      const current = 4 * drive.staticPoint(command, v).current + pack.idle;
      v = (v + Math.max(pack.spec.cells * 2.7, drive.maxV - pack.spec.ohms * current)) / 2;
    }
    const r = drive.staticPoint(command, v);
    return { limited: r.limited, thrust: r.thrust * 4, current: r.current * 4 + pack.idle, rpm: r.rpm };
  }
  const points = Array.from({ length: 21 }, (_, i) => measure(i / 20)),
    peak = points[20],
    weight = mass * G;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 15; i++) {
    const mid = (hi + lo) / 2;
    if (measure(mid).thrust >= weight) hi = mid;
    else lo = mid;
  }
  const motor = new Rotor(drive, 0);
  let ms = 0;
  while (motor.thrust * 4 < 0.9 * peak.thrust && ms < 1000) {
    motor.step(Math.min(throttleLimit, motorLimit), pack.voltage);
    pack.step(4 * motor.current);
    ms++;
  }
  // Sum time across 2% charge intervals. End early when voltage or output
  // limits no longer permit hover. Ignore transients over this longer time scale.
  let minutes = 0;
  for (let n = 0; n < 40; n++) {
    const s = 0.99 - n * 0.02,
      open = pack.openCircuit(s);
    let v = open,
      current = 0;
    for (let j = 0; j < 10; j++) {
      const cmd = drive.commandFor(weight / 4, v);
      current = 4 * drive.staticPoint(cmd, v).current + pack.idle;
      v = Math.max(pack.spec.cells * 2.7, open - current * pack.resistance(s));
    }
    if (4 * drive.staticPoint(Math.min(throttleLimit, motorLimit), v).thrust < weight) break;
    minutes += (((60 * pack.spec.mah) / 1000) * 0.02) / current;
  }
  return { points, peak, ratio: peak.thrust / weight, hover: hi, ms, minutes };
}
