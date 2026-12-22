import { trainingMap } from "@/platform/environment";
import type { Snapshot, Vec3 } from "../sim/contracts";
export const EXERCISES = [
  { id: "takeoff", title: "01 · Leave the ground", description: "Arm, climb to 1–2.5 m above launch and stay there for 2 seconds." },
  { id: "hover", title: "02 · Find your hover", description: "Hold 1–2.5 m above launch, within 2 m of the pad, below 0.6 m/s for 5 seconds." },
  { id: "move", title: "03 · Move with intent", description: "Travel 4 m from the pad at 0.8–3 m height, then settle below 0.6 m/s for 2 seconds." },
  { id: "land", title: "04 · Come home", description: "Take off, return within 1.5 m of the pad, touch down gently and disarm." },
  { id: "gates", title: "05 · Through the gates", description: "Fly forward through all three orange gates in order. Time starts at gate one." },
  { id: "fpv", title: "06 · Your first FPV lap", description: "With assistance off and FPV selected, fly through all three gates in order." },
] as const;
export type ExerciseId = typeof EXERCISES[number]["id"];
export interface TrainingState { exercise: ExerciseId; heldSeconds: number; gate: number; complete: boolean; elapsed: number; airborne: boolean }
export class ExerciseTracker {
  state: TrainingState;
  private previous: Snapshot | null = null;
  private startTime: number | null = null;
  constructor(readonly exercise: ExerciseId, readonly spawn: Vec3, readonly mapId: string) {
    this.state = { exercise, heldSeconds: 0, gate: 0, complete: false, elapsed: 0, airborne: false };
  }
  update(s: Snapshot, fpvEligible = true) {
    if (this.state.complete) return this.state;
    const previous = this.previous; this.previous = s;
    const dt = previous ? Math.max(0, Math.min(0.1, s.time - previous.time)) : 0;
    const height = s.position.z - this.spawn.z, distance = Math.hypot(s.position.x - this.spawn.x, s.position.y - this.spawn.y);
    const speed = Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z);
    this.state.airborne ||= height > 0.7;
    if (this.exercise === "gates" || this.exercise === "fpv") {
      if (!s.armed || (this.exercise === "fpv" && !fpvEligible)) {
        this.state.gate = 0; this.state.elapsed = 0; this.startTime = null;
        return this.state;
      }
      if (this.mapId !== trainingMap || !previous) return this.state;
      const x = [0, 8, 16][this.state.gate];
      if (previous.position.x < x && s.position.x >= x) {
        const t = (x - previous.position.x) / (s.position.x - previous.position.x);
        const y = previous.position.y + t * (s.position.y - previous.position.y), z = previous.position.z + t * (s.position.z - previous.position.z);
        if (Math.abs(y) < 1.6 && z > 0.35 && z < 3.1) {
          this.startTime ??= previous.time + t * dt; this.state.gate++;
          this.state.complete = this.state.gate === 3;
        }
      }
      this.state.elapsed = this.startTime === null ? 0 : s.time - this.startTime;
      return this.state;
    }
    const condition = this.exercise === "takeoff" ? s.armed && height > 1 && height < 2.5
      : this.exercise === "hover" ? s.armed && height > 1 && height < 2.5 && distance < 2 && speed < 0.6
      : this.exercise === "move" ? s.armed && height > 0.8 && height < 3 && distance > 4 && speed < 0.6
      : this.state.airborne && !s.armed && height < 0.25 && height > -0.5 && distance < 1.5 && speed < 0.3;
    this.state.heldSeconds = condition ? this.state.heldSeconds + dt : 0;
    this.state.complete = this.state.heldSeconds >= (this.exercise === "hover" ? 5 : this.exercise === "land" ? 0.5 : 2);
    this.state.elapsed = s.time;
    return this.state;
  }
}
