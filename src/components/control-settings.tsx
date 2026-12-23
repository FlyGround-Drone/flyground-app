"use client";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ReceiverSettings } from "./receiver-settings";
import { StickModeSettings } from "./stick-mode";
import { Button } from "@flyground/editor/components/ui/button";
import { keyLabel, remapStickKeys } from "../modules/input/keyboard";
import { ACTIONS, DEFAULT_KEYS, type Action, type Settings } from "../modules/input/settings";
import { DEFAULT_STICK_MODE } from "../modules/input/sticks";

import { seriesEntry } from "../modules/drones/series";
const labels: Record<Action, string> = {
  throttleUp: "Throttle up",
  throttleDown: "Throttle down",
  yawLeft: "Yaw left",
  yawRight: "Yaw right",
  pitchForward: "Pitch forward",
  pitchBack: "Pitch back",
  rollLeft: "Roll left",
  rollRight: "Roll right",
  arm: "Arm / disarm",
  pause: "Pause",
  reset: "Reset",
  faster: "Cycle speed profile",
  tiltUp: "Tilt camera up",
  tiltDown: "Tilt camera down",
};
export function ControlSettings({
  value,
  onChange,
  model,
}: {
  model?: string;
  value: Settings;
  onChange: (value: Settings) => void;
}) {
  const localize = useLabel();
  const tr = useTranslations();
  const entry = seriesEntry(model);
  const [message, setMessage] = useState("");
  return (
    <div className="settings-form">
      <label className="field">
        {tr("flyWith")}
        <select
          value={value.source}
          onChange={(e) => onChange({ ...value, source: e.target.value as Settings["source"] })}
        >
          <option value="keyboard">{tr("keyboard")}</option>
          <option value="gamepad">{tr("usbControllerRadio")}</option>
          <option value="touch">{tr("touch")}</option>
        </select>
      </label>
      {value.source === "touch" && (
        <StickModeSettings mode={value.touchMode} onChange={(touchMode) => onChange({ ...value, touchMode })} />
      )}
      {value.source === "keyboard" && (
        <StickModeSettings
          mode={value.keyboardMode}
          keyboard={value}
          onChange={(keyboardMode) => {
            setMessage("");
            const keys = remapStickKeys(value.keys, value.keyboardMode, keyboardMode);
            onChange({ ...value, keyboardMode, keys });
          }}
        />
      )}
      {value.source === "keyboard" && (
        <details className="disclosure">
          <summary>{tr("keyboardLayoutShortcuts")}</summary>
          <label className="field">
            {tr("keyLabels")}
            <select
              value={value.layout}
              onChange={(e) => onChange({ ...value, layout: e.target.value as Settings["layout"] })}
            >
              <option value="qwerty">{tr("qwerty")}</option>
              <option value="azerty">{tr("azerty")}</option>
            </select>
          </label>
          <p className="field-hint">
            {tr("selectAKeyFieldAndPressA")}
          </p>
          <div className="key-grid">
            {ACTIONS.map((action) => (
              <label key={action}>
                {localize(labels[action])}
                <input
                  aria-label={localize(labels[action])}
                  value={localize(keyLabel(value.keys[action], value.layout))}
                  readOnly
                  onKeyDown={(event) => {
                    if (
                      ["Tab", "Escape"].includes(event.code) ||
                      event.ctrlKey ||
                      event.altKey ||
                      event.metaKey
                    )
                      return;
                    event.preventDefault();
                    if (Object.entries(value.keys).some(([a, key]) => a !== action && key === event.code)) {
                      setMessage("This key is already assigned. Choose a different key.");
                      return;
                    }
                    setMessage("");
                    onChange({ ...value, keys: { ...value.keys, [action]: event.code } });
                  }}
                />
              </label>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setMessage("");
              onChange({ ...value, keys: remapStickKeys(DEFAULT_KEYS, DEFAULT_STICK_MODE, value.keyboardMode) });
            }}
          >
            {tr("resetKeyMapping")}
          </Button>
        </details>
      )}
      {value.source === "gamepad" && <ReceiverSettings value={value} onChange={onChange} />}
      {message && (
        <p className="form-message" role="status">
          {localize(message)}
        </p>
      )}
      <details className="disclosure">
        <summary>{tr("sound")}</summary>
        <label className="check-field">
          <input
            type="checkbox"
            checked={!value.muted}
            onChange={(e) => onChange({ ...value, muted: !e.target.checked })}
          />{" "}
          {tr("motorAndAirSounds")}
        </label>
        <label className="field">
          {tr("volume")} {Math.round(value.volume * 100)}%
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={value.volume}
            onChange={(e) => onChange({ ...value, volume: Number(e.target.value) })}
          />
        </label>
      </details>
      <details className="disclosure">
        <summary>{tr("cameraGraphics")}</summary>
        <div className="two-fields">
          <label className="field">
            {tr("graphicsQuality")}
            <select
              value={value.quality}
              onChange={(e) => onChange({ ...value, quality: e.target.value as Settings["quality"] })}
            >
              <option value="auto">{tr("automatic")}</option>
              <option value="low">{tr("low")}</option>
              <option value="medium">{tr("balanced")}</option>
              <option value="high">{tr("high")}</option>
            </select>
          </label>
          <label className="field">
            {tr("cameraView")}
            <select
              value={value.view}
              onChange={(e) => onChange({ ...value, view: e.target.value as Settings["view"] })}
            >
              <option value="fpv">FPV</option>
              <option value="chase">{tr("external")}</option>
            </select>
          </label>
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={value.software}
            onChange={(e) => onChange({ ...value, software: e.target.checked })}
          />{" "}
          {tr("useSimpleGraphics")}
        </label>
        <p className="field-hint">
          {tr("simpleGraphicsShowsBasicShapesInsteadOf")}
        </p>
        <div className="two-fields">
          <label className="field">
            {tr("fieldOfView")} {value.fov}°
            <input
              type="range"
              min={entry ? 25 : 60}
              max={120}
              value={value.fov}
              onChange={(e) => onChange({ ...value, fov: Number(e.target.value) })}
            />
          </label>
          {entry?.speeds.length ? (
            <p className="field-hint">
              {entry.lens.axes
                ? tr("useTheCameraArrowsInFlightTo")
                : tr("thisCameraHasAFixedAngle")}
            </p>
          ) : (
            <label className="field">
              {tr("cameraTilt")} {value.tilt}°
              <input
                type="range"
                min={0}
                max={45}
                value={value.tilt}
                onChange={(e) => onChange({ ...value, tilt: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
      </details>
      <p className="field-hint">
        {tr("aircraftRatesPidFeedforwardFiltersAndMotor")}
      </p>
    </div>
  );
}
