import type { SceneryOptions } from "@/modules/render/scenery";
import type { Object3D } from "three";
import type { Vec3 } from "@/modules/sim/contracts";

type Queue = {
  stalled: boolean;
  begin(context: WebGL2RenderingContext, deltaMs: number): number;
  submitted(context: WebGL2RenderingContext): void;
};
export const adaptiveWorld: (id: string) => boolean = () => false;
export const softwareWorld: (
  id: string,
  terrain: Object3D,
) => ((position: Vec3, time: number) => void) | null = () => null;
export const useScenery: (props: SceneryOptions) => {
  queue: Queue | null;
  autoCeiling: number;
  update(): void;
} = () => ({ autoCeiling: 2, queue: null, update() {} });
