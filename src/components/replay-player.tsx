"use client";
import { track } from "@/platform/events";
import { WorldData } from "@/platform/world-data";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";
import Viewport from "../modules/render/viewport";
import type { FlightFrames } from "../modules/render/scene";
import { defaultSettings } from "../modules/input/settings";
import { seriesEntry } from "../modules/drones/series";
import { prepareChase } from "@/modules/drones/visual";
import { frameAt, type Replay } from "../modules/replays/contracts";
import { Button } from "@flyground/editor/components/ui/button";
const noop = () => {};
export default function ReplayPlayer({ replay }: { replay: Replay }) {
  const tr = useTranslations();
  const { profile, camera } = replay.build;
  const [prepared, setPrepared] = useState<{ profile: typeof profile; unavailable: boolean }>();
  useEffect(() => {
    // Recorded profiles pin the original model even when the listing has changed or disappeared.
    if (!profile.catalog) return;
    const abort = new AbortController();
    const finish = (unavailable: boolean) => {
      if (!abort.signal.aborted) setPrepared({ profile, unavailable });
    };
    void prepareChase(profile, camera.tilt, AbortSignal.any([abort.signal, AbortSignal.timeout(12000)])).then(
      () => finish(false),
      () => finish(true),
    );
    return () => abort.abort();
  }, [profile, camera.tilt]);
  if (profile.catalog && prepared?.profile !== profile) return <p role="status">{tr("loadingReplayView")}</p>;
  return (
    <>
      {prepared?.profile === profile && prepared.unavailable && (
        <p role="status">{tr("appearanceUnavailable")}</p>
      )}
      <WorldData map={replay.map}>
        <Playback key={replay.id} replay={replay} />
      </WorldData>
    </>
  );
}

function Playback({ replay }: { replay: Replay }) {
  const localize = useLabel();
  const tr = useTranslations();
  const [status, setStatus] = useState<ScanStatus>({
    ready: replay.version === 1,
    text: "Preparing scenery…",
  });
  const [software, setSoftware] = useState(false);
  const first = replay.frames[0].snapshot.time,
    duration = replay.frames.at(-1)!.snapshot.time - first;
  const frames = useRef<FlightFrames>({
    previous: replay.frames[0].snapshot,
    current: replay.frames[0].snapshot,
    receivedAt: 0,
    interpolation: 0,
  });
  const cursor = useRef(0),
    [time, setTime] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1),
    [view, setView] = useState<"fpv" | "chase">("chase");
  const at = replay.frames[frameAt(replay.frames, first + time)].snapshot;
  const entry = seriesEntry(replay.build.profile.parts?.model);
  const map = useMemo(() => ({ manifest: replay.map, dispose: noop }), [replay]);
  const settings = useMemo(
    () => ({
      ...defaultSettings(),
      software,
      conditions: replay.conditions ?? defaultSettings().conditions,
      view,
      fov: replay.build.camera.fov,
      tilt: replay.build.camera.tilt,
    }),
    [replay, view, software],
  );
  const seek = useCallback(
    (seconds: number) => {
      cursor.current = seconds;
      const target = first + seconds,
        index = frameAt(replay.frames, target);
      const a = replay.frames[index].snapshot,
        b = replay.frames[Math.min(index + 1, replay.frames.length - 1)].snapshot;
      frames.current = {
        previous: a,
        current: b,
        receivedAt: performance.now(),
        interpolation:
          b.time === a.time ? 0 : Math.max(0, Math.min(1, (target - a.time) / (b.time - a.time))),
      };
    },
    [first, replay],
  );
  useEffect(() => {
    if (!playing) return;
    let raf = 0,
      last = performance.now(),
      report = 0;
    const draw = (now: number) => {
      seek(Math.min(duration, cursor.current + Math.min(0.1, (now - last) / 1000) * speed));
      last = now;
      if (now - report >= 100 || cursor.current >= duration) {
        setTime(cursor.current);
        report = now;
      }
      if (cursor.current >= duration) setPlaying(false);
      else raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const pause = () => setPlaying(false);
    window.addEventListener("blur", pause);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("blur", pause);
    };
  }, [seek, playing, speed, duration]);
  return (
    <section>
      <div className="replay-viewport">
        <Viewport
          active={playing}
          cursor={playing ? undefined : time}
          frames={frames}
          settings={settings}
          flightMap={map}
          profile={replay.build.profile}
          diagnostics={false}
          onScanStatus={setStatus}
          onStats={noop}
          onContextLoss={noop}
        />
      </div>
      {!status.ready && (
        <p role="status">
          {localize(status.error) || localize(status.text)}
          {status.error && <Button onClick={() => setSoftware(true)}>{tr("useSimpleGraphics")}</Button>}
        </p>
      )}
      <div className="replay-controls">
        <Button
          disabled={!status.ready}
          onClick={() => {
            if (!playing) track({ event: "feature_used", feature: "replay_played" });
            if (cursor.current >= duration) cursor.current = 0;
            setPlaying((p) => !p);
          }}
        >
          {playing ? tr("pauseReplay") : tr("playReplay")}
        </Button>
        <label className="field">
          {tr("playbackSpeed")}
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {[0.25, 0.5, 1, 2].map((s) => (
              <option value={s} key={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {tr("replayCamera")}
          <select value={view} onChange={(e) => setView(e.target.value as "fpv" | "chase")}>
            <option value="chase">{tr("external")}</option>
            <option value="fpv">FPV</option>
          </select>
        </label>
        <output>
          {time.toFixed(1)} / {duration.toFixed(1)} s
          {at.speedProfile !== undefined && " · " + entry?.speeds[at.speedProfile]?.name}
          {at.gimbal !== undefined && " · " + Math.round(at.gimbal) + "°"}
        </output>
      </div>
      <label className="field">
        {tr("replayPosition")}
        <input
          type="range"
          min={0}
          max={duration}
          step={0.05}
          value={time}
          onChange={(e) => {
            seek(Number(e.target.value));
            setTime(cursor.current);
          }}
        />
      </label>
      <details className="disclosure">
        <summary>{tr("aboutThisReplay")}</summary>
        <p>
          {replay.version === 2
            ? tr("trafficFollowsTheOriginalFlightClock")
            : tr("thisReplayShowsCollisionSurfacesWithoutScan")}{" "}
          {tr("replaysCapture20PositionsPerSecondSo")}
        </p>
      </details>
    </section>
  );
}
