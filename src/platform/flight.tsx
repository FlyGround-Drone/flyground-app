import dynamic from "next/dynamic";
import { loadBuild } from "@/modules/drones/storage";
import { testFlight } from "@/modules/studio/drafts";
import type { TestFlight } from "@/components/studio/flight";
const FlightDeck = dynamic(() => import("@/components/flight-deck"), { ssr: false });

const launch: TestFlight = async (draft) => {
  const initialBuild = await loadBuild(), flightMap = await testFlight(draft);
  return { view: <FlightDeck {...{ initialBuild, flightMap }} />, dispose: flightMap.dispose };
};
export const startTest: TestFlight | undefined = launch;
