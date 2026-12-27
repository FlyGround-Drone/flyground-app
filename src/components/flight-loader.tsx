"use client";
import { PageSkeleton } from "./page-skeleton";
import { track } from "@/platform/events";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { defaultMap } from "@/modules/catalog/state";
import { loadFlightMap, type FlightMap } from "@/modules/maps/load";
import { prepareChase, visualFor, withVisual } from "@/modules/drones/visual";
import { flightAircraft, flightStart } from "@/platform/flight-input";
import { WorldData } from "@/platform/world-data";
import type { DroneBuild } from "../modules/drones/schema";
import { EXERCISES, type ExerciseId } from "../modules/training/exercises";
const FlightDeck = dynamic(() => import("./flight-deck"), {
  ssr: false,
  loading: FlightLoading,
});
function FlightLoading() {
  const tr = useTranslations();
  return (
    <main id="main" className="loading-screen" role="status">
      <PageSkeleton kind="flight" />
      <h1>{tr("preparingYourFlightDeck")}</h1>
      <p>{tr("gettingYourAircraftReady")}</p>
    </main>
  );
}
export default function FlightLoader({ limited = false }: { limited?: boolean }) {
  const localize = useLabel();
  const tr = useTranslations();
  const [flightMap, setFlightMap] = useState<FlightMap | null>(null),
    [build, setBuild] = useState<DroneBuild>(),
    [exercise, setExercise] = useState<ExerciseId>(),
    [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    let loaded: FlightMap | undefined;
    const params = new URLSearchParams(location.search);
    const training = defaultMap(true);
    void loadFlightMap(
      params.has("exercise") ? (training?.lesson ? training.id : "retired") : params.get("map"),
      abort.signal,
      flightStart(params),
    )
      .then(async (map) => {
        loaded = map;
        if (abort.signal.aborted) {
          map.dispose();
          return;
        }
        const build = await flightAircraft(params, abort.signal);
        if (build.needsReview)
          throw new Error("Review this aircraft in the workshop and save it before flying.");
        // Appearance is optional. Offline pilots can still fly the selected airframe.
        try {
          await prepareChase(
            build.profile,
            build.camera.tilt,
            AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]),
          );
        } catch {
          if (abort.signal.aborted) return;
          withVisual(build.profile, { ...visualFor(build.profile), unavailable: true });
        }
        const exercise = params.get("exercise");
        if (exercise && !EXERCISES.some((e) => e.id === exercise))
          throw new Error("Unknown training exercise.");
        if (abort.signal.aborted) return;
        setBuild(build);
        setExercise(exercise as ExerciseId | undefined);
        setFlightMap(map);
      })
      .catch((error) => {
        if (!abort.signal.aborted) {
          track({ event: "app_error", stage: "loading" });
          setError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      abort.abort();
      loaded?.dispose();
    };
  }, []);
  if (error)
    return (
      <main id="main" className="loading-screen">
        <h1>{tr("thisPlaceCouldNotLoad")}</h1>
        <p role="alert">{localize(error)}</p>
        <Link href="/maps">{tr("returnToYourMapLibrary")}</Link>
      </main>
    );
  if (!flightMap || !build)
    return (
      <main id="main" className="loading-screen" role="status">
        <PageSkeleton kind="flight" />
        <p>{tr("openingYourFlightLocation")}</p>
      </main>
    );
  return (
    <WorldData map={flightMap.manifest}>
      <FlightDeck limited={limited} flightMap={flightMap} initialBuild={build} exercise={exercise} />
    </WorldData>
  );
}
