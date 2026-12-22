import { z } from "zod";
import type { DroneProfile, Vec3 } from "./contracts";

export const conditionsSchema = z.object({
  windMs: z.number().min(0).max(10),
  // Compass bearing the wind blows towards, clockwise from north.
  bearing: z.number().min(0).max(360),
  gusts: z.boolean(),
  groundEffect: z.boolean(),
});
export type FlightConditions = z.infer<typeof conditionsSchema>;
export const STILL_AIR: FlightConditions = { windMs: 0, bearing: 90, gusts: false, groundEffect: false };
export const FREE_FLIGHT: FlightConditions = { ...STILL_AIR, groundEffect: true };

export function airVelocity(v: Vec3, conditions: FlightConditions, time: number): Vec3 {
  if (!conditions.windMs) return v;
  const angle = (conditions.bearing * Math.PI) / 180;
  const gust = conditions.gusts ? 0.18 * Math.sin(time * 1.37) + 0.12 * Math.sin(time * 3.11) : 0;
  const speed = conditions.windMs * (1 + gust);
  return { x: v.x - speed * Math.sin(angle), y: v.y - speed * Math.cos(angle), z: v.z };
}

// Conservative estimate from motor spacing. Cosmetic prop dimensions have no physical effect.
export function estimatedRadius({ motors }: DroneProfile) {
  let spacing = Infinity;
  for (const [i, { positionFrd: a }] of motors.entries()) {
    for (const { positionFrd: b } of motors.slice(i + 1))
      spacing = Math.min(spacing, Math.hypot(a.x - b.x, a.y - b.y));
  }
  return Math.max(0.01, Math.min(0.15, 0.39 * spacing));
}
export function liftGain(distance: number, radius: number) {
  return 1 + 0.09 * Math.max(0, 1 - Math.max(0, distance) / (radius * 4)) ** 2;
}
