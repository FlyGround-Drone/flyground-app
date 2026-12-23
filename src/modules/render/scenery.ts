import type { FlightMap } from "@/modules/maps/load";
import type { Settings } from "../input/settings";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";
import type { FlightFrames } from "./scene";
import type { RefObject } from "react";
import type { Group } from "three";

export type SceneryOptions = {
  flightMap: FlightMap;
  settings: Settings;
  level: number;
  frames: RefObject<FlightFrames>;
  drone: Group;
  scanStatus: (status: ScanStatus) => void;
  active?: boolean;
  training?: boolean;
  diagnostics: boolean;
  onSlowRenderer?: () => void;
};
