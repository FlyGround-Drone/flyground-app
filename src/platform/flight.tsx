import dynamic from "next/dynamic";
import { loadBuild } from "@/modules/drones/storage";
import { testFlight } from "@/modules/studio/drafts";
import type { TestFlight } from "@flyground/editor/components/studio/flight";
const FlightDeck = dynamic(() => import("../components/flight-deck"), { ssr: false });

const launch: TestFlight = async (draft, limited) => {
  const initialBuild = await loadBuild(), flightMap = await testFlight(draft);
  return { view: <FlightDeck {...{ initialBuild, flightMap, limited }} />, dispose: flightMap.dispose };
};
export const startTest: TestFlight | undefined = launch;
