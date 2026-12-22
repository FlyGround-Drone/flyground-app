import { defaultSettings, type Receiver, type Settings } from "./settings";
export const channels = ["throttle", "roll", "pitch", "yaw"] as const;
export type Channel = (typeof channels)[number];

export function deviceKey(pad: Gamepad) {
  return JSON.stringify([pad.id.slice(0, 200), pad.mapping, pad.axes.length, pad.buttons.length]);
}
export function selectDevice(settings: Settings, pad: Gamepad): Receiver {
  const key = deviceKey(pad);
  const previous = [settings.gamepad, ...settings.profiles].find((p) => p.key === key);
  const legacy = settings.gamepad.calibrated && !settings.gamepad.key;
  const standard = pad.mapping === "standard";
  const receiver =
    previous ??
    (legacy
      ? settings.gamepad
      : {
          ...defaultSettings().gamepad,
          throttleCentered: standard,
          calibrated: standard,
          armButton: standard && pad.buttons.length ? 0 : null,
          fasterButton: standard && pad.buttons.length > 3 ? 3 : null,
          tiltUpButton: standard && pad.buttons.length > 13 ? 12 : null,
          tiltDownButton: standard && pad.buttons.length > 13 ? 13 : null,
          pauseButton: standard && pad.buttons.length > 9 ? 9 : null,
        });
  return { ...receiver, index: pad.index, key };
}
export function bindingDown(pad: Gamepad, binding: number | null) {
  return binding !== null && (binding < 0 ? pad.axes[-1 - binding] > 0.5 : !!pad.buttons[binding]?.pressed);
}
export function compatible(pad: Gamepad | null | undefined, g: Receiver): pad is Gamepad {
  return (
    !!pad?.connected &&
    g.key === deviceKey(pad) &&
    g.calibrated &&
    Object.values(g.axes).every((a) => Number.isFinite(pad.axes[a.index])) &&
    [g.armButton, g.pauseButton, g.fasterButton, g.tiltUpButton, g.tiltDownButton].every(
      (b) => b === null || (b < 0 ? Number.isFinite(pad.axes[-1 - b]) : !!pad.buttons[b]),
    )
  );
}

// Capture the first unambiguous throw, then measure both stops before accepting the channel.
export class Calibration {
  private used = new Set<number>();
  private active?: { index: number; invert: boolean; min: number; max: number };
  readonly axes: Receiver["axes"];
  step = 0;
  constructor(
    readonly baseline: readonly number[],
    readonly receiver: Receiver,
  ) {
    this.axes = { ...receiver.axes };
    this.baseline = [...baseline];
  }
  get channel() {
    return channels[this.step];
  }
  sample(values: readonly number[]) {
    const name = this.channel;
    if (!name) return;
    const radio = name === "throttle" && !this.receiver.throttleCentered;
    if (!this.active) {
      const moved = values
        .slice(0, 32)
        .map((v, index) => ({ index, d: v - this.baseline[index] }))
        .filter((a) => !this.used.has(a.index) && Math.abs(a.d) > 0.42);
      if (moved.length !== 1) return;
      const index = moved[0].index,
        invert = moved[0].d < 0;
      this.active = { index, invert, min: this.baseline[index], max: this.baseline[index] };
    }
    const a = this.active,
      x = values[a.index];
    if (!Number.isFinite(x)) return;
    a.min = Math.max(-1, Math.min(a.min, x));
    a.max = Math.min(1, Math.max(a.max, x));
    const center = radio ? (a.min + a.max) / 2 : this.baseline[a.index];
    if (center - a.min < 0.45 || a.max - center < 0.45) return;
    if (Math.abs(x - this.baseline[a.index]) > 0.1) return;
    this.axes[name] = { ...a, center, deadzone: radio ? 0.035 : 0.06 };
    this.used.add(a.index);
    this.active = undefined;
    this.step++;
  }
}
