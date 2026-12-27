"use client";
import { useMeter } from "@/platform/meter";
import { useOsd } from "./use-osd";
import { selected } from "../modules/osd/profiles";
import { motion, type Goggles } from "../modules/osd/video";
import type { LiveAction } from "../modules/sim/flight-options";
import { CONTROLLER_ABI } from "../modules/sim/tuning";
import { replaySchema } from "../modules/replays/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FlightFrames } from "../modules/render/scene";
import { FlightInput, matchReceiver } from "../modules/input/flight-input";
import { FlightAudio } from "../modules/sim/audio";
import { STILL_AIR } from "../modules/sim/conditions";
import {
  defaultSettings,
  loadSettings,
  saveSettings,
  remember,
  flightSettingsSchema,
  type Settings,
} from "../modules/input/settings";
import {
  idleControls,
  type Controls,
  type Snapshot,
  type Suspension,
  type WorkerRequest,
  type WorkerResponse,
} from "../modules/sim/contracts";
import type { FlightMap } from "@/modules/maps/load";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";
import { engineBytes } from "@/modules/catalog/engine";
import { worldBytes } from "@/platform/world-data";
import { defaultDrone } from "@/modules/catalog/state";
import { DRONES } from "../modules/drones/catalog";
import { builtinBuild } from "@/modules/drones/storage";
import { nextGate } from "@flyground/editor/modules/studio/race";
import { type DroneBuild } from "../modules/drones/schema";
import { type ExerciseId, type TrainingState } from "../modules/training/exercises";
import { saveCompletion } from "../modules/training/storage";
import { saveReplay } from "../modules/replays/storage";
import type { Replay } from "../modules/replays/contracts";
import type { Vec3 } from "../modules/sim/contracts";

