"use client";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { frameAt, type Replay, type ReplayFrame } from "../modules/replays/contracts";
const metrics = {
  altitude: { label: "Altitude (m, world frame)", read: (f: ReplayFrame) => f.snapshot.position.z },
  speed: { label: "Speed (m/s)", read: (f: ReplayFrame) => Math.hypot(f.snapshot.velocity.x, f.snapshot.velocity.y, f.snapshot.velocity.z) },
  throttle: { label: "Pilot throttle (%)", read: (f: ReplayFrame) => f.commands.throttle * 100 },
  applied: { label: "Applied throttle (%)", read: (f: ReplayFrame) => f.applied.throttle * 100 },
  motor: { label: "Motor 1 response (%)", read: (f: ReplayFrame) => f.snapshot.motors[0] * 100 },
  roll: { label: "Roll (degrees)", read: (f: ReplayFrame) => f.snapshot.attitude[0] },
  rpm: { label: "Motor 1 speed (RPM)", read: (f: ReplayFrame) => f.snapshot.rpm?.[0]??null },
  current: { label: "Battery current (A)", read: (f: ReplayFrame) => f.snapshot.currentA??null },
  voltage: { label: "Battery voltage (V)", read: (f: ReplayFrame) => f.snapshot.voltage },
};
export default function ReplayChart({ primary, comparison }: { primary: Replay; comparison?: Replay }) {
  const localize = useLabel();
  const tr = useTranslations();
  const [metric, setMetric] = useState<keyof typeof metrics>("altitude");
  const data = useMemo(() => {
    const stride = Math.max(1, Math.ceil(primary.frames.length / 1000)), first = primary.frames[0].snapshot.time;
    return primary.frames.filter((_, i) => i % stride === 0).map(frame => {
      const time = frame.snapshot.time - first;
      const otherTime = comparison ? comparison.frames[0].snapshot.time + time : 0;
      const other = comparison && otherTime <= comparison.frames.at(-1)!.snapshot.time ? comparison.frames[frameAt(comparison.frames, otherTime)] : undefined;
      return { time: Number(time.toFixed(2)), primary: metrics[metric].read(frame), comparison: other ? metrics[metric].read(other) : null };
    });
  }, [primary, comparison, metric]);
  return <section className="replay-chart"><h2>{tr("compareWhatHappened")}</h2><label className="field">{tr("graphSignal")}<select value={metric} onChange={e => setMetric(e.target.value as keyof typeof metrics)}>{Object.entries(metrics).map(([id,m]) => <option key={id} value={id}>{localize(m.label)}</option>)}</select></label><p className="field-hint">{tr("alignedByRecordingStartNotByPilot")}</p>
    <div style={{ width: "100%", height: 300 }}><ResponsiveContainer width="100%" height="100%"><LineChart data={data} accessibilityLayer margin={{ top: 15, right: 20, bottom: 20, left: 10 }}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} label={{value:tr("secondsFromRecordingStart"),position:"insideBottom",offset:-10}}/><YAxis width={55}/><Tooltip/><Legend verticalAlign="top"/><Line name={`${primary.name}`} dataKey="primary" stroke="#315d40" dot={false} isAnimationActive={false}/>{comparison && <Line name={`${comparison.name}`} dataKey="comparison" stroke="#bc6438" dot={false} isAnimationActive={false} connectNulls={false}/>}</LineChart></ResponsiveContainer></div>
  </section>;
}
