"use client";
import { RacePanel } from "./studio/race-panel";
import { useLabel, useCoverageLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFlightSession, type SessionOptions } from "./use-flight-session";
import { seriesEntry } from "../modules/drones/series";
import { CookieLink, FlightGate, TimeLeft, useFlightEvents, usePlace } from "@/platform/deck";
import { AircraftButton, FlightAircraft } from "./flight-aircraft";
import { FlightSetup } from "./flight-setup";
import { FlightInstruments } from "./flight-instruments";
import { FlightOsd, GoggleToggle } from "./flight-goggles";
import { OsdButton } from "./osd-editor";
import { keyLabel } from "../modules/input/keyboard";
import type { Settings } from "../modules/input/settings";
import { visualFor, withVisual } from "@/modules/drones/visual";
import { buildSchema } from "../modules/drones/schema";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Camera, History,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Volume2,
  VolumeX,
  Gamepad2,
  Keyboard,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Signal,
  Smartphone,
} from "lucide-react";
import { VideoLink } from "./video-link";
import { Brand } from "@flyground/editor/components/brand";
import { Button } from "@flyground/editor/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@flyground/editor/components/ui/dialog";
import { ControlSettings } from "./control-settings";
import { StickDisplay } from "./stick-mode";
import { TouchSticks } from "./touch-sticks";
import Viewport, { type RenderStats } from "../modules/render/viewport";
import { downloadText } from "@flyground/editor/lib/download";
const TuningEditor = dynamic(() => import("./tuning-editor").then((m) => m.TuningEditor));

