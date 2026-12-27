import type {FlightOptions,LiveAction} from "./flight-options";
import type { PlayableMap } from "@/modules/maps/worlds";
import type { CatalogVisual } from "@/modules/catalog/engine";
import type { Parts } from "../drones/parts";
import type { FlightConditions } from "./conditions";
import type { Tuning } from "./tuning";
import type { AssistanceMode } from "../drones/schema";
import type { ExerciseId, TrainingState } from "../training/exercises";
import type { ReplayFrame } from "../replays/contracts";
import type { Vec3, Quat } from "@flyground/editor/modules/maps/contracts";
export type { Vec3, Quat, ArenaBox, MapTransform, MapManifest, CollisionMesh } from "@flyground/editor/modules/maps/contracts";
export type FlightMode = "angle" | "acro";
export type InputSource = "keyboard" | "gamepad" | "touch";
export interface Controls {
  roll: number; pitch: number; yaw: number; throttle: number;
  arm: boolean; mode: FlightMode;
}
export const idleControls = (): Controls => ({ roll: 0, pitch: 0, yaw: 0, throttle: 0, arm: false, mode: "angle" });
export interface SensorSample { angularVelocityFrd: Vec3; specificForceFrd: Vec3; attitudeNed: Quat }
export interface DroneProfile {
  catalog?: CatalogVisual;
  version: 1 | 2; parts?: Parts; id: string; name: string; confidence: "estimated" | "calibrated" | "experimental";
  massKg: number; inertiaKgM2: Vec3; centerOfMassFrd: Vec3;
  motors: { positionFrd: Vec3; reactionSign: number }[];
  maxThrustN: number; motorTimeConstantS: number; thrustQuadratic: number;
  reactionTorqueM: number; dragCoefficient: number; angularDrag: number;
  battery: { cells: number; capacityMah: number; resistanceOhm: number; maxCellVoltage?: number; idleCurrentA?: number; loadCurrentScale?: number };
  collisionHalfExtents: Vec3;
  visual?: { propRadiusM: number };
  /** Provenance only; the worker validates the current controller with profileSchema. */
  firmware: { name: string; version: string };
}
export interface Snapshot {
  version: 1; time: number; position: Vec3; rotation: Quat; velocity: Vec3;
  motors: number[]; armed: boolean; armingFlags: number; attitude: number[];
  signal?: number; immersion?: number;
  gimbal?:number; speedProfile?:number;
  rpm?: number[]; currentA?: number; voltage: number; batteryRemaining: number; physicsMs: number; lagMs: number;
}
export type SuspensionReason = "manual" | "graphics" | "context" | "input" | "backlog";
export interface Suspension {
  type: "suspended";
  id: number;
  reason: SuspensionReason;
  automatic: boolean;
  at: number;
  throttle: number;
  snapshot: Snapshot;
}
export type WorkerRequest =
  | { type: "adjust"; action:LiveAction }
  | { type: "init"; engine?: Uint8Array; worldData?: Uint8Array; options?: FlightOptions; conditions?: FlightConditions; map: PlayableMap; profile: DroneProfile; tuning?: Tuning; assistance?: AssistanceMode; exercise?: ExerciseId }
  | { type: "controls"; controls: Controls }
  | { type: "resume"; controls: Controls }
  | { type: "suspend"; reason: "manual" | "graphics" | "context" }
  | { type: "continue"; id: number; automatic: boolean; controls: Controls }
  | { type: "freeze"; hold: string }
  | { type: "thaw"; hold: string; controls: Controls }
  | { type: "pause"; hold?: string }
  | { type: "conditions"; conditions: FlightConditions }
  | { type: "reset"; spawn?: Vec3; race?: "start" | "practice" }
  | { type: "record"; enabled: boolean }
  | { type: "view"; fpv: boolean };
export type WorkerResponse =
  | Suspension
  | { type: "continued"; id: number; armed: boolean }
  | { type: "race"; state?: import("@flyground/editor/modules/studio/race").Progress }
  | { type: "ready"; snapshot: Snapshot }
  | { type: "snapshot"; snapshot: Snapshot }
  | { type: "training"; state: TrainingState }
  | { type: "recorded"; frames: ReplayFrame[]; atLimit: boolean }
  | { type: "checkpointBlocked" }
  | { type: "paused"; reason: string; ended?: "signal" | "water" }
  | { type: "error"; message: string };
