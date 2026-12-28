import type { Vec3 } from "@/modules/sim/contracts";
import type { PlayableMap } from "@/modules/maps/worlds";
import { ARENA } from "@/modules/sim/reference";

export type FlightWorld = {
  id: string;
  advance(position: Vec3, time: number, dt: number): void;
  safe(position: Vec3, half: Vec3): boolean;
};
export const createWorld: (id: string, scene: unknown, spawn: Vec3) => FlightWorld = (id) => {
  throw Error("External scenery unavailable: " + id);
};
export const waterLevel: (id: string, x: number, y: number) => number | undefined = () => undefined;
export const trainingMap = ARENA.id;
export const validTrainingStart = (map: PlayableMap) => map.version === 1 && map.id === trainingMap;
export function installWorldData(_map: PlayableMap, bytes?: Uint8Array) {
  if (bytes !== undefined) throw Error("Unexpected external world data");
}
export const launchHeading: (map: PlayableMap) => number = () => 0;
