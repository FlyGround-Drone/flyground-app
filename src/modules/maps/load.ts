import { ARENA } from "../sim/reference";
import { getProject, testFlight } from "../studio/drafts";
export * from "./flight-map";
import { localFlightMap, type FlightMap } from "./flight-map";
export async function loadFlightMap(
  id: string | null,
  signal: AbortSignal,
  _start?: string | null,
): Promise<FlightMap> {
  if (!id || id === ARENA.id) return { manifest: ARENA, dispose() {} };
  const saved = await getProject(id);
  signal.throwIfAborted();
  if (saved) return testFlight(saved);
  return localFlightMap(id, signal);
}
