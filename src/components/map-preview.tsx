"use client";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import {useRef,useState} from "react";
import Viewport from "../modules/render/viewport";
import type { FlightFrames } from "../modules/render/scene";
import type { FlightMap } from "@/modules/maps/load";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";
import { defaultSettings } from "../modules/input/settings";
import { REFERENCE_DRONE } from "../modules/sim/reference";
const noop=()=>{};
export default function MapPreview({flightMap,diagnostics}:{flightMap:FlightMap;diagnostics:boolean}){
  const localize = useLabel();
  const tr = useTranslations();
  const frames=useRef<FlightFrames>({previous:null,current:null,receivedAt:0}),[settings]=useState(defaultSettings),[status,setStatus]=useState<ScanStatus>({ready:false,text:"Preparing preview…"});
  return <><div className="map-preview"><Viewport frames={frames} settings={settings} onStats={noop} onContextLoss={noop} flightMap={flightMap} profile={REFERENCE_DRONE} diagnostics={diagnostics} onScanStatus={setStatus} preview/></div><p className="field-hint" role="status">{localize(status.error)||localize(status.text)} {tr("dragToOrbitInTheDetailedView")}</p></>;
}
