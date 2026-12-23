"use client";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { RectangleGoggles, ScanEye } from "lucide-react";
import { useTimeWarning } from "@/platform/deck";
import { telemetry } from "../modules/osd/telemetry";
import { OsdDisplay } from "./osd-display";
import type { FlightSession } from "./use-flight-session";
import { Button } from "@flyground/editor/components/ui/button";

export function GoggleToggle({ session }: { session: FlightSession }) {
  const t = useTranslations();
  const button = useRef<HTMLButtonElement>(null);
  const wearing = !!session.goggles?.motion.to;
  const hide = wearing && session.settings.source !== "touch";
  useEffect(() => {
    const node = button.current;
    if (!hide || !node) return;
    let timer: number;
    function wake() {
      node!.removeAttribute("data-idle");
      clearTimeout(timer);
      timer = window.setTimeout(() => node!.setAttribute("data-idle", ""), 2500);
    }
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      clearTimeout(timer);
      node.removeAttribute("data-idle");
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, [hide]);
  const label = t(wearing ? "osdRemove" : "osdWear");
  return (
    <Button
      ref={button}
      className="goggle-toggle"
      size="icon"
      variant="outline"
      aria-label={label}
      title={label}
      onClick={(e) => {
        if (e.detail) e.currentTarget.blur();
        session.toggleGoggles();
      }}
    >
      {wearing ? <ScanEye /> : <RectangleGoggles />}
    </Button>
  );
}

export function FlightOsd({ session, mode }: { session: FlightSession; mode: string }) {
  const t = useTranslations();
  const {
    goggles,
    selectedDrone: { battery },
    activeSpawn,
    snapshot,
    sticks,
    recording,
    settings,
  } = session;
  const timeWarning = useTimeWarning(session);
  if (!goggles || !snapshot || goggles.motion.duration) return null;
  const values = telemetry(snapshot, activeSpawn, battery.cells, battery.capacityMah, sticks.throttle);
  const signal = values.signal ?? 1;
  const urgent =
    signal < 1 / 6
      ? t("signalCritical")
      : timeWarning;
  const warning =
    urgent ||
    (!values.armed
      ? t("disarmed")
      : values.battery <= 20
        ? t("osdBatteryLow")
        : signal < 0.5
          ? t("weakSignal")
          : "");
  return (
    <>
      <OsdDisplay
        profile={goggles.profile}
        touch={settings.source === "touch"}
        values={{ ...values, mode, recording, warning }}
      />
      {urgent && !goggles.profile.items.some((i) => i.kind === "warnings") && (
        <div role="alert" className="osd-critical">
          {urgent}
        </div>
      )}
    </>
  );
}
