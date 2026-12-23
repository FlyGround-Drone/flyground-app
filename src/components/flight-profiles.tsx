import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { hasRegions, seriesEntry, speedProfile, type Region } from "../modules/drones/series";
import type { DroneBuild } from "../modules/drones/schema";

export function FlightProfiles({
  build,
  change,
  disabled = false,
  editing = false,
}: {
  build: DroneBuild;
  change: (b: DroneBuild) => void;
  disabled?: boolean;
  editing?: boolean;
}) {
  const localize = useLabel();
  const tr = useTranslations();
  const s = seriesEntry(build.profile.parts?.model);
  const assisted = !!s?.speeds.length;
  const profile =
    build.speedProfile !== undefined && s ? speedProfile(s, build.speedProfile, build.region) : undefined;
  const experimental = editing || build.id.startsWith("local-");
  const manual = build.region === "international" ? s?.manual : (s?.euManual ?? s?.manual);
  function selectMode(mode: DroneBuild["mode"]) {
    if (mode === build.mode) return;
    const held = mode === "angle" && assisted;
    change({ ...build, mode, assistance: held ? "position" : "off", speedProfile: held ? 0 : undefined });
  }
  function selectAssistance(assistance: DroneBuild["assistance"]) {
    if (assistance !== build.assistance)
      change({ ...build, assistance, speedProfile: assisted && assistance === "position" ? 0 : undefined });
  }
  const modes = [
    ["angle", assisted ? tr("stabilized") : tr("angleSelfLeveling")],
    ["acro", manual ? tr("manualAcro") : tr("acroFullControl")],
  ] as const;
  const assists = [
    ["off", tr("offManualThrottle")],
    ["altitude", tr("altitudeHold")],
    ["position", tr("altitudePositionHold")],
  ] as const;
  const fields = editing ? (
    <>
      <label className="field">
        {tr("defaultMode")}
        <select
          value={build.mode}
          disabled={disabled}
          onChange={(event) => selectMode(event.target.value as DroneBuild["mode"])}
        >
          {modes.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        {tr("simulatorAssistance")}
        <select
          value={build.assistance}
          disabled={disabled || build.mode !== "angle"}
          onChange={(event) => selectAssistance(event.target.value as DroneBuild["assistance"])}
        >
          {assists.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </>
  ) : (
    <>
      <fieldset className="mode-options" disabled={disabled}>
        <legend>{tr("flightMode")}</legend>
        <div>
          {modes.map(([value, name]) => (
            <button
              type="button"
              key={value}
              aria-pressed={build.mode === value}
              onClick={() => selectMode(value)}
            >
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      {(!assisted || experimental) && build.mode === "angle" && (
        <fieldset className="mode-options" disabled={disabled}>
          <legend>{tr("simulatorAssistance")}</legend>
          <div>
            {assists.map(([value, name]) => (
              <button
                type="button"
                key={value}
                aria-pressed={build.assistance === value}
                onClick={() => selectAssistance(value)}
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
  return (
    <>
      {s && hasRegions(s) && (
        <label className="field">
          {tr("regionalVariant")}
          <select
            disabled={disabled}
            value={build.region ?? "eu"}
            onChange={(e) => change({ ...build, region: e.target.value as Region })}
          >
            <option value="eu">{tr("europeEu")}</option>
            <option value="international">{tr("international2")}</option>
          </select>
        </label>
      )}
      {assisted && experimental && !s.manual ? (
        <details className="disclosure" open={build.speedProfile === undefined}>
          <summary>{tr("experimentalFlightModes")}</summary>
          {fields}
        </details>
      ) : !assisted || s?.manual ? (
        fields
      ) : null}
      {profile && s && (
        <>
          <label className="field">
            {tr("speedProfile")}
            <select
              value={build.speedProfile}
              disabled={disabled}
              onChange={(e) => change({ ...build, speedProfile: Number(e.target.value) })}
            >
              {s.speeds.map((p, i) => (
                <option value={i} key={p.name}>
                  {localize(p.name)} · {speedProfile(s, i, build.region).horizontal} m/s
                </option>
              ))}
            </select>
          </label>
          <p className="field-hint">
            {tr("positionHold")} {profile.climb} {tr("mSUp")} {profile.descend} {tr("mSDown")}
          </p>
        </>
      )}
      {build.mode === "acro" && manual && (
        <p className="field-hint">
          {tr("manualSpeedReference")} {manual} m/s
        </p>
      )}
    </>
  );
}
