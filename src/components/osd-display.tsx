"use client";
import { useTranslations } from "next-intl";
import {
  useState,
  useRef,
  useEffect,
  useMemo,
  type PointerEvent,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { ArrowUp, Timer, Zap, TriangleAlert, Home, CircleDot } from "lucide-react";
import {
  columns,
  rows,
  footprints,
  nearest,
  type Item,
  type Profile,
  type Instrument,
} from "../modules/osd/profiles";
import type { Readings } from "../modules/osd/telemetry";

export const labels = {
  voltage: "osdVoltage",
  cell: "osdCell",
  battery: "battery",
  current: "osdCurrent",
  consumed: "osdConsumed",
  timer: "osdTimer",
  throttle: "throttle",
  mode: "flightMode",
  armed: "osdArmed",
  recording: "osdRecording",
  speed: "osdSpeed",
  climb: "osdClimb",
  height: "osdHeight",
  distance: "osdDistance",
  home: "osdHome",
  heading: "osdHeading",
  signal: "osdSignal",
  tilt: "osdTilt",
  reticle: "osdReticle",
  horizon: "osdHorizon",
  warnings: "osdWarnings",
} as const;

function instrument(kind: Instrument, v: Readings, disarmed: string, armed: string) {
  switch (kind) {
    case "voltage":
      return (
        <>
          <Zap />
          {v.voltage.toFixed(1)} V
        </>
      );
    case "cell":
      return <>{v.cell.toFixed(2)} V</>;
    case "battery":
      return (
        <>
          <span className="osd-pack" aria-hidden>
            <i style={{ width: v.battery + "%" }} />
          </span>
          {v.battery}%
        </>
      );
    case "current":
      return v.current === undefined ? null : v.current.toFixed(1) + " A";
    case "consumed":
      return v.consumed + " mAh";
    case "timer":
      return (
        <>
          <Timer />
          {v.timer}
        </>
      );
    case "throttle":
      return "⇧ " + v.throttle + "%";
    case "mode":
      return v.mode;
    case "armed":
      return v.armed ? armed : disarmed;
    case "recording":
      return v.recording ? (
        <>
          <CircleDot />
          REC
        </>
      ) : null;
    case "speed":
      return v.speed.toFixed(1) + " m/s";
    case "climb":
      return (v.climb >= 0 ? "↑" : "↓") + Math.abs(v.climb).toFixed(1) + " m/s";
    case "height":
      return "H " + v.height.toFixed(1) + " m";
    case "distance":
      return "D " + Math.round(v.distance) + " m";
    case "home":
      return (
        <>
          <Home />
          {v.distance > 0.5 && <ArrowUp style={{ transform: "rotate(" + v.home + "deg)" }} />}
        </>
      );
    case "heading":
      return v.heading + "°";
    case "signal":
      return v.signal === undefined ? null : (
        <span className="osd-bars" aria-label={Math.round(v.signal * 100) + "%"}>
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} style={{ height: 35 + i * 16 + "%", opacity: v.signal! > i / 5 ? 1 : 0.35 }} />
          ))}
        </span>
      );
    case "tilt":
      return v.tilt === undefined ? null : "∠ " + Math.round(v.tilt) + "°";
    case "reticle":
      return <span className="osd-sight" />;
    case "horizon":
      return (
        <span className="osd-level">
          <i
            style={{
              transform:
                "rotate(" + -v.roll + "deg) translateY(" + Math.max(-1, Math.min(1, -v.pitch / 30)) + "em)",
            }}
          />
        </span>
      );
    case "warnings":
      return v.warning ? (
        <>
          <TriangleAlert />
          {v.warning}
        </>
      ) : null;
  }
}

type Editing = { selected?: Instrument; select: (kind: Instrument) => void; move: (item: Item) => void };
type Props = { profile: Profile; values: Readings; editing?: Editing; touch?: boolean; preview?: boolean };
const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
};

