"use client";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MoveHorizontal, MoveVertical } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLabel } from "../i18n/labels";
import { AXIS_KEYS, keyLabel } from "../modules/input/keyboard";
import type { Settings } from "../modules/input/settings";
import {
  DEFAULT_STICK_MODE,
  STICK_DIRECTIONS,
  STICK_LAYOUTS,
  STICK_MODES,
  STICK_SIDES,
  stickPosition,
  type StickAxes,
  type StickMode,
  type StickSide,
} from "../modules/input/sticks";
import type { Controls } from "../modules/sim/contracts";

const axisLabels = { throttle: "throttle", yaw: "modelYaw", pitch: "modelPitch", roll: "modelRoll" } as const;
const stickLabels = { left: "leftStick", right: "rightStick" } as const;

export function useStickModeLabel() {
  const tr = useTranslations();
  return (mode: StickMode) => {
    const leftThrottle = STICK_LAYOUTS[mode].left.vertical === "throttle";
    return tr(leftThrottle ? "modeThrottleLeft" : "modeThrottleRight", { mode });
  };
}

export function useStickLabels(side: StickSide, axes: StickAxes) {
  const tr = useTranslations();
  const vertical = tr(axisLabels[axes.vertical]);
  const horizontal = tr(axisLabels[axes.horizontal]);
  return {
    label: tr("stickLabel", { stick: tr(stickLabels[side]), vertical, horizontal }),
    caption: `${vertical} / ${horizontal}`,
  };
}

const arrows: Partial<Record<string, typeof ArrowUp>> = { ArrowUp, ArrowDown, ArrowLeft, ArrowRight };
type Keyboard = Pick<Settings, "layout" | "keys">;

function AxisKeys({ axis, keyboard }: { axis: keyof typeof AXIS_KEYS; keyboard: Keyboard }) {
  const localize = useLabel();
  return (
    <span className="stick-keys">
      {AXIS_KEYS[axis].map((action) => {
        const code = keyboard.keys[action];
        const label = localize(keyLabel(code, keyboard.layout));
        const Arrow = arrows[code];
        return (
          <kbd key={action} title={label}>
            {Arrow && <Arrow size={16} aria-hidden="true" />}
            <span className={Arrow ? "sr-only" : undefined}>{label}</span>
          </kbd>
        );
      })}
    </span>
  );
}

interface ModeProps {
  mode: StickMode;
  keyboard?: Keyboard;
  onChange: (mode: StickMode) => void;
}

export function StickModeSettings({ mode, keyboard, onChange }: ModeProps) {
  const tr = useTranslations();
  const modeLabel = useStickModeLabel();
  return (
    <div>
      <label className="field">
        {tr("stickMode")}
        <select
          name={keyboard ? "keyboardMode" : "touchMode"}
          value={mode}
          onChange={(event) => onChange(Number(event.target.value) as StickMode)}
        >
          {STICK_MODES.map((option) => (
            <option key={option} value={option}>
              {modeLabel(option)}
            </option>
          ))}
        </select>
      </label>
      <div className="stick-preview" aria-live="polite" aria-atomic="true">
        {STICK_SIDES.map((side) => (
          <div key={side}>
            <b>{tr(stickLabels[side])}</b>
            {STICK_DIRECTIONS.map((direction) => {
              const axis = STICK_LAYOUTS[mode][side][direction];
              const Icon = direction === "vertical" ? MoveVertical : MoveHorizontal;
              return (
                <span key={direction}>
                  <Icon size={16} aria-hidden="true" />
                  <span className="sr-only">{tr(direction)} </span>
                  {tr(axisLabels[axis])}
                  {keyboard && <AxisKeys axis={axis} keyboard={keyboard} />}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="field-hint">{tr(keyboard ? "keyboardModeHelp" : "touchReleaseHelp")}</p>
    </div>
  );
}

interface DisplayProps {
  controls: Controls;
  keyboardMode?: StickMode;
}

function StickIndicator({ side, controls, keyboardMode }: DisplayProps & { side: StickSide }) {
  const axes = STICK_LAYOUTS[keyboardMode ?? DEFAULT_STICK_MODE][side];
  const { label, caption } = useStickLabels(side, axes);
  const { x, y } = stickPosition(controls, axes);
  return (
    <div role="group" aria-label={label}>
      <div className="stick-dial">
        <i style={{ transform: `translate(${x * 23}px, ${-y * 23}px)` }} />
      </div>
      {keyboardMode && <span>{caption}</span>}
    </div>
  );
}

export function StickDisplay(props: DisplayProps) {
  const tr = useTranslations();
  return (
    <div className="stick-display" data-mode={props.keyboardMode} role="group" aria-label={tr("stickPositions")}>
      {STICK_SIDES.map((side) => (
        <StickIndicator key={side} side={side} {...props} />
      ))}
    </div>
  );
}
