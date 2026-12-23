"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { BatteryMedium, ChevronLeft, ChevronRight, Fan, Gauge, Weight } from "lucide-react";
import { useLabel } from "../i18n/labels";
import { describeAircraft } from "../modules/drones/discovery";
import type { DroneBuild } from "../modules/drones/schema";
import { AircraftImage } from "./aircraft-detail";

const Preview = dynamic(() => import("./aircraft-preview"), {
  ssr: false,
  loading: () => <div className="bench-loading skeleton" />,
});

export function HangarBench({
  items,
  selected,
  change,
  children,
  compact = false,
}: {
  items: DroneBuild[];
  selected: DroneBuild;
  change: (build: DroneBuild) => void;
  children: ReactNode;
  compact?: boolean;
}) {
  const tr = useTranslations(),
    label = useLabel();
  const item = describeAircraft(selected);
  const p = selected.profile;
  const index = items.indexOf(selected);
  const list = useRef<HTMLDivElement>(null);
  const neighbors = useMemo(() => {
    if (index < 0 || items.length < 2) return [];
    const result = [items[(index + items.length - 1) % items.length].profile];
    if (items.length > 2) result.push(items[(index + 1) % items.length].profile);
    return result;
  }, [items, index]);
  useEffect(() => {
    const strip = list.current;
    const active = strip?.querySelectorAll("button")[index];
    if (!strip || !active) return;
    // Keep the selected thumbnail visible when rotating the phone or
    // opening a deep link. Only scroll the strip, never the surrounding page.
    const reveal = () => {
      const start = active.offsetLeft - 4;
      const end = active.offsetLeft + active.offsetWidth + 4;
      if (start < strip.scrollLeft) strip.scrollLeft = start;
      else if (end > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = end - strip.clientWidth;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [index, items.length]);
  function select(i: number, focus = false) {
    const next = (i + items.length) % items.length;
    change(items[next]);
    const button = list.current?.querySelectorAll("button")[next];
    if (focus) button?.focus({ preventScroll: true });
  }
  return (
    <div className={"hangar-bench" + (compact ? " compact" : "")}>
      <div className="bench-top">
        <div className="bench-model">
          <Preview
            profile={p}
            tilt={selected.camera.tilt}
            neighbors={neighbors}
            fallback={<AircraftImage item={item} />}
          />
        </div>
        <section className="bench-specs">
          <div>
            <span>
              {item.brand} · {label(item.use)}
            </span>
            <h2 aria-live="polite">{p.name}</h2>
          </div>
          <dl>
            <div>
              <dt>
                <Weight />
                {tr("allUpMass")}
              </dt>
              <dd>{item.grams} g</dd>
            </div>
            <div>
              <dt>
                <BatteryMedium />
                {tr("battery")}
              </dt>
              <dd>
                {p.battery.cells}S · {p.battery.capacityMah} mAh
              </dd>
            </div>
            <div>
              <dt>
                <Fan />
                {tr("propellers")}
              </dt>
              <dd>{p.parts ? p.parts.diameter + " mm · " + p.parts.blades + " " + tr("blades2") : "—"}</dd>
            </div>
            <div>
              <dt>
                <Gauge />
                {tr("flightMode")}
              </dt>
              <dd>{label(selected.mode)}</dd>
            </div>
          </dl>
          <small>{tr("hangarEstimates")}</small>
          {children}
        </section>
      </div>
      {items.length > 1 && (
        <div className="bench-rail">
          <button type="button" onClick={() => select(index - 1)} aria-label={tr("previousDrone")}>
            <ChevronLeft />
          </button>
          <div
            ref={list}
            role="group"
            aria-label={tr("chooseDrone")}
            className="bench-strip"
            onKeyDown={(event) => {
              const target = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: items.length - 1 }[
                event.key
              ];
              if (target !== undefined) {
                event.preventDefault();
                select(target, true);
              }
            }}
          >
            {items.map((build, i) => (
              <button
                type="button"
                key={build.id}
                aria-pressed={i === index}
                tabIndex={i === index ? 0 : -1}
                onClick={() => select(i)}
              >
                <AircraftImage item={describeAircraft(build)} />
                <span>{build.profile.name}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => select(index + 1)} aria-label={tr("nextDrone")}>
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
