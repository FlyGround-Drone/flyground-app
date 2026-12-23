import { loadBuild } from "@/modules/drones/storage";
export const flightStart: (params: URLSearchParams) => undefined = () => undefined;
export const flightAircraft: (
  params: URLSearchParams,
  signal: AbortSignal,
) => ReturnType<typeof loadBuild> = (params) => loadBuild(params.get("drone") ?? undefined);
