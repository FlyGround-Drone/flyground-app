"use client";
import { PackHint } from "@/platform/aircraft";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  frames,
  motors,
  packs,
  cameras,
  propellers,
  propellerPreset,
  type Parts,
} from "../modules/drones/parts";
import type { DroneBuild } from "../modules/drones/schema";
import { performance, G } from "../modules/sim/propulsion";

export function ComponentFields({ parts: p, change }: { parts: Parts; change: (p: Parts) => void }) {
  const localize = useLabel();
  const tr = useTranslations();
  const frame = frames[p.model],
    motor = motors[p.motor];
  const preset = propellerPreset(p);
  const config = (name: "motor" | "pack", value: string) => {
    const m =
      name === "motor"
        ? (value as Parts["motor"])
        : (frame.motors.find((key) => motors[key].cells === packs[value as Parts["pack"]].cells) ?? p.motor);
    const pack =
      name === "pack"
        ? (value as Parts["pack"])
        : packs[p.pack].cells === motors[m].cells
          ? p.pack
          : frame.packs.find((key) => packs[key].cells === motors[m].cells)!;
    change({ ...p, pack, motor: m, kv: m === p.motor ? p.kv : motors[m].kv });
  };
  const field = (
    label: string,
    key: "diameter" | "pitch" | "kv" | "blades" | "packX" | "cameraOffset",
    min: number,
    max: number,
    step: number | "any" = "any",
  ) => (
    <label className="field">
      {localize(label)}
      <input
        type="number"
        name={key}
        required
        min={min}
        max={max}
        step={step}
        value={Number.isFinite(p[key]) ? p[key] : ""}
        onChange={(event) => change({ ...p, [key]: event.target.valueAsNumber })}
      />
      <small>
        {min}–{max}
      </small>
    </label>
  );
  return (
    <>
      <fieldset>
        <legend>{tr("motorsPropellers")}</legend>
        <div className="parameter-grid">
          <label className="field">
            {tr("motorType")}
            <select value={p.motor} onChange={(e) => config("motor", e.target.value)}>
              {frame.motors.map((key) => (
                <option key={key} value={key}>
                  {motors[key].name}
                </option>
              ))}
            </select>
          </label>
          {field("Motor KV", "kv", Math.ceil(motor.kv * 0.75), Math.floor(motor.kv * 1.2), 1)}
          <label className="field">
            {tr("propeller")}
            <select
              value={preset ?? ""}
              onChange={(e) => {
                const { diameter, pitch, blades } = propellers[e.target.value as keyof typeof propellers];
                change({ ...p, diameter, pitch, blades });
              }}
            >
              <option disabled value="">
                {tr("customGeometry")}
              </option>
              {frame.props.map((k) => (
                <option key={k} value={k}>
                  {localize(propellers[k].label)}
                </option>
              ))}
            </select>
          </label>
          {field("Diameter (mm)", "diameter", Number((frame.clearance * 0.8).toFixed(2)), frame.clearance)}
          {field("Pitch (in)", "pitch", 0.5, Math.min(6, p.diameter / 10) || 6)}
          {field("Blades", "blades", 2, 5, 1)}
        </div>
        <p className="field-hint">
          {tr("higherKvRaisesUnloadedSpeedPerVolt")}
        </p>
      </fieldset>
      <fieldset>
        <legend>{tr("batteryPayload")}</legend>
        <div className="parameter-grid">
          <label className="field">
            {tr("batteryPack")}
            <select name="pack" value={p.pack} onChange={(e) => config("pack", e.target.value)}>
              {frame.packs.map((k) => (
                <option key={k} value={k}>
                  {packs[k].cells}{tr("s")} {packs[k].mah} {tr("mah")} {packs[k].g} g
                </option>
              ))}
            </select>
          </label>
          {frame.travel > 0 ? (
            field("Battery offset (mm)", "packX", -frame.travel, frame.travel)
          ) : (
            <p className="field-hint">{tr("fixedBatteryPosition")}</p>
          )}
          {frame.camera && (
            <label className="field">
              {tr("actionCamera")}
              <select
                value={p.camera ? "on" : "off"}
                onChange={(e) => change({ ...p, camera: e.target.value === "on", cameraOffset: 0 })}
              >
                <option value="off">{tr("none")}</option>
                <option value="on">
                  {cameras[frame.camera].name} · {cameras[frame.camera].g} g
                </option>
              </select>
            </label>
          )}
          {p.camera && field("Camera offset (mm)", "cameraOffset", -6, 6)}
        </div>
        <p className="field-hint">
          {tr("positiveOffsetsMoveWeightTowardTheNose")}{" "}
          <PackHint model={p.model} />
        </p>
      </fieldset>
    </>
  );
}
function calculate({ profile, tuning }: DroneBuild) {
  const s = performance(
    profile.parts!,
    profile.massKg,
    tuning.throttle_limit_percent / 100,
    tuning.motor_output_limit / 100,
  );
  return {
    ...s,
    labels: [
      Number((profile.massKg * 1000).toFixed(2)) + " g",
      (profile.centerOfMassFrd.x * 1000).toFixed(1) + " mm",
      s.ratio.toFixed(2) + " ×",
      s.ratio < 1 ? "Unavailable" : (s.hover * 100).toFixed(1) + "%",
      s.peak.current.toFixed(1) + " A",
      s.ms + " ms",
      s.ratio < 1 ? "Unavailable" : s.minutes.toFixed(1) + " min",
    ],
  };
}
export function Bench({ original, build }: { original: DroneBuild; build: DroneBuild }) {
  const localize = useLabel();
  const tr = useTranslations();
  const before = useMemo(() => calculate(original), [original]),
    after = useMemo(() => calculate(build), [build]);
  const top = Math.max(before.peak.thrust, after.peak.thrust);
  const poly = (s: typeof after) =>
    s.points.map((r, i) => 6 + i * 14 + "," + (90 - (84 * r.thrust) / top)).join(" ");
  return (
    <section className="bench">
      <h2>{tr("flightEstimates")}</h2>
      <div className="bench-scale">
        <span>{tr("totalThrust")}</span>
        <strong>{Math.round((top * 1000) / G)} {tr("gf")}</strong>
      </div>
      <svg
        role="img"
        aria-label={tr("totalStaticThrustByThrottleBeforeAnd")}
        viewBox="0 0 292 100"
        preserveAspectRatio="none"
      >
        <path d="M6 6H286M6 48H286M6 90H286M6 6V90M146 6V90M286 6V90" stroke="currentColor" opacity=".18" />
        <polyline points={poly(after)} stroke="#146456" strokeWidth="3" fill="none" />
        <polyline
          points={poly(before)}
          stroke="#b95227"
          strokeDasharray="5 4"
          strokeWidth="1.8"
          fill="none"
        />
      </svg>
      <div className="bench-scale">
        <span>0%</span>
        <span>{tr("throttle")}</span>
        <span>100%</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>{tr("setup")}</th>
            <th>{tr("original")}</th>
            <th>{tr("draft")}</th>
          </tr>
        </thead>
        <tbody>
          {[
            "All-up mass",
            "Balance, forward",
            "Thrust / weight",
            "Hover throttle",
            "Peak current",
            "Rise to 90%",
            "Hover time",
          ].map((label, i) => (
            <tr key={label}>
              <th scope="row">{localize(label)}</th>
              <td>{localize(before.labels[i])}</td>
              <td>{localize(after.labels[i])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {after.ratio < 1 && (
        <p role="alert">{tr("thisSetupCannotHoverCheckThePower")}</p>
      )}
      {after.peak.limited && (
        <p role="status">{tr("theMotorCurrentLimitRestrictsPeakThrust")}</p>
      )}
      <small>
        {tr("thrustEstimatesStartAtFullChargeHover")}
      </small>
    </section>
  );
}
