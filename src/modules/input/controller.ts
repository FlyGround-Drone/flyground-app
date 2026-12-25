import { clamp } from "@flyground/editor/modules/sim/math";
import { idleControls, type Controls } from "../sim/contracts";
import { type AxisCalibration, type Settings } from "./settings";
import { DEFAULT_STICK_MODE, STICK_LAYOUTS, type StickSide, type StickMode } from "./sticks";
export function readGamepads(): readonly (Gamepad | null)[] {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    return [];
  }
}
export function normalizeAxis(value: number, calibration: AxisCalibration) {
  const delta = value - calibration.center;
  const span = delta < 0 ? calibration.center - calibration.min : calibration.max - calibration.center;
  if (span <= 0 || !Number.isFinite(value)) return 0;
  const normalized = clamp(delta / span) * (calibration.invert ? -1 : 1);
  const magnitude = Math.abs(normalized);
  return magnitude <= calibration.deadzone
    ? 0
    : (Math.sign(normalized) * (magnitude - calibration.deadzone)) / (1 - calibration.deadzone);
}
export function gamepadControls(pad: Pick<Gamepad, "axes" | "buttons">, settings: Settings): Controls {
  const { axes, throttleCentered } = settings.gamepad;
  const read = (key: keyof typeof axes) => normalizeAxis(pad.axes[axes[key].index] ?? NaN, axes[key]);
  const t = axes.throttle,
    raw = pad.axes[t.index];
  const travel = (raw - t.min) / (t.max - t.min);
  const full = t.invert ? 1 - travel : travel;
  return {
    ...idleControls(),
    roll: read("roll"),
    pitch: read("pitch"),
    yaw: read("yaw"),
    // Centered gamepad: upper half is throttle, release returns to zero.
    // Radio: the complete calibrated travel maps to 0..1.
    throttle: throttleCentered
      ? Math.max(0, read("throttle"))
      : Number.isFinite(full)
        ? clamp((full - t.deadzone / 2) / (1 - t.deadzone), 0, 1)
        : 0,
  };
}
export class InputController {
  readonly pressed = new Set<string>();
  readonly touch = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
  protected touchMode: StickMode = DEFAULT_STICK_MODE;
  controls = idleControls();
  private buttons = new Set<number>();
  private centerHold = false;
  private lifted = false;
  toggleArm() {
    this.controls.arm = !this.controls.arm;
    if (this.centerHold && !this.controls.arm) {
      this.controls.throttle = this.touch.throttle = 0;
      this.lifted = false;
    }
  }
  setMode(mode: Controls["mode"], centerHold = false) {
    this.centerHold = centerHold;
    this.controls.mode = mode;
  }
  get touchLayout() {
    return STICK_LAYOUTS[this.touchMode];
  }
  setTouch(side: StickSide, x: number, y: number) {
    const { horizontal, vertical } = this.touchLayout[side];
    this.touch[horizontal] = x;
    this.touch[vertical] = vertical === "throttle" ? (y + 1) / 2 : y;
  }
  releaseTouch(side: StickSide) {
    const { horizontal, vertical } = this.touchLayout[side];
    this.touch[horizontal] = 0;
    if (vertical === "pitch") this.touch.pitch = 0;
    else if (this.centerHold) this.touch.throttle = this.controls.arm ? 0.5 : 0;
  }
  clear() {
    this.lifted = false;
    this.pressed.clear();
    this.buttons.clear();
    this.controls = { ...idleControls(), mode: this.controls.mode };
    this.touch.roll = this.touch.pitch = this.touch.yaw = this.touch.throttle = 0;
  }
  protected readPad(settings: Settings, pad: Gamepad): Controls {
    const { arm, mode } = this.controls;
    const sample = { ...gamepadControls(pad, settings), arm, mode };
    if (arm && this.centerHold && settings.gamepad.throttleCentered) {
      const t = settings.gamepad.axes.throttle;
      sample.throttle = (1 + normalizeAxis(pad.axes[t.index], t)) / 2;
      if (!this.lifted && sample.throttle <= 0.55) sample.throttle = 0;
    }
    return sample;
  }
  sample(settings: Settings, dt: number, pad?: Gamepad | null) {
    const arm = this.controls.arm,
      mode = this.controls.mode;
    if (settings.source === "keyboard") {
      const down = (key: keyof Settings["keys"]) => Number(this.pressed.has(settings.keys[key]));
      const travel = this.centerHold ? 1 : 0.4;
      this.controls = {
        ...this.controls,
        throttle: this.centerHold
          ? arm
            ? (1 + down("throttleUp") - down("throttleDown")) / 2
            : down("throttleUp")
          : clamp(
              this.controls.throttle + (down("throttleUp") - down("throttleDown")) * Math.min(dt, 0.2) * 0.38,
              0,
              1,
            ),
        yaw: (down("yawRight") - down("yawLeft")) * (this.centerHold ? 1 : 0.5),
        roll: (down("rollRight") - down("rollLeft")) * travel,
        pitch: (down("pitchForward") - down("pitchBack")) * travel,
      };
    } else if (settings.source === "touch") this.controls = { ...this.touch, arm, mode };
    else if (pad) this.controls = this.readPad(settings, pad);
    // Keep an idle arm command until the pilot has requested a climb.
    if (this.centerHold && arm && (settings.source !== "gamepad" || settings.gamepad.throttleCentered)) {
      if (this.controls.throttle > 0.55) this.lifted = true;
      if (!this.lifted) this.controls.throttle = 0;
    }
    return this.controls;
  }
  buttonEdge(index: number, pressed: boolean) {
    const rising = pressed && !this.buttons.has(index);
    if (pressed) this.buttons.add(index);
    else this.buttons.delete(index);
    return rising;
  }
  canArm() {
    const { throttle, roll, pitch, yaw } = this.controls;
    return throttle <= 0.03 && Math.max(Math.abs(roll), Math.abs(yaw), Math.abs(pitch)) <= 0.12;
  }
}
