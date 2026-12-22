import type { SeriesEntry } from "./series";
const motorEnvelope: Record<string, [number, number]> = {};
const enclosedRadius: Record<string, number> = {};
const batteryDimensions: Record<string, number[]> = {};
export function geometry(s: SeriesEntry, model: string) {
  const [length, width, h] = s.body,
    inside = s.speeds.length > 0;
  const duct = s.style === "duct",
    micro = s.style === "whoop",
    covered = ["duct", "whoop", "cage", "avata"].includes(s.style);
  const x = s.diagonal / Math.hypot(1, s.spread) / 2,
    y = x * s.spread;
  const sweep = ["range", "open"].includes(s.style)
    ? Math.max(0, Math.min(y * 0.12, y - s.diameter * 0.51))
    : 0;
  const estimatedWidth = Math.min(width * 0.53, s.diameter * (inside ? 0.147 : micro ? 0.28 : 0.22));
  const [motorWidth, motorMount] = motorEnvelope[model] ?? [estimatedWidth, estimatedWidth * 0.74];
  const diskHeight = duct ? -h * 0.36 : covered ? h * 0.12 : h * (inside ? 0.55 : 0.48);
  const guardRadius = enclosedRadius[model] ?? (covered ? s.diameter * 0.56 : 0);
  const packSize =
    batteryDimensions[model] ??
    (inside
      ? [length * 0.55, width * 0.85, h * 0.72]
      : micro
        ? [length * 1.9, width * 0.4, 6]
        : [length * 0.61, width * 0.89, Math.min(width * 1.3, 9 + s.packG ** 0.6)]);
  const below = micro || model === "pavo20" || model === "hawk";
  const tray = model === "mach" ? diskHeight - motorMount - 9 : inside ? 0 : below ? -h * 0.52 : h * 0.56;
  const cameraX = (model === "phantom" ? 0.18 : inside ? 0.49 : 0.51) * length;
  const cameraHeight = model === "phantom" ? -85 : inside ? -h * 0.19 : h * 0.2;
  const foot =
    model === "phantom"
      ? 124
      : inside
        ? h * 0.64
        : tray < 0
          ? Math.abs(tray) + packSize[2] + 1
          : Math.max(h * 0.61, duct ? h * 0.84 : 0);
  return {
    x,
    y,
    sweep,
    inside,
    duct,
    micro,
    covered,
    motorWidth,
    motorMount,
    diskHeight,
    guardRadius,
    packSize,
    tray,
    cameraX,
    cameraHeight,
    foot,
  };
}

export const bodyOffset : (model: string) => number = () => 3;
export const raisedCamera : (model: string) => boolean = () => false;
export const cameraDrag : (model: string) => number = () => 0.0013;
export const diskHalfHeight : (model: string) => number = () => 0.002;
export const footHeight: (model: string) => number = () => 0.008;
