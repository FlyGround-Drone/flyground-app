import type { Controls } from "../sim/contracts";

export const STICK_MODES = [1, 2, 3, 4] as const;
export type StickMode = (typeof STICK_MODES)[number];
export const DEFAULT_STICK_MODE = 2;
export const STICK_SIDES = ["left", "right"] as const;
export const STICK_DIRECTIONS = ["vertical", "horizontal"] as const;
export type StickSide = (typeof STICK_SIDES)[number];

export type StickAxes = {
  vertical: "throttle" | "pitch";
  horizontal: "yaw" | "roll";
};

const pitchYaw = { vertical: "pitch", horizontal: "yaw" } as const;
const pitchRoll = { vertical: "pitch", horizontal: "roll" } as const;
const throttleYaw = { vertical: "throttle", horizontal: "yaw" } as const;
const throttleRoll = { vertical: "throttle", horizontal: "roll" } as const;

export const STICK_LAYOUTS = {
  1: { left: pitchYaw, right: throttleRoll },
  2: { left: throttleYaw, right: pitchRoll },
  3: { left: pitchRoll, right: throttleYaw },
  4: { left: throttleRoll, right: pitchYaw },
} as const satisfies Record<StickMode, Record<StickSide, StickAxes>>;

export function stickPosition(controls: Pick<Controls, StickAxes[keyof StickAxes]>, axes: StickAxes) {
  return {
    x: controls[axes.horizontal],
    y: axes.vertical === "throttle" ? controls.throttle * 2 - 1 : controls.pitch,
  };
}
