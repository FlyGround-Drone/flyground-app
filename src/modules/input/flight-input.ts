import { InputController, readGamepads } from "./controller";
import { bindingDown, compatible, deviceKey, selectDevice } from "./radio";
import type { Settings } from "./settings";
import type { Controls } from "../sim/contracts";

import type { LiveAction } from "../sim/flight-options";
interface Actions {
  adjust?: (action: LiveAction) => void;
  settings: () => Settings;
  active: () => boolean;
  frozen: () => boolean;
  blocked: () => boolean;
  arm: () => void;
  cancelArm?: () => void;
  pause: (why?: string) => void;
  reset: () => void;
  deliver: (controls: Controls) => void;
  recover: () => void;
  report: (connected: boolean) => void;
}

export function matchReceiver(settings: Settings) {
  const list = Array.from(readGamepads()).filter((p): p is Gamepad => !!p?.connected);
  const candidates = settings.gamepad.key ? list.filter((p) => deviceKey(p) === settings.gamepad.key) : list;
  if (candidates.length !== 1 || (!settings.gamepad.key && settings.gamepad.calibrated)) return settings;
  return { ...settings, gamepad: selectDevice(settings, candidates[0]) };
}

// Confirmation belongs to this session only. Two identical devices cannot be distinguished by ID.
export class FlightInput extends InputController {
  private confirmedSlot: number | null = null;
  confirm(slot: number) {
    this.confirmedSlot = slot;
  }
  rejectArm() {
    this.controls.arm = false;
  }
  private switchOn = false;
  override clear() {
    super.clear();
    this.switchOn = false;
  }
  freeze(throttle = this.controls.throttle) {
    // The touch sticks unmount on pause. Release them as if the pilot lifted
    // both fingers, including the spring return on center-hold aircraft.
    this.pressed.clear();
    this.touch.throttle = throttle;
    this.releaseTouch("left");
    this.releaseTouch("right");
    this.controls = { ...this.controls, throttle, roll: 0, pitch: 0, yaw: 0 };
  }
  // Sample the selected receiver again without generating an arm button edge
  // or integrating keyboard throttle over the missing time.
  continuation(settings: Settings, throttle: number): Controls | "lost" | "release" | "throttle" {
    if (document.hidden || !document.hasFocus()) return "lost";
    if (settings.source === "keyboard") this.controls.throttle = throttle;
    if (settings.source !== "gamepad") return this.sample(settings, 0);
    const g = settings.gamepad, pad = readGamepads()[g.index];
    if (!compatible(pad, g)) return "lost";
    const arm = bindingDown(pad, g.armButton);
    if (g.armButton !== null && g.armButton < 0 && arm !== this.switchOn) return "lost";
    if (bindingDown(pad, g.pauseButton) || (arm && !this.switchOn)) return "release";
    const sample = this.readPad(settings, pad);
    if (sample.arm && Math.abs(sample.throttle - throttle) > 0.05 + Number.EPSILON) return "throttle";
    // Remember releases seen during the hold. A new disarm or pause press
    // can arrive before the first normal sample after continuation.
    this.buttonEdge(0, arm);
    this.buttonEdge(1, false);
    return this.sample(settings, 0, pad);
  }
  canContinue(settings: Settings) {
    if (!this.controls.arm || document.hidden || !document.hasFocus()) return false;
    if (settings.source !== "gamepad") return true;
    const g = settings.gamepad, pad = readGamepads()[g.index];
    return compatible(pad, g) && !bindingDown(pad, g.pauseButton) &&
      bindingDown(pad, g.armButton) === this.switchOn;
  }
  initial(settings: Settings) {
    this.clear();
    this.touchMode = settings.touchMode;
    const g = settings.gamepad,
      pads = readGamepads(),
      pad = pads[g.index];
    if (settings.source === "gamepad") {
      if (!compatible(pad, g)) return "Connect and configure your controller, or choose Keyboard or Touch.";
      if (
        this.confirmedSlot !== g.index &&
        pads.filter((p) => p?.connected && deviceKey(p) === g.key).length > 1
      )
        return "Choose your controller in Settings to confirm which device to use.";
      if (bindingDown(pad, g.armButton) || bindingDown(pad, g.pauseButton))
        return "Release arm and pause before starting.";
    }
    this.sample(settings, 0, pad);
    if (!this.canArm())
      return "Center the sticks, lower throttle, and release the arm button before resuming.";
    return "";
  }
  listen(actions: Actions) {
    let last = performance.now(),
      tick = 0,
      raf = 0;
    const disconnect = () => {
      this.confirmedSlot = null;
      if (actions.active() || actions.frozen()) actions.pause("Controller disconnected. Reconnect, lower throttle, and resume.");
    };
    const unplug = (event: GamepadEvent) => {
      const settings = actions.settings();
      if (settings.source === "gamepad" && event.gamepad.index === settings.gamepad.index) disconnect();
    };
    const sample = (now: number) => {
      const s = actions.settings(),
        g = s.gamepad;
      const pad = s.source === "gamepad" ? readGamepads()[g.index] : null;
      const valid = compatible(pad, g);
      if (s.source === "gamepad" && !valid) disconnect();
      if (actions.frozen()) {
        // A physical disarm during a hold must take effect even if the
        // switch is flipped back before the pilot clicks Resume.
        if (valid && this.switchOn && !bindingDown(pad, g.armButton))
          actions.pause("Input interrupted. Check your controls before resuming.");
        else actions.recover();
      }
      else if (actions.active()) {
        const controls = this.sample(s, Math.min(0.2, (now - last) / 1000), pad);
        if (valid) {
          const armed = bindingDown(pad, g.armButton);
          if (g.armButton !== null && g.armButton < 0) {
            if (armed !== this.switchOn && armed !== controls.arm) actions.arm();
            if (!armed && this.switchOn && !controls.arm) actions.cancelArm?.();
            this.switchOn = armed;
          } else if (this.buttonEdge(0, armed)) actions.arm();
          if (this.buttonEdge(1, bindingDown(pad, g.pauseButton))) actions.pause();
          if (this.buttonEdge(2, bindingDown(pad, g.fasterButton))) actions.adjust?.("faster");
          if (this.buttonEdge(3, bindingDown(pad, g.tiltUpButton))) actions.adjust?.("tiltUp");
          if (this.buttonEdge(4, bindingDown(pad, g.tiltDownButton))) actions.adjust?.("tiltDown");
        }
        if (actions.active()) actions.deliver(controls);
      }
      if (now - tick >= 100) {
        actions.report(valid);
        tick = now;
      }
      last = now;
      raf = requestAnimationFrame(sample);
    };
    const keydown = (event: KeyboardEvent) => {
      if (
        actions.blocked() ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        !(event.target instanceof Element) ||
        event.target.closest("input,select,textarea,[contenteditable=true]")
      )
        return;
      if (event.target.closest("button,a,summary") && ["Space", "Enter"].includes(event.code)) return;
      const { keys, source } = actions.settings();
      if (event.code === keys.pause) {
        event.preventDefault();
        if (!event.repeat && actions.active()) actions.pause();
        return;
      }
      if (event.code === keys.reset && !event.repeat) {
        event.preventDefault();
        actions.reset();
        return;
      }
      if (!actions.active() || source !== "keyboard") return;
      if (Object.values(keys).includes(event.code)) event.preventDefault();
      if (event.code === keys.arm && !event.repeat) actions.arm();
      else if (event.code === keys.faster) {
        if (!event.repeat) actions.adjust?.("faster");
      } else if (event.code === keys.tiltUp) actions.adjust?.("tiltUp");
      else if (event.code === keys.tiltDown) actions.adjust?.("tiltDown");
      else this.pressed.add(event.code);
    };
    const keyup = (event: KeyboardEvent) => this.pressed.delete(event.code);
    const blur = () => {
      if (actions.active() || actions.frozen()) actions.pause("Focus lost. Resume when ready.");
    };
    const visibility = () => {
      if (document.hidden) blur();
    };
    const listeners = new AbortController(),
      signal = listeners.signal;
    window.addEventListener("keydown", keydown, { signal });
    window.addEventListener("keyup", keyup, { signal });
    window.addEventListener("blur", blur, { signal });
    window.addEventListener("gamepaddisconnected", unplug, { signal });
    document.addEventListener("visibilitychange", visibility, { signal });
    window.addEventListener("pagehide", blur, { signal });
    raf = requestAnimationFrame(sample);
    return () => {
      cancelAnimationFrame(raf);
      listeners.abort();
      this.clear();
    };
  }
}
