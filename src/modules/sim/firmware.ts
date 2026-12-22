import { Drive } from "./propulsion";
import { aircraft } from "../drones/aircraft";
import { stockParts } from "../drones/parts";
import type { Controls, DroneProfile, SensorSample } from "./contracts";
import { CONTROLLER_ABI, PARAMETERS, tuningSchema, type Tuning } from "./tuning";
export interface FirmwareModule {
  _fg_init(): number;
  _fg_version(): number;
  _fg_loop_us(): number;
  _fg_step(...args: number[]): void;
  _fg_motor(index: number): number;
  _fg_armed(): number;
  _fg_flags(): number;
  _fg_attitude(index: number): number;
  _fg_set_param(index: number, value: number): number;
  _fg_get_param(index: number): number;
  _fg_apply_config(): number;
  _fg_modes(): number;
  _fg_set_model(ix: number, iy: number, iz: number, thrust: number, quadratic: number): number;
  _fg_set_motor(index: number, x: number, y: number, reaction: number): number;
  _fg_apply_model(): number;
  _fg_rates(curve: number, roll: number, pitch: number, yaw: number): number;
  _fg_rate_setting(i: number): number;
  _fg_lift(i: number, fraction: number): number;
  _fg_flight(airborne: number, idle: number): void;
}
export class Firmware {
  constructor(readonly module: FirmwareModule) {
    if (module._fg_version() !== CONTROLLER_ABI || module._fg_init() !== 1 || module._fg_loop_us() !== 1000)
      throw new Error("The flight engine could not start. Reload the page and try again.");
  }
  configure(tuning: Tuning, profile?: DroneProfile) {
    const parsed = tuningSchema.parse(tuning);
    if (this.module._fg_armed()) throw new Error("Disarm before changing flight settings.");
    PARAMETERS.forEach((p, index) => {
      if (this.module._fg_set_param(index, parsed[p.name]) !== 1)
        throw new Error(`Flight setting rejected: ${p.label}.`);
    });
    if (this.module._fg_apply_config() !== 1) throw new Error("Flight settings could not be applied.");
    PARAMETERS.forEach((p, index) => {
      if (
        Math.abs(this.module._fg_get_param(index) - parsed[p.name]) >
        Math.max(1, Math.abs(parsed[p.name])) * 1e-6
      )
        throw new Error(`Flight setting verification failed: ${p.label}.`);
    });
    if (profile) {
      const modern = profile.parts;
      const t: Tuning = parsed;
      const rates = [
        modern ? (t.rate_curve ?? 2) : 0,
        t.roll_center ?? 150,
        t.pitch_center ?? 150,
        t.yaw_center ?? 120,
      ];
      if (
        !this.module._fg_rates(rates[0], rates[1], rates[2], rates[3]) ||
        rates.some((v, i) => Math.abs(this.module._fg_rate_setting(i) - v) > 1e-4)
      )
        throw new Error("Stick response verification failed.");
      if (modern) {
        const drive = new Drive(modern);
        for (let n = 0; n <= 50; n++) {
          const lift = Math.min(1, drive.staticPoint(n / 50, drive.maxV).thrust / profile.maxThrustN);
          if (!this.module._fg_lift(n, lift)) throw new Error("Invalid motor response.");
        }
      }
      const i = modern ? aircraft(stockParts(modern.model)).inertiaKgM2 : profile.inertiaKgM2,
        c = profile.centerOfMassFrd;
      if (!this.module._fg_set_model(i.x, i.y, i.z, profile.maxThrustN, profile.thrustQuadratic))
        throw new Error("The aircraft properties could not be applied.");
      profile.motors.forEach((m, index) => {
        if (
          !this.module._fg_set_motor(
            index,
            m.positionFrd.x - c.x,
            m.positionFrd.y - c.y,
            m.reactionSign * profile.reactionTorqueM,
          )
        )
          throw new Error("The motor geometry could not be applied.");
      });
      if (!this.module._fg_apply_model())
        throw new Error("This motor layout cannot control the aircraft. Check its geometry.");
    }
  }
  step(sensor: SensorSample, input: Controls, receiverValid = true) {
    const g = sensor.angularVelocityFrd,
      q = sensor.attitudeNed;
    this.module._fg_step(
      g.x,
      g.y,
      g.z,
      q.w,
      q.x,
      q.y,
      q.z,
      input.roll,
      input.pitch,
      input.yaw,
      input.throttle,
      Number(input.arm),
      input.mode === "angle" ? 1 : input.mode === "acro" ? 0 : -1,
      Number(receiverValid),
    );
    return [0, 1, 2, 3].map((i) => this.module._fg_motor(i));
  }
}
