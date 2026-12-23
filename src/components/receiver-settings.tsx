"use client";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Gamepad2 } from "lucide-react";
import { Button } from "@flyground/editor/components/ui/button";
import { gamepadControls, readGamepads } from "../modules/input/controller";
import { Calibration, channels, deviceKey, selectDevice } from "../modules/input/radio";
import { remember, type Receiver, type Settings } from "../modules/input/settings";

const directions = {
  throttle: "Raise throttle fully, then lower it",
  roll: "Roll right, then left",
  pitch: "Pitch forward, then back",
  yaw: "Yaw right, then left",
};
export function ReceiverSettings({ value, onChange }: { value: Settings; onChange: (s: Settings) => void }) {
  const localize = useLabel();
  const tr = useTranslations();
  const g = value.gamepad;
  const [pads, setPads] = useState<Gamepad[]>([]);
  const [step, setStep] = useState(-1),
    [message, setMessage] = useState("");
  const calibration = useRef<Calibration | null>(null);
  const pad = pads.find((p) => p.index === g.index && deviceKey(p) === g.key);
  const change = (patch: Partial<Receiver>) => onChange({ ...value, gamepad: { ...g, ...patch } });
  useEffect(() => {
    let frame = 0,
      last = 0;
    const poll = (time: number) => {
      const list = Array.from(readGamepads()).filter((p): p is Gamepad => !!p?.connected);
      const current = list.find((p) => p.index === g.index && deviceKey(p) === g.key);
      const c = calibration.current;
      if (c) {
        if (!current) {
          calibration.current = null;
          setStep(-1);
          setMessage("Device changed. Start calibration again.");
        } else {
          const previous = c.step;
          c.sample(current.axes);
          if (c.step !== previous) {
            if (c.channel) setStep(c.step);
            else {
              calibration.current = null;
              setStep(-1);
              onChange({
                ...value,
                gamepad: {
                  ...g,
                  axes: c.axes,
                  calibrated: true,
                  armButton: null,
                  pauseButton: null,
                  fasterButton: null,
                  tiltUpButton: null,
                  tiltDownButton: null,
                },
              });
              setMessage("Travel captured. Check the preview and assign any switches before saving.");
            }
          }
        }
      }
      if (time - last >= 100) {
        setPads(list);
        last = time;
      }
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(frame);
  }, [value, g, onChange]);

  const preview = pad && gamepadControls(pad, value);
  return (
    <fieldset className="receiver">
      <legend>
        <Gamepad2 size={17} /> {tr("controllerSetup")}
      </legend>
      <p className="field-hint">
        {tr("connectInJoystickModePressAButton")}
      </p>
      <label className="field">
        {tr("device")}
        <select
          value={pad?.index ?? ""}
          disabled={step >= 0}
          onChange={(e) => {
            const selected = pads.find((p) => p.index === Number(e.target.value));
            if (!selected) return;
            const saved = remember(value);
            onChange({ ...saved, gamepad: selectDevice(saved, selected) });
            setMessage("");
          }}
        >
          <option disabled value="">
            {pads.length ? tr("chooseAController") : tr("waitingForAController")}
          </option>
          {pads.map((p) => (
            <option key={p.index} value={p.index}>
              {p.index + 1} · {p.id}
            </option>
          ))}
        </select>
      </label>
      {pad && (
        <p className="field-hint">
          {pad.axes.length} {tr("axes")} {pad.buttons.length} {tr("buttons")}{" "}
          {g.calibrated ? tr("readyToCheck") : tr("calibrateBeforeFlying")}
        </p>
      )}
      <label className="check-field">
        <input
          type="checkbox"
          disabled={step >= 0}
          checked={g.throttleCentered}
          onChange={(e) => change({ throttleCentered: e.target.checked, calibrated: false })}
        />{" "}
        {tr("springCenteredThrottle")}
      </label>
      <div className="calibration">
        <p role="status">
          {step < 0
            ? g.throttleCentered
              ? tr("releaseBothSticksToCaptureTheirCenters")
              : tr("lowerThrottleFullyCenterTheOtherThree")
            : (step+1)+" / 4 · "+tr("calibrateDirection",{instruction:localize(directions[channels[step]])})}
        </p>
        <Button
          type="button"
          disabled={!pad || pad.axes.length < 4}
          variant="secondary"
          onClick={() => {
            if (!pad) return;
            setMessage("");
            calibration.current = step < 0 ? new Calibration(pad.axes, g) : null;
            setStep(step < 0 ? 0 : -1);
          }}
        >
          {step < 0
            ? g.throttleCentered
              ? tr("captureCenteredSticks")
              : tr("calibrateRadio")
            : tr("cancelCalibration")}
        </Button>
      </div>
      {message && <p role="status">{localize(message)}</p>}
      <div className="receiver-preview">
        {channels.map((name) => (
          <label key={name}>
            {localize(name)}
            <meter min={name === "throttle" ? 0 : -1} max="1" value={preview?.[name] ?? 0} />
            <span>{preview ? Math.round(preview[name] * 100) + "%" : "—"}</span>
          </label>
        ))}
      </div>
      <div className="two-fields">
        {(["armButton", "pauseButton", "fasterButton", "tiltUpButton", "tiltDownButton"] as const).map(
          (binding) => (
            <label className="field" key={binding}>
              {
                localize({
                  armButton: "Arm / disarm",
                  pauseButton: "Pause",
                  fasterButton: "Cycle speed profile",
                  tiltUpButton: "Tilt camera up",
                  tiltDownButton: "Tilt camera down",
                }[binding])
              }
              <select
                disabled={step >= 0 || !pad}
                value={g[binding] ?? ""}
                onChange={(e) => change({ [binding]: e.target.value === "" ? null : Number(e.target.value) })}
              >
                <option value="">{tr("onScreen")}</option>
                {pad?.buttons.slice(0, 64).map((b, i) => (
                  <option key={i} value={i}>
                    {tr("button")} {i} {b.pressed ? tr("on2") : ""}
                  </option>
                ))}
                {pad?.axes.slice(0, 32).map(
                  (v, i) =>
                    !Object.values(g.axes).some((a) => a.index === i) && (
                      <option key={-i - 1} value={-i - 1}>
                        {tr("switch")} {i} {v > 0.5 ? tr("on2") : ""}
                      </option>
                    ),
                )}
              </select>
            </label>
          ),
        )}
      </div>
      <p className="field-hint">
        {tr("buttonsToggleOnPressAxisSwitchesActivate")}
      </p>
      <details className="disclosure">
        <summary>{tr("manualAxisMapping")}</summary>
        <div className="axis-grid">
          <span>{tr("control")}</span>
          <span>{tr("axis")}</span>
          <span>{tr("invert")}</span>
          <span>{tr("deadzone")}</span>
          {channels.map((name) => {
            const a = g.axes[name];
            const patch = (p: Partial<typeof a>) => change({ axes: { ...g.axes, [name]: { ...a, ...p } } });
            return (
              <div key={name} className="axis-row">
                <span>
                  {localize(name)}
                  <small>{pad?.axes[a.index]?.toFixed(2) ?? "—"}</small>
                </span>
                <input
                  aria-label={tr("axisName",{name:localize(name)})}
                  type="number"
                  disabled={step >= 0}
                  min={0}
                  max={31}
                  value={a.index}
                  onChange={(e) => patch({ index: Number(e.target.value) })}
                />
                <input
                  aria-label={tr("invertName",{name:localize(name)})}
                  type="checkbox"
                  disabled={step >= 0}
                  checked={a.invert}
                  onChange={(e) => patch({ invert: e.target.checked })}
                />
                <input
                  aria-label={tr("deadzoneName",{name:localize(name)})}
                  type="number"
                  disabled={step >= 0}
                  min="0"
                  max="0.4"
                  step="0.01"
                  value={a.deadzone}
                  onChange={(e) => patch({ deadzone: Number(e.target.value) })}
                />
              </div>
            );
          })}
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={!pad || step >= 0}
          onClick={() => change({ calibrated: true })}
        >
          {tr("useManualMapping")}
        </Button>
      </details>
    </fieldset>
  );
}
