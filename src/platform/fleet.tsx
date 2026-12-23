import { useState, useCallback } from "react";
import { getHangar, draftFor, type Hangar } from "@/modules/drones/storage";
import type { DroneBuild } from "@/modules/drones/schema";
export function useFleet() {
  const [fleet, setFleet] = useState<Hangar>();
  const [resume, setResume] = useState("");
  const refresh = useCallback(async () => {
    const result = await getHangar();
    setFleet(result);
    setResume((await draftFor(result.owner)) ? "mine" : "");
  }, []);
  return {
    fleet,
    resume,
    refresh,
    setFleet,
    accept(next: Hangar) {
      setFleet(next);
      return true;
    },
    dialog: null,
    notices: (_busy: boolean, _act: (task: () => Promise<void>) => Promise<void>) => null,
    actions: (_active: DroneBuild) => null,
  };
}
