import type { Profile } from "./profiles";

export type Motion = { from: number; to: 0 | 1; at: number; duration: number };
export type Goggles = { profile: Profile; motion: Motion; reduced: boolean };
export const duration = 850;
export function progress(m: Motion, now: number) {
  if (!m.duration) return m.to;
  return m.from + (m.to - m.from) * Math.min(1, Math.max(0, (now - m.at) / m.duration));
}
export function motion(to: 0 | 1, now: number, reduced: boolean, previous?: Motion): Motion {
  const from = previous ? progress(previous, now) : 1 - to;
  return { from, to, at: now, duration: reduced ? 0 : duration * Math.abs(to - from) };
}
export function smooth(a: number, b: number, x: number) {
  const n = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return n * n * (3 - 2 * n);
}
export function imageSettings(p: Profile, signal: number, light: number) {
  const analog = p.type === "analog",
    auto = !analog && p.auto;
  const loss = 1 - Math.max(0, Math.min(1, signal)),
    poor = 1 - p.quality / 100;
  const damage = analog
    ? Math.min(1, loss + poor * 0.32 + p.interference * 0.001)
    : Math.min(1, loss + poor * 0.4);
  return {
    analog,
    damage,
    brightness: auto ? 1 + (0.5 - light) * 0.85 : 0.45 + p.brightness * 0.011,
    contrast: auto ? 1.06 + Math.abs(0.5 - light) * 0.24 : 0.35 + p.contrast * 0.013,
    saturation: (p.saturation / 50) * (1 - damage * (analog ? 0.68 : 0.18)),
    sharpness: p.sharpness / 50 - 1,
    grain: analog ? Math.min(1, 0.008 + p.grain * 0.003 + damage * damage * 0.8) : 0,
    tear: analog ? damage * (0.15 + p.interference / 65) : 0,
    lines: analog ? Math.round(560 - 280 * poor - 105 * loss) : Math.round(1440 - 920 * poor - 370 * loss),
  };
}
export type ImageSettings = ReturnType<typeof imageSettings>;
export function luminance(data: Uint8ClampedArray | Uint8Array) {
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.213 + data[i + 1] * 0.715 + data[i + 2] * 0.072;
  return (sum * 4) / (data.length * 255);
}
