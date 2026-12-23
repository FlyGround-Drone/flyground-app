import type { Draft, Hangar } from "@/modules/drones/storage";
import { DRONES } from "@/modules/drones/catalog";
export const unavailableAircraft = "This aircraft is not in this browser.";
export const framesForEditor = () =>
  DRONES.filter(
    (d, index) => d.parts && DRONES.findIndex((p) => p.parts?.model === d.parts?.model) === index,
  );
export const draftOwner = (_resume: string, owner: string | null) => owner;
const resumed = (_resume: string | null, _restored: boolean) => {};
export const useWorkshop = (_updates: unknown) => ({
  resumed,
  leaveImmediately: (_link: HTMLAnchorElement | null) => false,
  dialog: null,
  notice: null,
  saved: async (_result: Hangar, _draft: Draft, _build: Draft["build"]) => true,
});
