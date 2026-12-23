import type { PlayableMap } from "@/modules/maps/worlds";
import type { FlightSession } from "@/components/use-flight-session";
export const usePlace = (map: PlayableMap) => ({ locationName: map.name, launch: undefined });
export const useFlightEvents: (session: FlightSession, armed: boolean, exercise: boolean) => void = () => {};
export const CookieLink = () => null;
export const FlightGate: (props: { session: FlightSession }) => null = () => null;
export const TimeLeft: (props: { time: unknown }) => null = () => null;
export const useTimeWarning: (session: FlightSession) => string = () => "";
