import { frames } from "@/modules/drones/parts";
import type { Aircraft } from "@/modules/drones/discovery";
export const aircraftCover = (item: Aircraft) => (item.model ? "/practice.svg" : undefined);
export const hasDetails = (model: string) => !!frames[model].url;
export const PackHint = (_props: { model: string }) => null;