export interface SessionOptions {
  limited?: boolean;
  flightMap: FlightMap;
  initialBuild: DroneBuild;
  exercise?: ExerciseId;
}
const suspensionNotices = {
  manual: "Flight paused. Lower throttle before resuming.",
  context: "Detailed graphics stopped working. Simple graphics is active; resume when ready.",
  graphics: "Graphics could not keep up. Switched to simple graphics with the same flight physics. Resume when ready.",
  input: "Input interrupted. Check your controls before resuming.",
  backlog: "Flight paused after a slowdown. Resume when ready.",
};
type Recovery = { hold: Suspension; phase: "click" | "paint" | "sample" | "sent" };
export function useFlightSession({ limited = false, flightMap, initialBuild, exercise }: SessionOptions) {
  const [selectedBuild, setSelectedBuild] = useState(initialBuild),
    [aircraft] = useState(() => DRONES.map((d) => builtinBuild(d.id)));
  const selectedDrone = selectedBuild.profile;
  const preferredCamera = useRef(initialBuild.camera);
  const useAircraftCamera = selectedBuild.id !== defaultDrone()?.id || !!exercise;
  const [training, setTraining] = useState<TrainingState>(),
    completed = useRef(false);
  const [recording, setRecording] = useState(false),
    recordContext = useRef<DroneBuild | null>(null),
    [unsavedReplay, setUnsavedReplay] = useState<Replay | null>(null);
  const captureActive = useRef(false),
    [activeSpawn, setActiveSpawn] = useState(flightMap.manifest.spawn),
    pendingSpawn = useRef<Vec3 | null>(null),
    recordedSpawn = useRef(flightMap.manifest.spawn);
  const [race, setRace] = useState<import("@flyground/editor/modules/studio/race").Progress>();
  const [checkpoint, setCheckpoint] = useState<Vec3 | null>(null);
  useEffect(() => {
    if (!recording && !unsavedReplay) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [recording, unsavedReplay]);
  const [scanStatus, setScanStatus] = useState<ScanStatus>({
    ready:
      !flightMap.scan && !flightMap.model && flightMap.manifest.version === 1 && !flightMap.manifest.studio,
    text: "Preparing scene…",
  });
  const [displayReady, setDisplayReady] = useState(false);
  const [settings, setSettings] = useState(() => ({
      ...defaultSettings(),
      software: new URLSearchParams(location.search).get("renderer") === "software",
    })),
    [draft, setDraft] = useState(defaultSettings);
  const settingsRef = useRef(settings),
    worker = useRef<Worker | null>(null),
    frames = useRef<FlightFrames>({ previous: null, current: null, receivedAt: 0 });
  const [audio] = useState(() => new FlightAudio(flightMap.audio, flightMap));
  const [input] = useState(() => new FlightInput()),
    runningRef = useRef(false),
    frozen = useRef<string | null>(null),
    recovery = useRef<Recovery | null>(null),
    pendingThaw = useRef<string | null>(null),
    pendingResume = useRef<{ neutral: Controls; waitForPaint: boolean } | null>(null),
    dialogRef = useRef(false);
  const [held, setHeld] = useState<Suspension>();
  const frameReady = useRef(true);
  const onFrame = useCallback((drawn: boolean) => {
    // Animation callbacks may still fire while the GPU queue is blocked.
    frameReady.current = drawn;
    if (drawn && recovery.current?.phase === "paint") recovery.current.phase = "sample";
  }, []);
  const [matchThrottle, setMatchThrottle] = useState(false);
  const clearRecovery = useCallback(() => {
    recovery.current = null;
    setHeld(undefined);
    setMatchThrottle(false);
  }, []);
  const [engineVersion, setEngineVersion] = useState(0),
    failedWorker = useRef(false);
  const [ended, setEnded] = useState<"signal" | "water" | "connection">();
  const [running, setActive] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const osd = useOsd(running);
  const [goggles, setGoggles] = useState<Goggles | null>(null);
  const setRunning = useCallback((active: boolean) => {
    if (!active) setGoggles(null);
    setActive(active);
  }, []);
  function toggleGoggles() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = performance.now();
    setGoggles(previous => {
      const next = motion(previous?.motion.to ? 0 : 1, now, reduced, previous?.motion);
      if (!next.duration && !next.to) return null;
      return { profile: selected(osd.settings), reduced, motion: next };
    });
  }
  useEffect(() => {
    if (!goggles?.motion.duration) return;
    const { at, duration, to } = goggles.motion;
    const timeout = setTimeout(() => {
      setGoggles(previous => {
        if (previous !== goggles) return previous;
        return to ? { ...goggles, motion: { ...goggles.motion, duration: 0 } } : null;
      });
    }, Math.max(0, at + duration - performance.now()));
    return () => clearTimeout(timeout);
  }, [goggles]);
  const [notice, setNotice] = useState("Preparing your aircraft…"),
    [storageNotice, setStorageNotice] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [sticks, setSticks] = useState(idleControls),
    [connected, setConnected] = useState(false);
  const send = useCallback((message: WorkerRequest) => worker.current?.postMessage(message), []);
  const fpv = !!goggles || settings.view === "fpv";
  useEffect(() => { send({ type: "view", fpv }); }, [send, fpv]);
  const adjust = useCallback((action: LiveAction) => send({ type: "adjust", action }), [send]);
  const pauseEngine = useCallback(
    (reason = "Flight paused. Lower throttle before resuming.") => {
      runningRef.current = false;
      clearRecovery();
      const hold = frozen.current ?? pendingThaw.current ?? undefined;
      frozen.current = pendingThaw.current = null;
      pendingResume.current = null;
      setRunning(false);
      input.clear();
      setSticks({ ...input.controls });
      audio.silence();
      send({ type: "pause", hold });
      setNotice(reason);
    },
    [audio, input, send, setRunning, clearRecovery],
  );
  const { meter, time, block, setBlock, countdown, setCountdown } = useMeter(limited, runningRef);
  const pause = useCallback((reason?: string) => {
    meter?.stop();
    pauseEngine(reason);
  }, [meter, pauseEngine]);
  const suspend = useCallback((reason: "manual" | "graphics" | "context" = "manual") => {
    if (meter?.blocked || frozen.current) return;
    if (runningRef.current && !pendingResume.current && !pendingThaw.current) send({ type: "suspend", reason });
    else if (!recovery.current) pause(suspensionNotices[reason]);
    else if (reason !== "manual") setNotice(suspensionNotices[reason]);
  }, [meter, pause, send]);
  useEffect(() => {
    if (!meter) return;
    const dispose = meter.mount((reason, seconds) => {
      setCountdown(seconds);
      setBlock(reason);
      if (reason === "offline") {
        if (runningRef.current) {
          clearRecovery();
          frozen.current = crypto.randomUUID();
          runningRef.current = false;
          pendingResume.current = null;
          setRunning(false);
          input.freeze();
          audio.silence();
          send({ type: "freeze", hold: frozen.current });
        }
      } else if (reason) {
        if (reason === "expired") setEnded("connection");
        pauseEngine("Flight paused. Check your flight time before resuming.");
        if (captureActive.current) send({ type: "record", enabled: false });
      } else if (frozen.current) {
        const current = settingsRef.current;
        if (!input.canContinue(current) || dialogRef.current) {
          pause();
          return;
        }
        pendingThaw.current = frozen.current;
        frozen.current = null;
        runningRef.current = true;
        setRunning(true);
        if (!current.muted) audio.play(current.volume);
      }
    });
    return dispose;
  }, [meter, pause, pauseEngine, send, input, audio, setRunning, setBlock, setCountdown, clearRecovery]);
  const reset = useCallback(() => {
    if (meter?.blocked === "offline") return;
    if (captureActive.current) {
      setStorageNotice("Stop & save the recording before resetting the aircraft.");
      return;
    }
    pendingSpawn.current = flightMap.manifest.spawn;
    pause();
    setReady(false);
    setError("");
    setNotice("Returning to the launch pad…");
    if (failedWorker.current) {
      failedWorker.current = false;
      setEngineVersion((version) => version + 1);
    } else send({ type: "reset", spawn: flightMap.manifest.spawn });
  }, [pause, send, flightMap, meter]);
  const arm = useCallback(() => {
    if (!runningRef.current || meter?.blocked) return;
    if (recovery.current) {
      if (input.controls.arm) pause();
      return;
    }
    const commit = () => {
      if (!runningRef.current || dialogRef.current) return false;
      if (!input.controls.arm && !input.canArm()) {
        setNotice("Center sticks and lower throttle to arm.");
        return false;
      }
      input.toggleArm();
      send({ type: "controls", controls: input.controls });
      return true;
    };
    if (input.controls.arm) {
      if (commit()) meter?.cancelArm();
    } else if (meter) meter.arm(commit);
    else commit();
  }, [input, send, meter, pause]);
  useEffect(() => {
    let disposed = false;
    input.setMode(selectedBuild.mode, selectedBuild.speedProfile !== undefined);
    completed.current = false;
    const engine = new Worker("/simulation-worker.mjs", { type: "module", name: "flyground-simulation" });
    worker.current = engine;
    engine.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (disposed) return;
      if (data.type === "race") setRace(data.state);
      else if (data.type === "snapshot" || data.type === "ready") {
        const before = frames.current.current;
        if (data.type === "snapshot" && runningRef.current) {
          if (!settingsRef.current.muted)
            audio.update(
              data.snapshot,
              exercise ? STILL_AIR : settingsRef.current.conditions,
              selectedBuild.profile.parts?.blades,
            );
          if (data.snapshot.armingFlags && input.controls.arm) {
            meter?.stop();
            input.rejectArm();
            send({ type: "controls", controls: input.controls });
            setNotice("Arming refused. Center sticks and lower throttle to try again.");
          } else if (data.snapshot.armed !== before?.armed) {
            if (data.snapshot.armed) meter?.armed();
            else meter?.stop();
            setNotice(data.snapshot.armed ? "" : "Disarmed. Lower throttle to arm again.");
          }
        }
        if (data.snapshot.armed !== before?.armed || !runningRef.current) setSnapshot(data.snapshot);
        frames.current = {
          previous: data.type === "ready" ? data.snapshot : frames.current.current,
          current: data.snapshot,
          receivedAt: performance.now(),
        };
        if (data.type === "ready") {
          setActiveSpawn(pendingSpawn.current ?? flightMap.manifest.spawn);
          pendingSpawn.current = null;
          setEnded(undefined);
          completed.current = false;
          setSnapshot(data.snapshot);
          setReady(true);
          setNotice("");
        }
      } else if (data.type === "suspended") {
        if (!runningRef.current || meter?.blocked || frozen.current) return;
        if (input.controls.arm !== data.snapshot.armed) {
          pause();
          return;
        }
        meter?.stop(data.at);
        audio.silence();
        frames.current = { previous: data.snapshot, current: data.snapshot, receivedAt: performance.now() };
        setSnapshot(data.snapshot);
        if (!data.automatic && !data.snapshot.armed) {
          pauseEngine(suspensionNotices[data.reason]);
          return;
        }
        recovery.current = { hold: data, phase: data.automatic ? "paint" : "click" };
        if (!data.automatic) {
          runningRef.current = false;
          setRunning(false);
          input.freeze(data.throttle);
          setSticks({ ...input.controls });
          setHeld(data);
          setNotice(data.reason === "manual" ? "" : suspensionNotices[data.reason]);
        }
      } else if (data.type === "continued") {
        if (recovery.current?.hold.id !== data.id || meter?.blocked) return;
        clearRecovery();
        runningRef.current = true;
        setRunning(true);
        setSticks({ ...input.controls });
        setNotice("");
        if (!settingsRef.current.muted) audio.play(settingsRef.current.volume);
        if (data.armed) meter?.armed();
      } else if (data.type === "checkpointBlocked") {
        pendingSpawn.current = null;
        setCheckpoint(null);
        setReady(true);
        setNotice("That practice point is obstructed. Choose a clear space or return to launch.");
      } else if (data.type === "paused") {
        clearRecovery();
        frozen.current = pendingThaw.current = null;
        meter?.stop();
        pendingResume.current = null;
        if (data.ended) {
          setEnded(data.ended);
          setSnapshot(frames.current.current);
        }
        if (runningRef.current) setNotice(data.reason);
        runningRef.current = false;
        setRunning(false);
        input.clear();
        setSticks({ ...input.controls });
        audio.silence();
      } else if (data.type === "training") {
        setTraining(data.state);
        if (data.state.complete && !completed.current) {
          completed.current = true;
          void saveCompletion(data.state.exercise, data.state.elapsed, selectedBuild.assistance).catch(() =>
            setStorageNotice("Exercise completed, but local progress could not be saved."),
          );
        }
      } else if (data.type === "recorded") {
        captureActive.current = false;
        setRecording(false);
        if (data.frames.length < 2 || !recordContext.current) {
          setStorageNotice("Record at least two samples before saving a replay.");
          return;
        }
        const result = replaySchema.safeParse({
          version: flightMap.manifest.version,
          id: `replay-${crypto.randomUUID()}`,
          name: `${recordContext.current.profile.name} flight`,
          createdAt: new Date().toISOString(),
          firmware: "1.17.0",
          abi: CONTROLLER_ABI,
          sampleHz: 20,
          build: recordContext.current,
          conditions: exercise ? STILL_AIR : settingsRef.current.conditions,
          map: { ...flightMap.manifest, spawn: recordedSpawn.current },
          frames: data.frames,
        });
        recordContext.current = null;
        if (!result.success) {
          setStorageNotice(
            "The recording exceeded the supported flight or map limits. Start a new recording within the course.",
          );
          return;
        }
        const replay = result.data;
        setUnsavedReplay(replay);
        void saveReplay(replay)
          .then(() => {
            setUnsavedReplay(null);
            setStorageNotice(
              data.atLimit
                ? "Five-minute recording limit reached. Replay saved locally."
                : "Replay saved locally. Open Replays to review it.",
            );
          })
          .catch((error) => {
            setStorageNotice(
              `Replay could not be saved: ${error instanceof Error ? error.message : String(error)}. Download it before leaving.`,
            );
          });
      } else if (data.type === "error") {
        clearRecovery();
        frozen.current = pendingThaw.current = null;
        meter?.stop();
        runningRef.current = false;
        setRunning(false);
        input.clear();
        audio.silence();
        setReady(false);
        setError("Your flight could not start. Retry, or choose another aircraft.");
      }
    };
    engine.onerror = () => {
      clearRecovery();
      frozen.current = pendingThaw.current = null;
      meter?.stop();
      if (captureActive.current)
        setStorageNotice(
          "The engine stopped unexpectedly. Its unfinished recording could not be recovered; earlier saved replays remain available.",
        );
      captureActive.current = false;
      recordContext.current = null;
      setRecording(false);
      input.clear();
      audio.silence();
      failedWorker.current = true;
      setError("Your flight stopped unexpectedly. Check your connection and try again.");
      setReady(false);
      runningRef.current = false;
      setRunning(false);
    };
    loadSettings()
      .then((value) => {
        if (disposed) return;
        if (new URLSearchParams(location.search).get("renderer") === "software") value.software = true;
        const quality = new URLSearchParams(location.search).get("quality");
        if (quality === "auto" || quality === "low" || quality === "medium" || quality === "high")
          value.quality = quality;
        preferredCamera.current = { tilt: value.tilt, fov: value.fov };
        if (useAircraftCamera) {
          value.fov = selectedBuild.camera.fov;
          value.tilt = selectedBuild.camera.tilt;
        }
        if (value.source === "gamepad") value = matchReceiver(value);
        settingsRef.current = value;
        setSettings(value);
        send({ type: "view", fpv: value.view === "fpv" });
      })
      .catch((error) => {
        if (!disposed) setStorageNotice(String(error));
      })
      .finally(() => {
        if (!disposed) setDisplayReady(true);
        if (!disposed)
          engine.postMessage({
            type: "init",
            engine: engineBytes,
            worldData: worldBytes(flightMap.manifest),
            conditions: exercise ? STILL_AIR : settingsRef.current.conditions,
            map: flightMap.manifest,
            profile: selectedDrone,
            tuning: selectedBuild.tuning,
            assistance: selectedBuild.assistance,
            options: {
              speedProfile: selectedBuild.speedProfile,
              region: selectedBuild.region,
              tilt: selectedBuild.camera.tilt,
            },
            exercise,
          });
      });
    const stop = input.listen({
      settings: () => settingsRef.current,
      active: () => runningRef.current && !meter?.blocked,
      frozen: () => !!frozen.current || !!recovery.current,
      blocked: () => dialogRef.current || !!meter?.blocked,
      cancelArm: () => meter?.cancelArm(),
      arm,
      pause: (reason) => reason ? pause(reason) : suspend(),
      reset,
      adjust,
      recover: () => {
        const pending = recovery.current;
        if (pending?.phase !== "sample" || meter?.blocked || dialogRef.current || !frameReady.current) return;
        const { id, automatic, throttle } = pending.hold;
        const controls = input.continuation(settingsRef.current, throttle);
        if (controls === "lost") {
          pause("Input interrupted. Check your controls before resuming.");
          return;
        }
        if (typeof controls === "string") {
          if (!automatic) {
            pending.phase = "click";
            setMatchThrottle(controls === "throttle");
            setNotice(controls === "release" ? "Release arm and pause before starting." : "");
          }
          return;
        }
        const commit = () => {
          pending.phase = "sent";
          send({ type: "continue", id, automatic, controls });
          return true;
        };
        if (meter && controls.arm) meter.arm(commit);
        else commit();
      },
      deliver: (controls) => {
        if (pendingThaw.current) {
          send({ type: "thaw", hold: pendingThaw.current, controls });
          pendingThaw.current = null;
          return;
        }
        // A pending GPU fence is not a new view for the pilot. Leave the
        // worker input watchdog active until another frame is submitted.
        if (!frameReady.current) return;
        const resume = pendingResume.current;
        if (resume) {
          // Input runs before paint. Let the flight UI draw once, then start
          // the worker clock with fresh input after any slow first paint.
          if (resume.waitForPaint) {
            resume.waitForPaint = false;
            return;
          }
          send({ type: "resume", controls: resume.neutral });
          pendingResume.current = null;
        }
        send({ type: "controls", controls });
      },
      report: (valid) => {
        if (runningRef.current) {
          setSnapshot(frames.current.current);
          setSticks({ ...input.controls });
        }
        setConnected(valid);
      },
    });
    return () => {
      disposed = true;
      recovery.current = null;
      meter?.stop();
      pendingResume.current = null;
      stop();
      audio.dispose();
      engine.terminate();
      worker.current = null;
    };
  }, [
    arm,
    meter,
    adjust,
    audio,
    input,
    pause,
    pauseEngine,
    suspend,
    clearRecovery,
    reset,
    send,
    engineVersion,
    setRunning,
    flightMap,
    selectedDrone,
    selectedBuild,
    exercise,
    useAircraftCamera,
  ]);
  const start = () => {
    if (meter?.blocked) {
      setBlock(meter.blocked);
      meter.refresh();
      return;
    }
    if (!ready || !scanStatus.ready || ended || !osd.loaded || osd.saving) return;
    if (recovery.current) {
      if (recovery.current.phase === "click") recovery.current.phase = "sample";
      return;
    }
    const current = settings.source === "gamepad" ? matchReceiver(settings) : settings;
    const warning = input.initial(current);
    if (warning) {
      setNotice(warning);
      return;
    }
    settingsRef.current = current;
    setSettings(current);
    if (!current.muted) audio.play(current.volume);
    // Keep the neutral values verified by initial() separate from live sticks.
    pendingResume.current = { neutral: { ...input.controls }, waitForPaint: true };
    if (!snapshot?.time && osd.settings.start) toggleGoggles();
    runningRef.current = true;
    setRunning(true);
    setNotice("Arm at zero throttle to take off.");
  };
  const updateSettings = (value: Settings) => {
    value = remember(value);
    if (value.muted) audio.silence();
    else if (runningRef.current) audio.play(value.volume);
    if (!exercise && !runningRef.current && !recording && value.conditions !== settingsRef.current.conditions)
      send({ type: "conditions", conditions: value.conditions });
    settingsRef.current = value;
    setSettings(value);
    saveSettings(useAircraftCamera ? { ...value, ...preferredCamera.current } : value).catch(() =>
      setStorageNotice("Preferences could not be saved. They remain active for this session."),
    );
  };
  const selectSource = (source: Settings["source"]) => {
    if (meter?.blocked === "offline") return;
    if (source === settings.source) return;
    if (recovery.current) pause();
    input.clear();
    setNotice("");
    const next = { ...settings, source };
    const updated = source === "gamepad" ? matchReceiver(next) : next;
    updateSettings(updated);
  };
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState("");
  const openSettings = () => {
    if (meter?.blocked === "offline") return;
    suspend();
    setInvalid("");
    setDraft(settings);
    dialogRef.current = true;
    setOpen(true);
  };
  const applySettings = () => {
    const parsed = flightSettingsSchema.safeParse(draft);
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? "Check your preferences.");
      return;
    }
    const bindings = (s: Settings) => [s.source, s.keys, s.keyboardMode, s.touchMode, s.gamepad];
    if (recovery.current && JSON.stringify(bindings(settings)) !== JSON.stringify(bindings(parsed.data))) pause();
    input.confirm(parsed.data.gamepad.index);
    updateSettings(parsed.data);
    setOpen(false);
    dialogRef.current = false;
    setNotice("");
  };
  const chooseBuild = (build: DroneBuild) => {
    if (meter?.blocked === "offline") return;
    pendingSpawn.current = flightMap.manifest.spawn;
    pause();
    setReady(false);
    setSnapshot(null);
    setCheckpoint(null);
    setTraining(undefined);
    frames.current = { previous: null, current: null, receivedAt: 0 };
    setSelectedBuild(build);
  };
  const toggleRecording = () => {
    if (meter?.blocked === "offline") return;
    if (recording) send({ type: "record", enabled: false });
    else {
      recordedSpawn.current = { ...activeSpawn };
      captureActive.current = true;
      recordContext.current = {
        ...selectedBuild,
        mode: input.controls.mode,
        speedProfile: frames.current.current?.speedProfile ?? selectedBuild.speedProfile,
        camera: { fov: settings.fov, tilt: frames.current.current?.gimbal ?? settings.tilt },
      };
      setRecording(true);
      send({ type: "record", enabled: true });
    }
  };
  function launch(action: "start" | "practice" | Vec3) {
    if (captureActive.current || !ready || meter?.blocked === "offline") return;
    const course = flightMap.manifest.version === 1 && flightMap.manifest.studio?.course;
    if (typeof action === "string" && !course) return;
    const spawn =
      typeof action !== "string"
        ? action
        : course
          ? action === "practice" && race?.splits.length
            ? nextGate(course, race.splits.length - 1).position
            : course.start.position
          : flightMap.manifest.spawn;
    pendingSpawn.current = spawn;
    pause();
    setReady(false);
    setError("");
    send({ type: "reset", spawn, race: typeof action === "string" ? action : undefined });
  }
  const restartAtPoint = () => {
    if (!checkpoint || captureActive.current || runningRef.current || meter?.blocked === "offline" || ended === "connection") return;
    pause();
    pendingSpawn.current = { ...checkpoint };
    setReady(false);
    send({ type: "reset", spawn: checkpoint });
  };
  return {
    activeSpawn, osd, goggles, toggleGoggles,
    blockInput: (open: boolean) => { dialogRef.current = open; },
    meter, time, block, setBlock, countdown,
    flightMap,
    exercise,
    settings,
    selectedBuild,
    selectedDrone,
    aircraft,
    training,
    recording,
    unsavedReplay,
    setUnsavedReplay,
    checkpoint,
    setCheckpoint,
    restartAtPoint,
    scanStatus,
    setScanStatus,
    displayReady,
    draft,
    setDraft,
    frames,
    onFrame,
    input,
    dialogRef,
    running,
    ended,
    ready,
    error,
    notice,
    storageNotice,
    setStorageNotice,
    snapshot,
    sticks,
    connected,
    open,
    setOpen,
    pause,
    suspend,
    held,
    matchThrottle,
    reset,
    race, launch,
    arm,
    adjust,
    start,
    updateSettings,
    selectSource,
    openSettings,
    applySettings,
    invalid,
    chooseBuild,
    toggleRecording,
  };
}
export type FlightSession = ReturnType<typeof useFlightSession>;
