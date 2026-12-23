import { useLabel, useCoverageLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { LanguageMenu } from "@/components/preferences";
import Link from "next/link";
import { ArrowUpRight, Gamepad2, Smartphone, Keyboard } from "lucide-react";
import { Button } from "@flyground/editor/components/ui/button";
import { AircraftButton } from "./flight-aircraft";
import { FlightProfiles } from "./flight-profiles";
import { OsdButton } from "./osd-editor";
import { useStickModeLabel } from "./stick-mode";
import type { FlightSession } from "./use-flight-session";
interface Props {
  session: FlightSession;
  diagnostics: boolean;
  setDiagnostics: (active: boolean) => void;
  showTune: () => void;
  openPicker: () => void;
}
export function FlightSetup({ session, diagnostics, setDiagnostics, showTune, openPicker }: Props) {
  const coverageLabel = useCoverageLabel();
  const localize = useLabel();
  const tr = useTranslations();
  const modeLabel = useStickModeLabel();
  const {
    flightMap,
    exercise,
    running,
    recording,
    settings,
    selectedBuild,
    selectedDrone,
    chooseBuild,
    selectSource,
    connected,
    openSettings,
    updateSettings,
    snapshot,
    setCheckpoint,
    checkpoint,
    restartAtPoint,
    scanStatus,
  } = session;
  const currentProfile =
    selectedBuild.speedProfile !== undefined && snapshot?.speedProfile !== undefined
      ? { ...selectedBuild, speedProfile: snapshot.speedProfile }
      : selectedBuild;
  return (
    <aside tabIndex={-1} id="aircraft-setup" className="flight-panel" aria-label={tr("flightSetup")}>
      <div className="setup-heading">
        <h1>{tr("flightSetup")}</h1>
        {!running && <LanguageMenu inline />}
      </div>
      <div className="setup-grid">
        <section>
          <AircraftButton session={session} open={openPicker} />
          <FlightProfiles build={currentProfile} change={chooseBuild} disabled={running || recording} />
          {!running && <OsdButton store={session.osd} onOpenChange={session.blockInput} />}
          {selectedBuild.mode !== "angle" && (
            <p className="field-hint">{tr("chooseAngleModeToUseFlightAssistance")}</p>
          )}
        </section>
        <section>
          <h2>{tr("controls")}</h2>
          <div className="source-options" role="group" aria-label={tr("flightInputSource")}>
            {(["keyboard", "gamepad", "touch"] as const).map((source, i) => {
              const Icon = [Keyboard, Gamepad2, Smartphone][i];
              return (
                <button
                  key={source}
                  type="button"
                  aria-pressed={settings.source === source}
                  disabled={running}
                  onClick={() => selectSource(source)}
                >
                  <Icon size={22} />
                  {tr(source === "gamepad" ? "controller" : source)}
                </button>
              );
            })}
          </div>
          <div className="input-status">
            {settings.source === "gamepad" ? (
              <Gamepad2 size={15} aria-hidden="true" />
            ) : settings.source === "touch" ? (
              <Smartphone size={15} aria-hidden="true" />
            ) : (
              <Keyboard size={15} aria-hidden="true" />
            )}
            <span>
              {settings.source === "gamepad"
                ? connected
                  ? tr("controllerConnected")
                  : tr("connectPressAButton")
                : settings.source === "touch"
                  ? modeLabel(settings.touchMode)
                  : tr("keyboardType", {
                      layout: settings.layout.toUpperCase(),
                      mode: modeLabel(settings.keyboardMode),
                    })}
            </span>
          </div>
          <button className="text-button" disabled={recording} onClick={openSettings}>
            {tr("configureControls")} <ArrowUpRight size={13} aria-hidden="true" />
          </button>
          {selectedBuild.assistance !== "off" && (
            <p className="field-hint">
              {selectedBuild.speedProfile !== undefined &&
              (settings.source !== "gamepad" || settings.gamepad.throttleCentered)
                ? tr("raiseThrottleToClimbReleaseToHover")
                : tr("raiseThrottleAbove55ToEngageHold")}
            </p>
          )}
        </section>
      </div>
      {!exercise && (
        <details className="disclosure">
          <summary>{tr("windGroundEffect")}</summary>
          <fieldset disabled={recording} className="conditions">
            <label className="field">
              {tr("windSpeed")} {settings.conditions.windMs} m/s
              <input
                type="range"
                min="0"
                max="10"
                step=".5"
                value={settings.conditions.windMs}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    conditions: { ...settings.conditions, windMs: Number(e.target.value) },
                  })
                }
              />
            </label>
            <label className="field">
              {tr("windToward")} {settings.conditions.bearing}°
              <input
                type="range"
                min="0"
                max="360"
                step="5"
                value={settings.conditions.bearing}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    conditions: { ...settings.conditions, bearing: Number(e.target.value) },
                  })
                }
              />
            </label>
            <p className="field-hint">{tr("text0North90East180South270")}</p>
            <label className="check-field">
              <input
                type="checkbox"
                checked={settings.conditions.gusts}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    conditions: { ...settings.conditions, gusts: e.target.checked },
                  })
                }
              />{" "}
              {tr("gusts")}
            </label>
            <label className="check-field">
              <input
                type="checkbox"
                checked={settings.conditions.groundEffect}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    conditions: { ...settings.conditions, groundEffect: e.target.checked },
                  })
                }
              />{" "}
              {tr("groundEffectEstimated")}
            </label>
          </fieldset>
        </details>
      )}
      <details className="disclosure flight-options">
        <summary>{tr("moreFlightOptions")}</summary>
        <div className="flight-option-links">
          <button className="text-button" disabled={recording} onClick={showTune}>
            {tr("expertTune")} <ArrowUpRight size={13} aria-hidden="true" />
          </button>
          <Link className="text-button" href="/drones">
            {tr("aircraftHangar")} <ArrowUpRight size={13} aria-hidden="true" />
          </Link>
        </div>
        {!exercise && (
          <div className="practice-tools">
            <p>{tr("pauseInClearSpaceWithAStrong")}</p>
            <Button
              variant="secondary"
              disabled={
                running ||
                !snapshot ||
                recording ||
                !!session.ended ||
                (snapshot.signal ?? 1) < 1 ||
                !!snapshot.immersion
              }
              onClick={() => setCheckpoint(snapshot ? { ...snapshot.position } : null)}
            >
              {tr("markPracticePoint")}
            </Button>
            <Button
              variant="secondary"
              disabled={running || !checkpoint || recording}
              onClick={restartAtPoint}
            >
              {tr("restartAtPoint")}
            </Button>
          </div>
        )}
        <div className="map-tools">
          <label>
            <input type="checkbox" checked={diagnostics} onChange={(e) => setDiagnostics(e.target.checked)} />{" "}
            {tr("collisionOverlay")}
          </label>
          <p role="status" data-testid="scan-status">
            {localize(scanStatus.text)}
          </p>
          {flightMap.manifest.version === 1 && flightMap.manifest.coverage && diagnostics && (
            <p>{coverageLabel(flightMap.manifest.coverage)}</p>
          )}
        </div>
        <p className="field-hint">
          {Number((selectedDrone.massKg * 1000).toFixed(2))} {tr("gAllUp2")} {selectedDrone.battery.cells}
          {tr("s")}
          {selectedDrone.parts && (
            <>
              <br />
              {selectedDrone.parts.kv} {tr("kv")} {selectedDrone.parts.diameter} {tr("mm")}{" "}
              {selectedDrone.parts.blades} {tr("blades2")}
            </>
          )}
          <br />
          {localize(selectedDrone.confidence)} {tr("modelFlightBehaviourHasNotBeenCalibrated")}
        </p>
      </details>
      <Link className="text-button change-location" href="/maps">
        {tr("changeLocation")} <ArrowUpRight size={13} aria-hidden="true" />
      </Link>
    </aside>
  );
}
