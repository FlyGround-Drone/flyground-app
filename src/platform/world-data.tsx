import type { ReactNode } from "react";
import type { PlayableMap } from "@/modules/maps/worlds";

// Local projects carry all their geometry. Hosts can prepare immutable world
// inputs before mounting the editor, flight worker or replay viewport.
export function WorldData({ children }: { map: PlayableMap; children: ReactNode }) {
  return children;
}

export const worldBytes: (map: PlayableMap) => Uint8Array | undefined = () => undefined;
