"use client";
import { track } from "@/platform/events";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CircleCheck, ChevronRight, Play } from "lucide-react";
import { SiteHeader } from "./site-header";
import { Button } from "@flyground/editor/components/ui/button";
import { defaultDrone, defaultMap } from "@/modules/catalog/state";
import { EXERCISES, type ExerciseId } from "../modules/training/exercises";
import { loadProgress, type Progress } from "../modules/training/storage";

export default function TrainingLibrary() {
  const localize = useLabel();
  const tr = useTranslations();
  const [progress, setProgress] = useState<Progress[]>([]),
    [message, setMessage] = useState("");
  const [selected, setSelected] = useState<ExerciseId>();
  useEffect(() => {
    void loadProgress()
      .then(setProgress)
      .catch(() => setMessage("Local progress could not be read. You can still practice."));
  }, []);
  const finished = new Set(progress.map((p) => p.exercise));
  const lesson =
    EXERCISES.find((e) => e.id === selected) ?? EXERCISES.find((e) => !finished.has(e.id)) ?? EXERCISES[0];
  const manual = "/fly?exercise=" + lesson.id + "&drone=" + defaultDrone()?.id;
  return (
    <div className="home-shell">
      <SiteHeader />
      <main id="main" className="library-main">
        <div className="library-heading">
          <div>
            <h1>{tr("learnToFly")}</h1>
            <p>{tr("practiceAtTheStadium")}</p>
          </div>
          <div className="course-progress">
            {finished.size} {tr("of")} {EXERCISES.length} {tr("complete")}
            <progress aria-label={tr("courseProgress")} value={finished.size} max={EXERCISES.length} />
          </div>
        </div>
        {message && <p role="status">{localize(message)}</p>}
        <div className="course">
          <nav aria-label={tr("lessons")}>
            {EXERCISES.map((e) => (
              <button
                key={e.id}
                aria-current={lesson === e ? "step" : undefined}
                onClick={() => setSelected(e.id)}
              >
                {localize(e.title)}
                {finished.has(e.id) ? (
                  <CircleCheck size={18} aria-label={tr("complete2")} />
                ) : (
                  <ChevronRight size={17} />
                )}
              </button>
            ))}
          </nav>
          <article className="lesson" aria-live="polite">
            <h2>{localize(lesson.title).split(" · ")[1]}</h2>
            <p>{localize(lesson.description)}</p>
            {defaultMap(true)?.lesson &&
              defaultDrone() &&
              (lesson.id === "fpv" || defaultDrone(true)?.lesson) && (
                <div className="card-actions">
                  <Button asChild>
                    <Link
                      onClick={() => track({ event: "feature_used", feature: "lesson_selected" })}
                      prefetch={false}
                      href={
                        lesson.id === "fpv"
                          ? manual
                          : "/fly?exercise=" + lesson.id + "&drone=" + defaultDrone(true)?.id
                      }
                    >
                      <Play size={16} />
                      {tr("practice")} {lesson.id === "fpv" ? "FPV" : tr("withAssistance")}
                    </Link>
                  </Button>
                  {lesson.id !== "fpv" && (
                    <Link
                      onClick={() => track({ event: "feature_used", feature: "lesson_selected" })}
                      prefetch={false}
                      className="text-button"
                      href={manual}
                    >
                      {tr("tryManualThrottle")}
                    </Link>
                  )}
                </div>
              )}
            {progress
              .filter((p) => p.exercise === lesson.id)
              .map((p) => (
                <p key={p.assistance}>
                  {tr("completed")}{" "}
                  {p.assistance === "off"
                    ? tr("manual2")
                    : localize(p.assistance) + " " + localize("assistance")}{" "}
                  · {p.bestSeconds.toFixed(1)} s
                </p>
              ))}
          </article>
        </div>
        <details className="disclosure">
          <summary>{tr("howAssistedFlightWorks")}</summary>
          <p>{tr("armAtZeroThrottleAndRaiseIt")}</p>
          <p>{tr("resetRestartsTheExercisePauseStopsThe")}</p>
        </details>
      </main>
    </div>
  );
}
