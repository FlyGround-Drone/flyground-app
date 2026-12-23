"use client";
import { Board } from "@/platform/leaderboard";
import { unrotate } from "@flyground/editor/modules/sim/math";
import { useEffect, useState, useRef } from "react";
import { ArrowUp, Flag, RotateCcw, Undo2 } from "lucide-react";
import {
  formatTime,
  nextGate,
  raceDefinition,
  type Progress,
} from "@flyground/editor/modules/studio/race";
import type { FlightMap } from "@/modules/maps/load";
import type { Course, MapProjectV3 } from "@flyground/editor/modules/studio/project";
import type { useFlightSession } from "../use-flight-session";
import { useWords } from "@flyground/editor/components/studio/words";
import "./race.css";

function Best({ map, progress }: { map: FlightMap; progress: Progress }) {
  const w = useWords(),
    [best, set] = useState<number>();
  useEffect(() => {
    if (map.manifest.version !== 1) return;
    const hash = raceDefinition(map.manifest);
    if (!hash) return;
    const key =
      "fg-best-" +
      (map.hosted?.id ?? map.manifest.id) +
      "-" +
      Array.from(hash).reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261);
    try {
      const previous = Number(localStorage.getItem(key)),
        value = previous ? Math.min(previous, progress.elapsed) : progress.elapsed;
      localStorage.setItem(key, String(value));
      queueMicrotask(() => set(value));
    } catch {}
  }, [map, progress]);
  return best ? (
    <span>
      {w("best")} {formatTime(best)} (+{formatTime(progress.elapsed - best)})
    </span>
  ) : null;
}
function Bearing({
  frames,
  target,
}: {
  frames: ReturnType<typeof useFlightSession>["frames"];
  target: Course["finish"];
}) {
  const label = useRef<HTMLSpanElement>(null),
    arrow = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    function update() {
      const snap = frames.current.current;
      if (!snap || !label.current || !arrow.current) return;
      const { x, y, z } = target.position,
        p = snap.position;
      const local = unrotate({ x: x - p.x, y: y - p.y, z: z - p.z }, snap.rotation);
      arrow.current.style.transform = "rotate(" + Math.atan2(local.y, local.x) + "rad)";
      label.current.textContent =
        Math.hypot(x - p.x, y - p.y, z - p.z).toFixed(1) +
        " m · " +
        (z >= p.z ? "↑ " : "↓ ") +
        Math.abs(z - p.z).toFixed(1) +
        " m";
    }
    update();
    const timer = setInterval(update, 100);
    return () => clearInterval(timer);
  }, [frames, target]);
  return (
    <div className="st-bearing">
      <span ref={arrow}>
        <ArrowUp />
      </span>
      <span ref={label} />
    </div>
  );
}
export function RacePanel({
  session: s,
  map,
  project: p,
}: {
  session: ReturnType<typeof useFlightSession>;
  map: FlightMap;
  project: MapProjectV3;
}) {
  const w = useWords(),
    r = s.race,
    c = p.course,
    finished = r?.phase === "finished",
    n = r?.splits.length ?? 0;
  if (!c && p.starts.length < 2) return null;
  return (
    <div className={"studio-race" + (finished ? " finish" : "")}>
      {c && r && (
        <>
          {r.phase === "ready" && <span>{w("ready")}</span>}
          {r.phase === "running" && <Bearing frames={s.frames} target={nextGate(c, n)} />}
          {r.phase === "countdown" && <strong>{Math.ceil(r.remaining / 1000)}</strong>}
          <b>
            {formatTime(r.elapsed)} ·{" "}
            {finished
              ? w("finish")
              : w("laps") +
                " " +
                (1 + Math.floor(n / (c.gates.length + 1))) +
                "/" +
                c.laps +
                " · " +
                (n % (c.gates.length + 1) === c.gates.length
                  ? w("finish")
                  : w("gate") + " " + (1 + (n % (c.gates.length + 1))))}
          </b>
          {!r.eligible ? <span>{w("unranked")}</span> : finished && <Best map={map} progress={r} />}
        </>
      )}
      <div>
        {c && (
          <button disabled={!s.ready || s.recording} onClick={() => s.launch("start")}>
            {r ? <RotateCcw /> : <Flag />}
            {w(r ? "retry" : "race")}
          </button>
        )}
        {r && !finished && (
          <button disabled={s.recording || !s.ready} onClick={() => s.launch("practice")}>
            <Undo2 />
            {w("practice")}
          </button>
        )}
        {r && (
          <button disabled={s.recording || !s.ready} onClick={() => s.reset()}>
            {w("free")}
          </button>
        )}
        {!r && p.starts.length > 1 && (
          <select
            disabled={!s.ready || s.recording}
            value=""
            aria-label={w("spawn")}
            onChange={(e) => s.launch(p.starts[+e.target.value].position)}
          >
            <option value="" disabled>
              {w("spawn")}
            </option>
            {p.starts.map((v, i) => (
              <option key={v.id} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        )}
      </div>
      {finished && (
        <details>
          <summary>{w("splits")}</summary>
          {r.splits.map((v, i) => (
            <div key={i}>
              {i + 1} · {formatTime(v)} (+{formatTime(v - (r.splits[i - 1] ?? 0))})
            </div>
          ))}
        </details>
      )}
      {c && finished && r.eligible && map.hosted && !s.running && (
        <Board
          id={map.hosted.id}
          result={{
            progress: r,
            course: c,
            revision: map.hosted.revision,
            drone: s.selectedDrone.name,
            assistance: s.selectedBuild.assistance,
          }}
        />
      )}
    </div>
  );
}
