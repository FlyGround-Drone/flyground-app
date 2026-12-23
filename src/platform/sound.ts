import type { Snapshot } from "@/modules/sim/contracts";
import type { FlightMap } from "@/modules/maps/load";
export const soundscape: (
  ctx: AudioContext,
  master: GainNode,
  map?: FlightMap,
) => ((snapshot: Snapshot, reception: number) => void) | undefined = () => undefined;