export default function FlightDeck(options: SessionOptions) {
  const coverageLabel = useCoverageLabel();
  const localize = useLabel();
  const tr = useTranslations();
  const session = useFlightSession(options);
  const { flightMap, exercise, initialBuild } = options;
  const {
    selectedBuild,
    selectedDrone,
    recording,
    unsavedReplay,
    setUnsavedReplay,
    open,
    setOpen,
    scanStatus,
    setScanStatus,
    settings,
    draft,
    setDraft,
    frames,
    input,
    dialogRef,
    running,
    ready,
    error,
    notice,
    storageNotice,
    setStorageNotice,
    snapshot,
    sticks,
    connected,
    pause,
    suspend,
    held,
    matchThrottle,
    reset,
    arm,
    start,
    updateSettings,
    selectSource,
    openSettings,
    applySettings,
    invalid,
    chooseBuild,
    toggleRecording,
  } = session;
  const { ended, goggles, osd } = session;
  const { manifest } = flightMap;
  const { locationName, launch } = usePlace(manifest);
  const [setupOpen, setSetupOpen] = useState(false);
  const [picker,setPicker] = useState(false);
  const pickerOpener = useRef<HTMLElement|null>(null);
  function openPicker(){
    if (running || recording || unsavedReplay) return;
    pickerOpener.current=document.activeElement as HTMLElement;
    dialogRef.current=true;
    setPicker(true);
  }
  function closePicker(){
    setPicker(false);
    dialogRef.current=false;
    requestAnimationFrame(()=>pickerOpener.current?.focus({preventScroll:true}));
  }
  const setupToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!setupOpen) return;
    const panel = document.getElementById("aircraft-setup");
    panel?.focus({ preventScroll: true });
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || dialogRef.current || event.defaultPrevented) return;
      setSetupOpen(false);
      setupToggle.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [setupOpen, dialogRef]);
  const [diagnostics, setDiagnostics] = useState(false),
    [tuneOpen, setTuneOpen] = useState(false),
    [tune, setTune] = useState(initialBuild.tuning);
  const [help, setHelp] = useState(false),
    [stats, setStats] = useState<RenderStats>({ fps: 0, p95: 0, level: 0, renderer: "Software" });
  const onStats = useCallback((stats: RenderStats) => setStats(stats), []);
  const onContextLoss = useCallback(() => suspend("context"), [suspend]);
  const onSlowRenderer = useCallback(() => suspend("graphics"), [suspend]);
  const entry = seriesEntry(selectedDrone.parts?.model);
  const liveSpeed = snapshot?.speedProfile ?? selectedBuild.speedProfile;
  const elapsed = snapshot?.time ?? 0,
    armed = running && !!snapshot?.armed;
  useFlightEvents(session, armed, !!exercise);
  const key = (name: keyof Settings["keys"]) => localize(keyLabel(settings.keys[name], settings.layout));
  return (
    <div
      className={
        "flight-shell" +
        (goggles ? " wearing" : "") +
        (running ? " flying" : "") +
        (exercise ? " training" : "") +
        (settings.source === "touch" ? " touch" : "")
      }
      onClickCapture={(event) => {
        if ((recording || unsavedReplay) && (event.target as HTMLElement).closest("a[href]")) {
          event.preventDefault();
          setStorageNotice(
            recording
              ? "Stop & save the recording before leaving the flight deck."
              : "Download the unsaved replay before leaving the flight deck.",
          );
        }
      }}
    >
      <header className="flight-header">
        <Brand />
        <div className="flight-location">
          <span className="status-dot" />
          <span>
            {locationName}{" "}
            <small>{flightMap.scan ? tr("scan") : exercise ? tr("training") : tr("freeFlight")}</small>
          </span>
        </div>
        <div className="flight-header-actions">
          <Button
            variant="ghost"
            size="icon"
            aria-label={settings.muted ? tr("enableSound") : tr("muteSound")}
            onClick={(e) => {
              updateSettings({ ...settings, muted: !settings.muted });
              e.currentTarget.blur();
            }}
          >
            {settings.muted ? <VolumeX /> : <Volume2 />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={tr("flightHelp")}
            onClick={() => {
              suspend();
              dialogRef.current = true;
              setHelp(true);
            }}
          >
            <CircleHelp />
          </Button>
          <Button variant="outline" aria-label={tr("flightSettings")} disabled={recording} onClick={openSettings}>
            <Settings2 size={16} />
            <span>{tr("settings")}</span>
          </Button>
          {running && <GoggleToggle session={session}/>}
        </div>
      </header>
      <main
        id="main"
        className={`flight-main ${running ? "is-running" : ""} ${setupOpen ? "setup-open" : ""}`}
      >
        {flightMap.manifest.version===1 && flightMap.manifest.studio && <RacePanel session={session} map={flightMap} project={flightMap.manifest.studio}/>}
        <div className="viewport" data-testid="flight-viewport">
          {session.displayReady && (
            <Viewport
              goggles={goggles}
              active={running}
              training={!!exercise}
              ready={ready}
              frames={frames}
              onFrame={session.onFrame}
              settings={settings}
              onStats={onStats}
              onContextLoss={onContextLoss}
              onSlowRenderer={onSlowRenderer}
              flightMap={flightMap}
              profile={selectedDrone}
              diagnostics={diagnostics}
              onScanStatus={setScanStatus}
            />
          )}
        </div>
        {(!goggles || !!snapshot?.immersion) && (
          <VideoLink snapshot={snapshot} ended={ended === "connection" ? undefined : ended} />
        )}
        {goggles && <FlightOsd session={session} mode={entry && liveSpeed !== undefined
          ? localize(entry.speeds[liveSpeed].name) : localize(sticks.mode).toUpperCase()}/>}
        <div className="flight-topline">
          {session.time && <TimeLeft time={session.time} />}
          <span className={`flight-state ${running ? "live" : ""}`}>
            <span className="status-dot" />
            {!ready ? tr("preparing") : running ? (armed ? tr("inFlight") : tr("disarmed")) : tr("paused")}
          </span>
          <div className="performance-pill" data-renderer={stats.renderer}>
            <Signal size={14} />
            <span data-testid="fps">{stats.fps ? Math.round(stats.fps) : "—"} {tr("fps")}</span>
          </div>
        </div>

        {running && entry && (entry.lens.axes > 0 || liveSpeed !== undefined) && (
          <div className="live-camera" role="group" aria-label={tr("flightAdjustments")}>
            {liveSpeed !== undefined &&
              (entry.speeds.length > 1 ? (
                <button
                  type="button"
                  aria-label={tr("cycleSpeedProfile")}
                  onClick={(e) => {
                    session.adjust("faster");
                    e.currentTarget.blur();
                  }}
                >
                  {localize(entry.speeds[liveSpeed].name)}
                  {settings.source === "keyboard" && <kbd>{key("faster")}</kbd>}
                </button>
              ) : (
                <span>{localize(entry.speeds[liveSpeed].name)}</span>
              ))}
            {!!entry.lens.axes && (
              <>
                <button
                  type="button"
                  aria-label={tr("tiltCameraDown")}
                  onClick={(e) => {
                    session.adjust("tiltDown");
                    e.currentTarget.blur();
                  }}
                >
                  <ChevronDown size={18} />
                  {settings.source === "keyboard" && <kbd>{key("tiltDown")}</kbd>}
                </button>
                <span>{Math.round(snapshot?.gimbal ?? selectedBuild.camera.tilt)}°</span>
                <button
                  type="button"
                  aria-label={tr("tiltCameraUp")}
                  onClick={(e) => {
                    session.adjust("tiltUp");
                    e.currentTarget.blur();
                  }}
                >
                  <ChevronUp size={18} />
                  {settings.source === "keyboard" && <kbd>{key("tiltUp")}</kbd>}
                </button>
              </>
            )}
          </div>
        )}
        <Dialog open={picker} onOpenChange={open=>{if(!open)closePicker()}}>
          {picker&&<FlightAircraft session={session} close={closePicker}/>}
        </Dialog>
        <FlightSetup
          openPicker={openPicker}
          session={session}
          diagnostics={diagnostics}
          setDiagnostics={setDiagnostics}
          showTune={() => {
            pause();
            setTune(selectedBuild.tuning);
            dialogRef.current = true;
            setTuneOpen(true);
          }}
        />
        <div className={"session-tools" + (recording ? " recording" : "")}>
          <Button
            variant={recording ? "destructive" : "secondary"}
            disabled={!ready || !scanStatus.ready || !!ended || !!unsavedReplay}
            onClick={(e) => {
              toggleRecording();
              e.currentTarget.blur();
            }}
          >
            <span className="record-dot" />
            {recording ? tr("stopSaveReplay") : tr("recordFlight")}
          </Button>
          <Link href="/replays" onClick={() => pause()}>
            <History aria-hidden size={17}/><span>{tr("replays")}</span>
          </Link>
          {unsavedReplay && (
            <Button
              variant="outline"
              onClick={() => {
                downloadText(`${unsavedReplay.id}.json`, JSON.stringify(unsavedReplay));
                setUnsavedReplay(null);
              }}
            >
              {tr("downloadUnsavedReplay")}
            </Button>
          )}
        </div>
        <div className="flight-crosshair" aria-hidden="true">
          <span />
          <span />
        </div>
        {!goggles && <FlightInstruments session={session} />}
        {!running && session.block !== "offline" && (
          <div className="pause-card">
            <div className="pause-eyebrow">
              {tr("flightMode")} <span> / </span>
              {localize(selectedBuild.mode)}
            </div>
            <h2>
              {error
                ? tr("flightUnavailable")
                : ended === "connection"
                  ? tr("connectionExpired")
                  : ended === "water"
                  ? tr("waterImpact")
                  : ended
                    ? tr("signalLost")
                    : elapsed > 0
                      ? tr("flightPaused")
                      : locationName}
            </h2>
            <p role="status">
              {held && <strong>{tr("motorsStillArmed")} </strong>}
              {localize(error) ||
                localize(scanStatus.error) ||
                (!scanStatus.ready
                  ? localize(scanStatus.text)
                  : ended
                    ? tr("flightEndedResetToFlyAgain")
                    : ready
                      ? matchThrottle && held
                        ? tr("matchFlightThrottle", { throttle: Math.round(100 * held.throttle) })
                        : localize(notice) || (!held && launch ? launch + " · " + localize(scanStatus.text) : "")
                      : "")}
            </p>
            <div className="launch-actions">
              {error ? (
                <Button onClick={reset}>
                  <RotateCcw size={16} /> {tr("retryFlight")}
                </Button>
              ) : ended ? (
                <>
                  <Button onClick={reset} disabled={!ready || recording}>
                    {tr("returnToLaunch")}
                  </Button>
                  {session.checkpoint && !exercise && ended !== "connection" && (
                    <Button
                      variant="secondary"
                      disabled={!ready || recording}
                      onClick={session.restartAtPoint}
                    >
                      {tr("restartAtPoint")}
                    </Button>
                  )}
                </>
              ) : scanStatus.error ? (
                <Button onClick={() => updateSettings({ ...settings, software: true })}>
                  {tr("useSimpleGraphics")}
                </Button>
              ) : (
                <Button
                  size="lg"
                  disabled={!ready || !scanStatus.ready || setupOpen || !osd.loaded || osd.saving}
                  onClick={(event) => {
                    start();
                    event.currentTarget.blur();
                  }}
                >
                  <Play size={17} fill="currentColor" />
                  {elapsed > 0 ? tr("resumeFlight") : tr("startSession")}
                </Button>
              )}
              {!scanStatus.ready && !flightMap.scan && (
                <Link className="text-button" href="/maps">
                  {tr("cancel")}
                </Link>
              )}
              {!setupOpen && <AircraftButton session={session} open={openPicker}/>}
              <Button
                ref={setupToggle}
                className="setup-toggle"
                variant="secondary"
                disabled={running}
                aria-expanded={setupOpen}
                aria-controls="aircraft-setup"
                onClick={() => setSetupOpen((value) => !value)}
              >
                <Settings2 />
                {setupOpen ? tr("closeFlightSetup") : tr("flightSetup")}
              </Button>
            </div>
            <div className="quick-input">
              <label>
                {settings.source === "touch" ? (
                  <Smartphone size={16} />
                ) : settings.source === "gamepad" ? (
                  <Gamepad2 size={16} />
                ) : (
                  <Keyboard size={16} />
                )}
                <select
                  aria-label={tr("pilotControls")}
                  value={settings.source}
                  disabled={!ready}
                  onChange={(e) => selectSource(e.target.value as Settings["source"])}
                >
                  <option value="keyboard">{tr("keyboard")}</option>
                  <option value="gamepad">{tr("controller")}</option>
                  <option value="touch">{tr("touch")}</option>
                </select>
              </label>
              {settings.source === "gamepad" && (
                <button disabled={recording} onClick={openSettings}>
                  {connected ? tr("checkInputs") : tr("setUpController")}
                </button>
              )}
            </div>
            {!held && <small>
              {settings.source === "keyboard"
                ? tr("armHelp",{arm:key("arm"),up:key("throttleUp"),down:key("throttleDown")})
                : tr("armAtZeroThrottleIncreasePowerGently")}
            </small>}
          </div>
        )}
        {running && !goggles && notice && (
          <div className="flight-notice" role="status">
            {localize(notice)}
          </div>
        )}
        {settings.source === "touch" ? (
          running && (
            <TouchSticks
              input={input}
              interrupt={() => pause("Touch interrupted. Resume with fresh controls.")}
            />
          )
        ) : !goggles && (
          <StickDisplay
            controls={sticks}
            keyboardMode={settings.source === "keyboard" ? settings.keyboardMode : undefined}
          />
        )}
        <div className="flight-actions">
          <Button
            className={armed ? "disarm" : undefined}
            variant={armed ? "destructive" : "default"}
            disabled={!running}
            onClick={(event) => {
              arm();
              event.currentTarget.blur();
            }}
          >
            <ShieldCheck size={17} />
            {armed ? tr("disarm") : tr("armMotors")}
          </Button>
          <Button variant="secondary" disabled={!running} onClick={() => suspend()} aria-label={tr("pauseFlight")}>
            <Pause size={17} />
          </Button>
          <Button
            variant="secondary"
            onClick={reset}
            disabled={recording || (!ready && !error)}
            aria-label={tr("resetFlight")}
          >
            <RotateCcw size={17} />
          </Button>
          <Button
            variant="secondary"
            aria-label={tr("changeCameraView")}
            onClick={(e) => {
              updateSettings({ ...settings, view: settings.view === "fpv" ? "chase" : "fpv" });
              e.currentTarget.blur();
            }}
          >
            <Camera size={17} />
            <span>{settings.view === "fpv" ? "FPV" : tr("external")}</span>
          </Button>
        </div>
      </main>
      <footer className="flight-footer">
        <span>{selectedDrone.name}</span>
        <span className="flight-shortcuts">
          {settings.source === "keyboard"
            ? tr("keysHelp",{throttle:key("throttleUp")+" "+key("throttleDown"),yaw:key("yawLeft")+" "+key("yawRight"),pitch:key("pitchForward")+" "+key("pitchBack"),roll:key("rollLeft")+" "+key("rollRight")})
            : tr("pauseToChangeControls")}
        </span>
        <span className="flight-clock">
          {Math.floor(elapsed / 60)
            .toString()
            .padStart(2, "0")}
          :
          {Math.floor(elapsed % 60)
            .toString()
            .padStart(2, "0")}
        </span>
      </footer>
      {storageNotice && (
        <div className="storage-notice" role="status">
          {localize(storageNotice)}
          <button aria-label={tr("dismissStorageMessage")} onClick={() => setStorageNotice("")}>
            ×
          </button>
        </div>
      )}
      {session.block && <FlightGate session={session} />}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          dialogRef.current = value;
        }}
      >
        <DialogContent className="settings-dialog">
          <DialogHeader>
            <DialogTitle>{tr("makeItYourFlight")}</DialogTitle>
            <DialogDescription>
              {tr("flightIsPausedSaveToUseThese")}
            </DialogDescription>
          </DialogHeader>
          <OsdButton store={osd}/>
          <ControlSettings model={selectedDrone.parts?.model} value={draft} onChange={setDraft} />
          {invalid && <p role="alert">{localize(invalid)}</p>}
          <Button onClick={applySettings}>{tr("savePreferences")}</Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={tuneOpen}
        onOpenChange={(value) => {
          setTuneOpen(value);
          dialogRef.current = value;
        }}
      >
        <DialogContent className="settings-dialog">
          <DialogHeader>
            <DialogTitle>{tr("expertFlightSettings")}</DialogTitle>
            <DialogDescription>
              {tr("applyingATuneReturnsToTheLaunch")}
            </DialogDescription>
          </DialogHeader>
          {tuneOpen && <TuningEditor value={tune} onChange={setTune} />}
          <Button
            onClick={() => {
              const parsed = buildSchema.safeParse({ ...selectedBuild, tuning: tune });
              if (!parsed.success) {
                setStorageNotice(parsed.error.issues[0].message);
                return;
              }
              setTuneOpen(false);
              dialogRef.current = false;
              const visual=visualFor(selectedDrone);
              if(visual) withVisual(parsed.data.profile,visual);
              chooseBuild(parsed.data);
            }}
          >
            {tr("applyTuneReset")}
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={help}
        onOpenChange={(value) => {
          setHelp(value);
          dialogRef.current = value;
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("yourFirstTakeoff")}</DialogTitle>
            <DialogDescription>
              {tr("angleModeLevelsTheAircraftManualThrottle")}
            </DialogDescription>
          </DialogHeader>
          <ol className="help-steps">
            <li>{tr("chooseKeyboardControllerOrTouch")}</li>
            <li>{tr("startTheSessionThenArmWithThrottle")}</li>
            <li>{tr("raiseThrottleSlowlyUntilTheEstimatedAircraft")}</li>
            <li>{tr("useGentlePitchAndRollToMove")}</li>
            {flightMap.manifest.version === 2 && (
              <li>
                {tr("turnBackOrDescendIfTheSignal")}
              </li>
            )}
            <li>{tr("pauseAnytimeResetReturnsToTheLaunch")}</li>
          </ol>
          <p className="field-hint">
            {tr("focusLossAndInterruptedInputPauseThe")}
          </p>
          <p className="field-hint">
            {tr("practicePointsRestartLevelAndStationaryWith")}
          </p>
          <CookieLink />
          <details className="disclosure">
            <summary>{tr("flightDetailsPerformance")}</summary>
            <p className="field-hint">
              {stats.renderer === "Software" ? tr("simpleGraphics") : tr("detailedGraphics")} ·{" "}
              {localize(["Low", "Balanced", "High"][stats.level])} {tr("detail")}
            </p>
            <p className="field-hint">
              {tr("performanceFrameP95")} {stats.p95.toFixed(1)} {tr("msPhysicsBatch")}{" "}
              {snapshot?.physicsMs.toFixed(2) ?? "—"} {tr("msBacklog")} {snapshot?.lagMs.toFixed(1) ?? "—"} {tr("msThisIsALiveMeasurementOn")}
            </p>
            {flightMap.scan && flightMap.manifest.version === 1 && (
              <p className="field-hint">
                {flightMap.manifest.name} · {flightMap.manifest.author} · {flightMap.manifest.license}.{" "}
                {coverageLabel(flightMap.manifest.coverage)} {tr("simpleGraphicsKeepsAllCollisionSurfacesActive")}
              </p>
            )}
          </details>
        </DialogContent>
      </Dialog>
    </div>
  );
}
