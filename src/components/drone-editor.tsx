"use client";
import { track } from "@/platform/events";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FlightProfiles } from "./flight-profiles";
import { seriesEntry } from "../modules/drones/series";
import { SiteHeader } from "./site-header";
import { Button } from "@flyground/editor/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@flyground/editor/components/ui/dialog";
import { TuningEditor } from "./tuning-editor";
import { buildSchema, type DroneBuild } from "../modules/drones/schema";
import {
  builtinBuild,
  personalCopy,
  getHangar,
  draftFor,
  writeDraft,
  discardDraft,
  saveDraft,
  visualOf,
  type Draft,
} from "@/modules/drones/storage";
import { type Visual } from "@/modules/drones/visual";
import { AppearanceFields } from "./appearance-fields";
import { useWorkshop, draftOwner, framesForEditor, unavailableAircraft } from "@/platform/workshop";
import { PageSkeleton } from "./page-skeleton";
import type { DroneProfile } from "../modules/sim/contracts";
import { downloadText } from "@flyground/editor/lib/download";

import dynamic from "next/dynamic";
import { aircraft, DRONES } from "../modules/drones/catalog";
import { frames, partsSchema, incompatibility, type Parts } from "../modules/drones/parts";
import { ComponentFields, Bench } from "./aircraft-parts";
const AircraftPreview = dynamic(() => import("./aircraft-preview"), {
  ssr: false,
  loading: function Loading() {
    const tr = useTranslations();
    return <PageSkeleton kind="line" title={tr("preparingAircraft")} />;
  },
});

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = "any",
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: string | number;
}) {
  const localize = useLabel();
  return (
    <label className="field">
      {localize(label)}
      <input
        type="number"
        required
        name={label}
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}
function FrameDiagram({ profile: p }: { profile: DroneProfile }) {
  const tr = useTranslations();
  const scale =
    120 /
    Math.max(
      p.collisionHalfExtents.x,
      p.collisionHalfExtents.y,
      ...p.motors.flatMap((m) => [Math.abs(m.positionFrd.x), Math.abs(m.positionFrd.y)]),
    );
  return (
    <svg
      className="frame-diagram"
      role="img"
      aria-label={tr("aircraftGeometryFromAboveWithMotorPositions")}
      viewBox="-170 -170 340 340"
    >
      <title>{tr("quadXGeometryFrontPointsUp")}</title>
      <rect
        x={-p.collisionHalfExtents.y * scale}
        y={-p.collisionHalfExtents.x * scale}
        width={p.collisionHalfExtents.y * scale * 2}
        height={p.collisionHalfExtents.x * scale * 2}
        rx={8}
        fill="#dfe7d6"
        stroke="#668163"
        strokeDasharray="5 4"
      />
      {p.motors.map((m, i) => (
        <g key={i}>
          <line
            x1={0}
            y1={0}
            x2={m.positionFrd.y * scale}
            y2={-m.positionFrd.x * scale}
            stroke="#486947"
            strokeWidth={5}
          />
          <circle
            cx={m.positionFrd.y * scale}
            cy={-m.positionFrd.x * scale}
            r={Math.min(45, (p.visual?.propRadiusM ?? 0.0635) * scale)}
            fill="#edc3a5"
            fillOpacity={0.65}
            stroke="#bf7047"
          />
          <text
            x={m.positionFrd.y * scale}
            y={-m.positionFrd.x * scale + 4}
            textAnchor="middle"
            fontSize={12}
          >
            {i + 1}
          </text>
        </g>
      ))}
      <circle cx={p.centerOfMassFrd.y * scale} cy={-p.centerOfMassFrd.x * scale} r={6} fill="#263f30" />
      <text x={0} y={-151} textAnchor="middle" fontSize={12}>
        {tr("front")}
      </text>
      <text x={0} y={156} textAnchor="middle" fontSize={10}>
        {tr("dashedCollisionBodyDotCenterOfMass")}
      </text>
    </svg>
  );
}
export default function DroneEditor() {
  const localize = useLabel();
  const tr = useTranslations();
  const router = useRouter(),
    [current, setCurrent] = useState<DroneBuild>(),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [original, setOriginal] = useState<DroneBuild | null>(null);
  const [preview, setPreview] = useState<DroneProfile | null>(null);
  const [baseline, setBaseline] = useState(""),
    [leave, setLeave] = useState<string | null>(null);
  const [visual, setVisual] = useState<Visual>({});
  const [source, setSource] = useState<Draft>();
  const [importing, setImporting] = useState(false);
  const leaving = useRef(false);
  const workshop = useWorkshop({current, source, setSource, setBaseline, setMessage, leaving});
  const { resumed } = workshop;
  const dirty = !!current && (JSON.stringify(current) !== baseline || source?.visual !== visual);
  useEffect(() => {
    if (!dirty || !source || !current || busy) return;
    const store = () => {
      if (!leaving.current)
        void writeDraft({ ...source, build: current, visual }).catch(() =>
          setMessage("Draft storage is unavailable."),
        );
    };
    const timer = setTimeout(store, 350);
    window.addEventListener("pagehide", store);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", store);
    };
  }, [current, visual, source, dirty, busy]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    let disposed = false;
    const params = new URLSearchParams(location.search);
    void getHangar()
      .then(async (fleet) => {
        const id = params.get("id") ?? undefined;
        const record = fleet.rows.find((row) => row.build.id === id && !row.pending?.deleted);
        const resume = params.get("resume");
        const restored = resume ? await draftFor(draftOwner(resume, fleet.owner)) : undefined;
        if (disposed) return;
        if (id?.startsWith("local-") && !record)
          throw new Error(unavailableAircraft);
        const base = restored?.build ?? record?.build ?? builtinBuild(id);
        const duplicate = !record || params.has("duplicate");
        const draft = restored?.build ?? (duplicate ? personalCopy(base) : base);
        if (!id && !restored) draft.profile.name = "";
        const previous = restored?.visual ?? (record ? visualOf(record, fleet.owner) : {});
        const appearance = previous.appearance?.custom || previous.file ? previous : {};
        const expected = restored ? restored.expected : duplicate ? null : record!.tag;
        setSource({ owner: fleet.owner, build: draft, visual: appearance, expected });
        resumed(resume, !!restored);
        setVisual(appearance);
        if (draft.needsReview)
          setMessage(
            "This aircraft was saved with an older flight model. Its physical properties are preserved; flight settings have been reset. Review and save them before flying.",
          );
        setOriginal(draft);
        setPreview(draft.profile);
        setCurrent(draft);
        setBaseline(JSON.stringify(draft));

      })
      .catch((e) => {
        if (!disposed) setMessage((e as Error).message);
      });
    return () => {
      disposed = true;
    };
  }, [resumed]);
  if (!current) {
    return (
      <div className="home-shell">
        <SiteHeader />
        <main id="main" className="library-main">
          {message ? (
            <p role="alert">
              {localize(message)} <Link href="/drones">{tr("backToAircraftLibrary")}</Link>
            </p>
          ) : (
            <PageSkeleton kind="workshop" title={tr("loadingAircraft")} />
          )}
        </main>
      </div>
    );
  }
  const build = current;
  const setBuild = (next: React.SetStateAction<DroneBuild>) =>
    setCurrent((previous) => previous && (typeof next === "function" ? next(previous) : next));
  const p = build.profile,
    parsed = buildSchema.safeParse(build);
  const invalidMessage = parsed.success
    ? ""
    : !p.name.trim()
      ? tr("nameRequired")
      : localize(parsed.error.issues[0].message);
  const entry = seriesEntry(p.parts?.model);
  const profile = (patch: Partial<DroneProfile>) =>
    setBuild((b) => ({
      ...b,
      profile: { ...b.profile, ...patch, confidence: "experimental" } as DroneBuild["profile"],
    }));
  const components = (parts: Parts) => {
    const valid = partsSchema.safeParse(parts);
    if (valid.success && !incompatibility(parts)) {
      const next = { ...aircraft(parts), name: p.name, id: p.id };
      setPreview(next);
      profile(next);
    } else profile({ parts });
  };
  const update = (patch: Partial<DroneBuild>) => setBuild((b) => ({ ...b, ...patch }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!parsed.success) {
      setMessage(parsed.error.issues[0].message);
      return;
    }
    setBusy(true);
    try {
      if (!source) return;
      const result = await saveDraft({
        ...source,
        visual,
        build: {
          ...parsed.data,
          needsReview: false,
          profile: { ...parsed.data.profile, id: build.id, confidence: "experimental" },
        },
      });
      if (!await workshop.saved(result, { ...source, build: current, visual }, build)) return;
      leaving.current = true;
      track({ event: "feature_used", feature: "aircraft_saved" });
      router.push("/drones?selected=" + build.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="home-shell"
      onClickCapture={(event) => {
        const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
        if (workshop.leaveImmediately(link)) return;
        if (dirty && link && !event.ctrlKey && !event.metaKey && link.target !== "_blank") {
          event.preventDefault();
          setLeave(link.pathname + link.search);
        }
      }}
    >
      <SiteHeader />
      {workshop.dialog}
      <main id="main" className="library-main">
        <div className="library-heading">
          <div>
            <h1>{tr("customizeYourAircraft")}</h1>
            <p>{tr("setUpTheAirframeFlightFeelAnd")}</p>
          </div>
        </div>
        {message && (
          <p role="alert" className="form-message">
            {localize(message)}
          </p>
        )}
        <form onSubmit={save} autoComplete="off" className="workshop-grid">
            <div className="workshop-fields">
              <label className="field">
                {tr("aircraftName")}
                <input
                  name="aircraft-name"
                  required
                  maxLength={80}
                  value={p.name}
                  onChange={(e) => profile({ name: e.target.value })}
                />
              </label>
              {p.parts && (
                <label className="field">
                  {tr("baseFrame")}
                  <select
                    value={p.parts.model}
                    onChange={(event) => {
                      const next = DRONES.find((d) => d.parts?.model === event.target.value);
                      if (!next) return;
                      const replacement = builtinBuild(next.id);
                      const nextProfile = {
                        ...replacement.profile,
                        id: build.id,
                        name: p.name,
                        confidence: "experimental" as const,
                      };
                      setBuild({ ...replacement, id: build.id, profile: nextProfile });
                      setPreview(nextProfile);
                    }}
                  >
                    {framesForEditor().map((d) => (
                      <option key={d.id} value={d.parts!.model}>
                        {frames[d.parts!.model].make} · {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <AppearanceFields value={visual} change={setVisual} loading={setImporting} />
              <fieldset>
                <legend>{tr("flightExperience")}</legend>
                <FlightProfiles build={build} change={setBuild} editing />
                <div className="parameter-grid">
                  <NumberField
                    label={tr("cameraFieldOfViewDegrees")}
                    value={build.camera.fov}
                    min={entry ? 25 : 60}
                    max={120}
                    onChange={(v) => update({ camera: { ...build.camera, fov: v } })}
                  />
                  {entry?.lens.min === 0 && entry.lens.max === 0 ? (
                    <p>{tr("fixedCamera")}</p>
                  ) : (
                    <NumberField
                      label={tr("cameraTiltDegrees")}
                      value={build.camera.tilt}
                      min={entry?.lens.min ?? 0}
                      max={entry?.lens.max ?? 45}
                      onChange={(v) => update({ camera: { ...build.camera, tilt: v } })}
                    />
                  )}
                </div>
                {entry?.lens.axes ? (
                  <p className="field-hint">
                    {entry.lens.axes}
                    {tr("axisStabilizationTiltFrom")} {entry.lens.min}
                    {tr("to")} {entry.lens.max}°
                  </p>
                ) : null}
              </fieldset>
              {p.parts ? (
                entry?.speeds.length ? (
                  <details className="expert-settings">
                    <summary>{tr("experimentalComponentChanges")}</summary>
                    <p className="field-hint">{tr("internalComponentsAreEstimatesChangesApplyTo")}</p>
                    <ComponentFields parts={p.parts} change={components} />
                  </details>
                ) : (
                  <ComponentFields parts={p.parts} change={components} />
                )
              ) : (
                <>
                  <fieldset>
                    <legend>{tr("airframeBattery")}</legend>
                    <div className="parameter-grid">
                      <NumberField
                        label={tr("allUpMassG")}
                        value={p.massKg * 1000}
                        min={15}
                        max={5000}
                        onChange={(v) => profile({ massKg: v / 1000 })}
                      />
                      <NumberField
                        label={tr("batteryCells")}
                        value={p.battery.cells}
                        min={1}
                        max={8}
                        step={1}
                        onChange={(v) => profile({ battery: { ...p.battery, cells: v } })}
                      />
                      <NumberField
                        label={tr("batteryCapacityMah")}
                        value={p.battery.capacityMah}
                        min={50}
                        max={10000}
                        onChange={(v) => profile({ battery: { ...p.battery, capacityMah: v } })}
                      />
                    </div>
                    <details className="disclosure">
                      <summary>{tr("batteryBehaviour")}</summary>
                      <div className="parameter-grid">
                        <NumberField
                          label={tr("batteryResistanceOhms")}
                          value={p.battery.resistanceOhm}
                          min={0}
                          max={1}
                          onChange={(v) => profile({ battery: { ...p.battery, resistanceOhm: v } })}
                        />
                        <NumberField
                          label={tr("fullCellVoltageV")}
                          value={p.battery.maxCellVoltage ?? 4.2}
                          min={4.1}
                          max={4.35}
                          onChange={(v) => profile({ battery: { ...p.battery, maxCellVoltage: v } })}
                        />
                        <NumberField
                          label={tr("idleCurrentA")}
                          value={p.battery.idleCurrentA ?? 0.5}
                          min={0}
                          max={5}
                          onChange={(v) => profile({ battery: { ...p.battery, idleCurrentA: v } })}
                        />
                        <NumberField
                          label={tr("currentThrustCoefficient")}
                          value={p.battery.loadCurrentScale ?? 1.8}
                          min={0.1}
                          max={20}
                          onChange={(v) => profile({ battery: { ...p.battery, loadCurrentScale: v } })}
                        />
                      </div>
                    </details>
                  </fieldset>
                  <details className="expert-settings">
                    <summary>{tr("dimensionsMotorGeometryMassDistribution")}</summary>
                    <p className="field-hint">{tr("bodyFrameXForwardYRightZ")}</p>
                    <div className="parameter-grid">
                      {(["x", "y", "z"] as const).map((axis) => (
                        <div key={axis}>
                          <NumberField
                            label={tr("collisionBodyAxis", { axis: axis.toUpperCase() })}
                            value={p.collisionHalfExtents[axis] * 2000}
                            min={16}
                            max={2000}
                            onChange={(v) =>
                              profile({
                                collisionHalfExtents: { ...p.collisionHalfExtents, [axis]: v / 2000 },
                              })
                            }
                          />
                          <NumberField
                            label={tr("centerAxis", { axis: axis.toUpperCase() })}
                            value={p.centerOfMassFrd[axis] * 1000}
                            min={-500}
                            max={500}
                            onChange={(v) =>
                              profile({ centerOfMassFrd: { ...p.centerOfMassFrd, [axis]: v / 1000 } })
                            }
                          />
                          <NumberField
                            label={tr("inertiaAxis", { axis: axis.toUpperCase() })}
                            value={p.inertiaKgM2[axis]}
                            min={0.0000005}
                            max={0.5}
                            onChange={(v) => profile({ inertiaKgM2: { ...p.inertiaKgM2, [axis]: v } })}
                          />
                        </div>
                      ))}
                    </div>
                    {p.motors.map((motor, i) => (
                      <fieldset key={i}>
                        <legend>
                          {tr("motor")} {i + 1} {tr("quadXOrder")}
                        </legend>
                        <div className="parameter-grid">
                          {(["x", "y", "z"] as const).map((axis) => (
                            <NumberField
                              key={axis}
                              label={tr("motorAxis", { index: i + 1, axis: axis.toUpperCase() })}
                              value={motor.positionFrd[axis] * 1000}
                              min={-1000}
                              max={1000}
                              onChange={(v) =>
                                profile({
                                  motors: p.motors.map((m, n) =>
                                    n === i
                                      ? { ...m, positionFrd: { ...m.positionFrd, [axis]: v / 1000 } }
                                      : m,
                                  ),
                                })
                              }
                            />
                          ))}
                        </div>
                      </fieldset>
                    ))}
                  </details>
                  <details className="expert-settings">
                    <summary>{tr("motorsPropellersAerodynamicEstimates")}</summary>
                    <p className="field-hint">{tr("thrustIsPerMotorAtFullVoltage")}</p>
                    <div className="parameter-grid">
                      <NumberField
                        label={tr("maximumThrustPerMotorN")}
                        value={p.maxThrustN}
                        min={0.03}
                        max={50}
                        onChange={(v) => profile({ maxThrustN: v })}
                      />
                      <NumberField
                        label={tr("motorResponseTimeMs")}
                        value={p.motorTimeConstantS * 1000}
                        min={2}
                        max={200}
                        onChange={(v) => profile({ motorTimeConstantS: v / 1000 })}
                      />
                      <NumberField
                        label={tr("thrustCurveQuadraticFraction")}
                        value={p.thrustQuadratic}
                        min={0}
                        max={1}
                        onChange={(v) => profile({ thrustQuadratic: v })}
                      />
                      <NumberField
                        label={tr("reactionTorqueThrustM")}
                        value={p.reactionTorqueM}
                        min={0.001}
                        max={0.1}
                        onChange={(v) => profile({ reactionTorqueM: v })}
                      />
                      <NumberField
                        label={tr("translationalDragCoefficient")}
                        value={p.dragCoefficient}
                        min={0}
                        max={1}
                        onChange={(v) => profile({ dragCoefficient: v })}
                      />
                      <NumberField
                        label={tr("angularDragCoefficient")}
                        value={p.angularDrag}
                        min={0}
                        max={0.1}
                        onChange={(v) => profile({ angularDrag: v })}
                      />
                      <NumberField
                        label={tr("visualPropellerDiameterMm")}
                        value={(p.visual?.propRadiusM ?? 0.0635) * 2000}
                        min={20}
                        max={600}
                        onChange={(v) => profile({ visual: { propRadiusM: v / 2000 } })}
                      />
                    </div>
                  </details>
                </>
              )}
              <details className="expert-settings">
                <summary>{tr("expertFlightSettings")}</summary>
                <TuningEditor value={build.tuning} onChange={(tuning) => update({ tuning })} />
              </details>
              {!parsed.success && <p role="status">{invalidMessage}</p>}
              {workshop.notice}
              <div className="editor-actions">
                <Button type="submit" disabled={busy || importing || !parsed.success}>
                  {busy ? tr("saving") : tr("saveAircraft")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!parsed.success}
                  onClick={() => downloadText("flyground-aircraft.json", JSON.stringify(build, null, 2))}
                >
                  {tr("exportAircraft")}
                </Button>
              </div>
            </div>
            <aside className="workshop-preview">
              <span className="estimate-tag">{tr("experimentalModel")}</span>
              {p.parts && original && preview ? (
                <>
                  <AircraftPreview
                    visual={visual}
                    profile={preview}
                    tilt={Number.isFinite(build.camera.tilt) ? build.camera.tilt : original.camera.tilt}
                    fallback={<FrameDiagram profile={preview} />}
                  />
                  {parsed.success ? (
                    <Bench original={original} build={build} />
                  ) : (
                    <p role="alert">{invalidMessage}</p>
                  )}
                </>
              ) : (
                <>
                  {!parsed.success ? (
                    <p>{tr("enterValidDimensionsToPreviewTheFrame")}</p>
                  ) : p.catalog || visual.file || visual.appearance?.custom ? (
                    <AircraftPreview
                      visual={visual}
                      profile={p}
                      tilt={build.camera.tilt}
                      fallback={<FrameDiagram profile={p} />}
                    />
                  ) : (
                    <FrameDiagram profile={p} />
                  )}
                  <p>{tr("batteryMassIsIncludedInAllUp")}</p>
                </>
              )}
              <p>{tr("savedOnThisDeviceExportACopy")}</p>
              <Link href="/drones">{tr("backToAircraftLibrary")}</Link>
            </aside>
        </form>
      </main>
      <Dialog
        open={leave !== null}
        onOpenChange={(value) => {
          if (!value) setLeave(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("leaveThisDraft")}</DialogTitle>
            <DialogDescription>{tr("yourChangesHaveNotBeenSavedAs")}</DialogDescription>
          </DialogHeader>
          <Button onClick={() => setLeave(null)}>{tr("keepEditing")}</Button>
          <Button
            variant="outline"
            onClick={() => {
              if (leave) {
                leaving.current = true;
                if (source) void discardDraft(source.owner);
                setBaseline(JSON.stringify(build));
                router.push(leave);
              }
            }}
          >
            {tr("discardDraftLeave")}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
