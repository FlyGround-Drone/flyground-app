import type { Settings } from "./settings";
import { STICK_DIRECTIONS, STICK_LAYOUTS, STICK_SIDES, type StickMode } from "./sticks";

export const AXIS_KEYS = {
  throttle: ["throttleUp", "throttleDown"],
  pitch: ["pitchForward", "pitchBack"],
  yaw: ["yawLeft", "yawRight"],
  roll: ["rollLeft", "rollRight"],
} as const;

// Keep each physical key on its stick, including any custom bindings.
export function remapStickKeys(keys: Settings["keys"], from: StickMode, to: StickMode) {
  const next = { ...keys };
  for (const side of STICK_SIDES) {
    for (const direction of STICK_DIRECTIONS) {
      const previous = AXIS_KEYS[STICK_LAYOUTS[from][side][direction]];
      const target = AXIS_KEYS[STICK_LAYOUTS[to][side][direction]];
      next[target[0]] = keys[previous[0]];
      next[target[1]] = keys[previous[1]];
    }
  }
  return next;
}

// KeyboardEvent.code identifies the same physical position on both layouts.
export function keyLabel(code: string, layout: Settings["layout"]) {
  const key = code.replace("Key", "").replace("Arrow", "");
  return layout === "azerty" ? ({ W: "Z", A: "Q", Q: "A", Z: "W" }[key] ?? key) : key;
}
