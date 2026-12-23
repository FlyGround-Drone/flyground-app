import { engine } from "@/modules/catalog/engine";
// One flyable configuration per airframe. Dimensions in mm, mass in g, speeds in m/s.
// See docs/aircraft.md for reference conditions and the limits of the estimates.
export type Region = "eu" | "international";
export type SpeedProfile = {
  name: string;
  horizontal: number;
  climb: number;
  descend: number;
  acceleration: number;
  yaw: number;
  eu?: number;
};
export type Mount = {
  axes: 0 | 1 | 2 | 3;
  min: number;
  max: number;
  slew: number;
  fov: number;
};
type Style =
  | "whoop"
  | "duct"
  | "toothpick"
  | "open"
  | "racer"
  | "range"
  | "canopy"
  | "avata"
  | "fold"
  | "cage"
  | "phantom"
  | "mini"
  | "skydio";
export type SeriesEntry = {
  make: string;
  name: string;
  url: string;
  style: Style;
  paint: number;
  trim: number;
  diagonal: number;
  body: [length: number, width: number, height: number];
  spread: number;
  motor: string;
  kv: number;
  diameter: number;
  pitch: number;
  propeller?: string;
  blades: number;
  cells: number;
  mah: number;
  packG: number;
  dry: number;
  thrustRatio: number;
  tilt: number;
  roll: number;
  yaw: number;
  lens: Mount;
  speeds: SpeedProfile[];
  manual?: number;
  euManual?: number;
};
export const series = engine.series;
export function seriesEntry(model?: string): SeriesEntry | undefined {
  return model && Object.hasOwn(series, model) ? series[model] : undefined;
}
export function hasRegions(s: SeriesEntry) {
  return !!s.euManual || s.speeds.some((p) => p.eu !== undefined);
}
export function speedProfile(s: SeriesEntry, index: number, region: Region = "eu") {
  const p = s.speeds[index];
  return region === "eu" && p.eu ? { ...p, horizontal: p.eu } : p;
}
