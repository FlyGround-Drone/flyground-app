"use client";
import { PageSkeleton } from "./page-skeleton";
import { useLabel } from "../i18n/labels";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { SiteHeader } from "./site-header";
import { Button } from "@flyground/editor/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@flyground/editor/components/ui/dialog";
import { MAX_REPLAY_BYTES, listReplays, saveReplay, removeReplay } from "../modules/replays/storage";
import { readReplay, type Replay } from "../modules/replays/contracts";
import { downloadText } from "@flyground/editor/lib/download";
const formatDate = (value: string,locale:string) => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat(locale, {dateStyle:"medium",timeStyle:"short"}).format(new Date(value)) : "Unknown date";
const ReplayPlayer = dynamic(()=>import("./replay-player"),{ssr:false,loading: function Loading(){const tr = useTranslations();return <p role="status">{tr("loadingReplayView")}</p>;}});
const ReplayChart = dynamic(()=>import("./replay-chart"),{ssr:false,loading: function Loading(){const tr = useTranslations();return <p role="status">{tr("loadingComparisonChart")}</p>;}});
export default function ReplayLibrary() {
  const localize = useLabel();
  const locale=useLocale();
  const tr = useTranslations();
  const [loaded,setLoaded]=useState(false);
  const [rows,setRows]=useState<Replay[]>([]),[selected,setSelected]=useState(""),[compare,setCompare]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[remove,setRemove]=useState<string|null>(null);
  const refresh=useCallback(async()=>{const rows=await listReplays();setRows(rows);return rows;},[]);
  useEffect(()=>{let active=true;void listReplays().then(rows=>{if(active){setRows(rows);setSelected(rows.at(-1)?.id??"");}}).catch(e=>{if(active)setMessage(String(e));}).finally(()=>{if(active)setLoaded(true);});return()=>{active=false;};},[]);
  const replay=rows.find(r=>r.id===selected),other=rows.find(r=>r.id===compare&&r.id!==selected);
  return <div className="home-shell"><SiteHeader /><main id="main" className="library-main">
    <div className="library-heading"><div><h1>{tr("yourReplays")}</h1><p>{tr("reviewYourFlightsAndCompareAircraftSetups")}</p></div></div>
    <details className="disclosure library-import"><summary>{tr("importAReplay")}</summary><label className="field import-inline">{tr("replayFileJson")}<input type="file" accept=".json" disabled={busy} onChange={async e=>{
      const element=e.currentTarget,file=element.files?.[0];if(!file)return;setBusy(true);
      try{if(file.size>MAX_REPLAY_BYTES)throw new Error("Replay files are limited to 12 MB.");const r=readReplay(JSON.parse(await file.text()));r.id=`replay-${crypto.randomUUID()}`;await saveReplay(r);await refresh();setSelected(r.id);setMessage("Replay imported locally.");}catch(error){setMessage(error instanceof Error?error.message:String(error));}finally{setBusy(false);element.value="";}
    }}/></label></details>{message&&<p role="status" className="form-message">{localize(message)}</p>}
    {!loaded?<PageSkeleton/>:!rows.length?<div className="info-box replay-empty"><h2>{tr("noFlightsRecordedYet")}</h2><p>{tr("chooseRecordFlightWhileFlyingThenStop")}</p><Button asChild><Link href="/fly">{tr("recordAFirstFlight")}</Link></Button></div>:<>
      <div className="two-fields"><label className="field">{tr("primaryRecording")}<select value={selected} onChange={e=>setSelected(e.target.value)}>{rows.map(r=><option value={r.id} key={r.id}>{r.name} · {localize(formatDate(r.createdAt,locale))}</option>)}</select></label><label className="field">{tr("compareWith")}<select value={compare} onChange={e=>setCompare(e.target.value)}><option value="">{tr("noComparison")}</option>{rows.filter(r=>r.id!==selected).map(r=><option value={r.id} key={r.id}>{r.name} · {localize(formatDate(r.createdAt,locale))}</option>)}</select></label></div>
      {replay&&<><div className="replay-summary"><p><b>{replay.build.profile.name}</b> · {localize(replay.build.profile.confidence)} · {(replay.build.profile.massKg*1000).toFixed(0)} {tr("g")} {localize(replay.build.mode)} · {localize(replay.build.assistance)} {tr("assistance")} {replay.map.name}</p>{replay.conditions && <p>{tr("wind")} {replay.conditions.windMs} {tr("mSToward")} {replay.conditions.bearing}° {replay.conditions.gusts?tr("withGusts"):""} {tr("groundEffect")} {replay.conditions.groundEffect?tr("on"):tr("off")}</p>}<div className="card-actions"><Button variant="outline" onClick={()=>downloadText(`${replay.id}.json`,JSON.stringify(replay))}>{tr("exportReplay")}</Button><Button variant="outline" onClick={()=>downloadText(`${replay.id}.csv`,["time_s,altitude_m,speed_m_s,pilot_throttle,applied_throttle,motor1,roll_deg,voltage_v,rpm1,rpm2,rpm3,rpm4,current_a,speed_profile_index,gimbal_deg",...replay.frames.map(f=>[f.snapshot.time,f.snapshot.position.z,Math.hypot(f.snapshot.velocity.x,f.snapshot.velocity.y,f.snapshot.velocity.z),f.commands.throttle,f.applied.throttle,f.snapshot.motors[0],f.snapshot.attitude[0],f.snapshot.voltage,...(f.snapshot.rpm??["","","",""]),f.snapshot.currentA,f.snapshot.speedProfile,f.snapshot.gimbal].join(","))].join("\n"),"text/csv")}>{tr("exportFlightDataCsv")}</Button><Button variant="outline" onClick={()=>setRemove(replay.id)}>{tr("removeRecording")}</Button></div></div>
      <ReplayPlayer key={replay.id} replay={replay}/><details className="disclosure"><summary>{tr("analyzeFlightData")}</summary><ReplayChart primary={replay} comparison={other}/></details><details className="expert-settings"><summary>{tr("recordedFlightSettings")}</summary><pre className="config-json">{JSON.stringify(replay.build.tuning,null,2)}</pre></details></>}
    </>}
    <details className="disclosure"><summary>{tr("recordingLimitsBackups")}</summary><p>{tr("recordUpToFiveMinutesPerFlight")}</p></details>
    <Dialog open={remove!==null} onOpenChange={value=>{if(!value)setRemove(null);}}><DialogContent><DialogHeader><DialogTitle>{tr("removeThisRecording")}</DialogTitle><DialogDescription>{tr("exportTheRecordingFirstToKeepA")}</DialogDescription></DialogHeader><Button variant="destructive" disabled={busy} onClick={async()=>{if(!remove)return;setBusy(true);try{await removeReplay(remove);const next=await refresh();setSelected(next.at(-1)?.id??"");setCompare("");setRemove(null);}catch(e){setMessage(String(e));}finally{setBusy(false);}}}>{tr("removeFromThisBrowser")}</Button></DialogContent></Dialog>
  </main></div>;
}
