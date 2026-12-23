import type { Group, Vector3 } from "three";
import type { DroneProfile } from "@/modules/sim/contracts";
export const customModel: (profile: DroneProfile, detail: boolean, tilt?: number) => Group | undefined = () =>
  undefined;
export const cameraMount: (model: string) => number[] = () => [0.062, 0.012];
export const isInterior: (id: string) => boolean = () => false;
export const clipChase: (id: string, origin: Vector3, eye: Vector3, time: number) => void = () => {};