export function OsdDisplay({ profile, values, editing, touch, preview }: Props) {
  const t = useTranslations();
  const grid = useRef<HTMLDivElement>(null),
    drag = useRef<{ id: number; x: number; y: number; item: Item; width: number; height: number } | null>(
      null,
    );
  const [protectedAreas, protect] = useState<DOMRect[]>([]);
  useEffect(() => {
    const node = grid.current;
    if (!node || !touch) return;
    const container = node.closest(".flight-shell")!;
    const controls = Array.from(
      container.querySelectorAll(".touch-stick-wrap,.flight-actions,.live-camera,.goggle-toggle"),
    );
    const observer = new ResizeObserver(() => {
      const r = node.getBoundingClientRect();
      protect(
        controls.map((c) => {
          const area = c.getBoundingClientRect();
          return new DOMRect(
            ((area.x - r.x) * columns) / r.width,
            ((area.y - r.y) * rows) / r.height,
            (area.width * columns) / r.width,
            (area.height * rows) / r.height,
          );
        }),
      );
    });
    [node, ...controls].forEach((c) => observer.observe(c));
    return () => observer.disconnect();
  }, [touch]);
  function begin(e: PointerEvent<HTMLButtonElement>, item: Item) {
    if (!editing || !grid.current || drag.current) return;
    const { width, height } = grid.current.getBoundingClientRect();
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, width, height, item };
    e.currentTarget.setPointerCapture(e.pointerId);
    editing.select(item.kind);
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    if (!start || e.pointerId !== start.id) return;
    const { x, y, item, width, height } = start;
    editing?.move({
      ...item,
      x: item.x + Math.round(((e.clientX - x) * columns) / width),
      y: item.y + Math.round(((e.clientY - y) * rows) / height),
    });
  }
  function key(e: KeyboardEvent<HTMLButtonElement>, item: Item) {
    const delta = directions[e.key];
    if (!delta) return;
    e.preventDefault();
    editing?.move({ ...item, x: item.x + delta[0], y: item.y + delta[1] });
  }
  const positions = useMemo(() => {
    if (!touch || !protectedAreas.length) return profile.items;
    const placed: Item[] = [];
    for (const item of profile.items) {
      const [w, h] = footprints[item.kind];
      const position = nearest(placed, item, ({ x, y }) =>
        protectedAreas.every((r) => x + w <= r.left || x >= r.right || y + h <= r.top || y >= r.bottom),
      );
      if (position) placed.push(position);
    }
    return placed;
  }, [touch, protectedAreas, profile.items]);
  return (
    <div ref={grid} className={"osd-grid " + profile.type + (editing ? " editing" : "")} data-testid="osd">
      {positions.map((item) => {
        const kind = item.kind,
          [w, h] = footprints[kind];
        const content = instrument(kind, values, t("disarmed"), t("osdMotorsOn"));
        if (content === null && !editing) return null;
        const style: CSSProperties = {
          gridColumn: item.x + 1 + " / span " + w,
          gridRow: item.y + 1 + " / span " + h,
        };
        const value = (
          <span style={{ fontSize: item.size + "%", opacity: item.opacity / 100 }}>
            {content ?? t(labels[kind])}
          </span>
        );
        const className =
          "osd-item osd-" +
          kind +
          ((kind === "battery" && values.battery <= 20) || (kind === "signal" && (values.signal ?? 1) < 0.5)
            ? " low"
            : "");
        if (editing)
          return (
            <button
              type="button"
              className={className}
              key={kind}
              aria-label={t(labels[kind])}
              aria-pressed={kind === editing.selected}
              style={style}
              onPointerDown={(e) => begin(e, item)}
              onPointerMove={move}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
              onFocus={() => editing.select(kind)}
              onClick={() => editing.select(kind)}
              onKeyDown={(e) => key(e, item)}
            >
              {value}
            </button>
          );
        return (
          <div key={kind} style={style} data-instrument={kind} className={className}>
            {!preview && <span className="sr-only">{t(labels[kind])} </span>}
            {value}
          </div>
        );
      })}
    </div>
  );
}
