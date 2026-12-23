import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { LAUNCH_CLEARANCE } from "@/modules/maps/worlds";
import Link from "next/link";
import { Gauge, Zap } from "lucide-react";
import { length } from "@flyground/editor/modules/sim/math";
import { EXERCISES } from "../modules/training/exercises";
import type { FlightSession } from "./use-flight-session";
export function FlightInstruments({ session }: { session: FlightSession }) {
  const localize = useLabel();
  const tr = useTranslations();
  const { exercise, training, pause, snapshot, selectedDrone, sticks } = session;
  const objective = EXERCISES.find((e) => e.id === exercise);
  return (
    <div className="flight-instruments">
      {exercise && (
        <aside className="training-hud" aria-label={tr("trainingObjective")}>
          <b>{localize(objective?.title)}</b>
          <p>{localize(objective?.description)}</p>
          <span role="status">
            {training?.complete
              ? tr("exerciseCompleteProgressSavedLocallyWhenStorage")
              : exercise === "gates" || exercise === "fpv"
                ? tr("gateNumber",{gate:Math.min(3,(training?.gate??0)+1),time:(training?.elapsed??0).toFixed(1)})
                : tr("onTarget",{time:(training?.heldSeconds??0).toFixed(1)})}
          </span>
          <Link href="/training" onClick={() => pause()}>
            {tr("allExercises")}
          </Link>
        </aside>
      )}
      <div className="telemetry">
        <div>
          <Gauge size={17} />
          <span>
            <b data-testid="speed">{length(snapshot?.velocity ?? { x: 0, y: 0, z: 0 }).toFixed(1)}</b> m/s
          </span>
          <small>{tr("speed")}</small>
        </div>
        <div>
          <span className="alt-symbol">↥</span>
          <span>
            <b data-testid="altitude">
              {(
                (snapshot?.position.z ?? session.flightMap.manifest.spawn.z) -
                (session.flightMap.manifest.version === 2 ? session.flightMap.manifest.spawn.z - LAUNCH_CLEARANCE : 0)
              ).toFixed(1)}
            </b>{" "}
            m
          </span>
          <small>{tr("altitude")}</small>
        </div>
        <div>
          <Zap size={17} />
          <span>
            <b>
              {(
                snapshot?.voltage ??
                selectedDrone.battery.cells * (selectedDrone.battery.maxCellVoltage ?? 4.2)
              ).toFixed(1)}
            </b>{" "}
            V
          </span>
          <small>{tr("battery2")}</small>
        </div>
        <div className="telemetry-throttle">
          <span>
            <b data-testid="throttle">{Math.round(sticks.throttle * 100)}%</b>
          </span>
          <small>{tr("throttle2")}</small>
          <meter aria-label={tr("throttle")} min={0} max={1} value={sticks.throttle} />
        </div>
      </div>
    </div>
  );
}
