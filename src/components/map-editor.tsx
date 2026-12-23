"use client";
import { track, alignmentHint } from "@/platform/events";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Plus, Save, Trash2 } from "lucide-react";
import { SiteHeader } from "./site-header";
import { Button } from "@flyground/editor/components/ui/button";
import type { ArenaBox, MapManifest, Vec3 } from "../modules/sim/contracts";
import { IDENTITY_TRANSFORM } from "@flyground/editor/modules/maps/geometry";
import { MAX_SCAN_BYTES, validateMap, validateSplatBytes } from "@flyground/editor/modules/maps/schema";
import { validateMapFile, fileLimits } from "@flyground/editor/modules/maps/assets";
import { listLocalMaps, saveLocalMap, mapBytes, type LocalMap } from "../modules/maps/storage";
import type { FlightMap } from "@/modules/maps/load";
const MapPreview = dynamic(() => import("./map-preview"), {
  ssr: false,
  loading: function Loading() {
    const tr = useTranslations();
    return (
      <div className="map-preview loading-screen" role="status">
        {tr("loadingTheLocalPreview")}
      </div>
    );
  },
});
export const emptyMap = (model = false): MapManifest => ({
  version: 1,
  id: "local-draft",
  name: "My practice place",
  license: "Private use",
  author: "",
  units: "metres",
  frame: "ENU",
  spawn: { x: 0, y: 0, z: 0.15 },
  boxes: [],
  transform: { ...structuredClone(IDENTITY_TRANSFORM), rotation: { x: model ? 90 : 0, y: 0, z: 0 } },
  ground: { height: 0, halfSize: 15 },
  coverage:
    "Manually aligned local scan. Check collision coverage before flying; unmodeled areas have no collision.",
});
function VectorFields({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Vec3;
  onChange: (v: Vec3) => void;
}) {
  const localize = useLabel();
  return (
    <fieldset className="vector-fields">
      <legend>{localize(label)}</legend>
      {(["x", "y", "z"] as const).map((axis) => (
        <label key={axis}>
          {axis.toUpperCase()}
          <input
            type="number"
            step="any"
            value={value[axis]}
            onChange={(e) => onChange({ ...value, [axis]: e.currentTarget.valueAsNumber })}
          />
        </label>
      ))}
    </fieldset>
  );
}
export default function MapEditor({
  draft,
  initialId,
  onContinue,
}: { initialId?: string; draft?: LocalMap; onContinue?: (map: LocalMap) => void } = {}) {
  const [model, setModel] = useState<ArrayBuffer>(),
    [audio, setAudio] = useState<Blob | undefined>(draft?.audio),
    [cover, setCover] = useState<Blob | undefined>(draft?.cover);
  const poster = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!cover) return;
    const url = URL.createObjectURL(cover);
    if (poster.current) poster.current.style.backgroundImage = "url(" + url + ")";
    return () => URL.revokeObjectURL(url);
  }, [cover]);
  const localize = useLabel();
  const tr = useTranslations();
  const router = useRouter(),
    [map, setMap] = useState(() => draft?.manifest ?? { ...emptyMap(), name: tr("myPracticePlace") }),
    [scan, setScan] = useState<Blob | null>(null),
    [filename, setFilename] = useState(""),
    [url, setUrl] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("Choose a reconstructed scan to begin."),
    [showCollisions, setShowCollisions] = useState(true),
    [checked, setChecked] = useState(false),
    [scanDistance, setScanDistance] = useState(1),
    [realDistance, setRealDistance] = useState(1);
  const requests = useRef({ generation: 0, disposed: false });
  const selectScan = useCallback((blob: Blob) => {
    setScan(blob);
    setUrl(URL.createObjectURL(blob));
  }, []);
  useEffect(() => {
    const id = draft?.id ?? initialId;
    const request = requests.current;
    request.disposed = false;
    let disposed = false;
    if (id)
      void (draft ? Promise.resolve([draft]) : listLocalMaps())
        .then(async (rows) => {
          if (disposed) return;
          const row = rows.find((r) => r.id === id);
          if (!row) throw new Error("This map is no longer in local storage.");
          if (row.model) {
            const bytes = await row.scan.arrayBuffer();
            validateMapFile("model", bytes);
            if (disposed) return;
            setModel(bytes);
          }
          setAudio(row.audio);
          setCover(row.cover);
          setMap(row.manifest);
          selectScan(row.scan);
          setFilename(row.filename);
          setRealDistance(row.manifest.transform?.scale ?? 1);
          setMessage(
            draft
              ? alignmentHint
              : "Editing a saved local map. Review alignment before saving.",
          );
        })
        .catch((e) => {
          if (!disposed) setError(String(e));
        });
    return () => {
      disposed = true;
      request.disposed = true;
      request.generation++;
    };
  }, [selectScan, draft, initialId]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const flightMap = useMemo<FlightMap>(
    () => ({
      manifest: map,
      model,
      scan: url && !model ? { previewUrl: url, local: true } : undefined,
      dispose: () => {},
    }),
    [map, url, model],
  );
  const valid = useMemo(() => {
    try {
      return validateMap(map);
    } catch {
      return null;
    }
  }, [map]);
  const change = (next: MapManifest) => {
    setMap(next);
    setChecked(false);
  };
  async function readScan(file?: File) {
    if (!file) return;
    const current = ++requests.current.generation;
    setBusy(true);
    setError("");
    try {
      const glb = file.name.toLowerCase().endsWith(".glb");
      if ((!glb && !file.name.toLowerCase().endsWith(".splat")) || file.size > MAX_SCAN_BYTES)
        throw new Error(tr("modelLimit"));
      const bytes = await file.arrayBuffer();
      if (glb) validateMapFile("model", bytes);
      const count = glb ? 0 : validateSplatBytes(bytes);
      if (current !== requests.current.generation || requests.current.disposed) return;
      if (Boolean(model) !== glb) {
        // A single orientation maps both the visual and the source collision mesh into ENU.
        const frame = map.transform ?? IDENTITY_TRANSFORM;
        change({ ...map, transform: { ...frame, rotation: { ...frame.rotation, x: glb ? 90 : 0 } } });
      }
      setModel(glb ? bytes : undefined);
      selectScan(file);
      setFilename(file.name);
      setChecked(false);
      setMessage(
        glb ? tr("fileModel") : `Scan loaded on this device (${count.toLocaleString("en")} points).`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (current === requests.current.generation && !requests.current.disposed) setBusy(false);
    }
  }
  async function readCollision(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const { readCollisionFile, softwarePreview } = await import("@flyground/editor/modules/maps/import");
      const mesh = await readCollisionFile(file),
        softwareMesh = await softwarePreview(mesh);
      change({ ...map, mesh, softwareMesh });
      setMessage(
        `Collision surface loaded (${mesh.indices.length / 3} triangles). The preview shows a simplified view.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Collision file is invalid.");
    } finally {
      setBusy(false);
    }
  }
  async function optional(kind: "audio" | "cover", file?: File) {
    const select = kind === "audio" ? setAudio : setCover;
    if (!file) {
      select(undefined);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (file.size > fileLimits[kind]) throw new Error(tr("fileLimit"));
      validateMapFile(kind, await file.arrayBuffer());
      select(file);
    } catch {
      select(undefined);
      setError(tr(kind === "audio" ? "ambientHint" : "coverHint"));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!scan || !valid || !checked) return;
    setBusy(true);
    setError("");
    try {
      const id = map.id === "local-draft" ? `local-${crypto.randomUUID()}` : map.id;
      const entry = {
        id,
        manifest: { ...valid, id },
        scan,
        filename,
        model: !!model,
        audio,
        cover,
        savedAt: new Date().toISOString(),
      };
      if (mapBytes(entry) > MAX_SCAN_BYTES) throw new Error(tr("totalMapLimit"));
      if (onContinue) {
        onContinue(entry);
        return;
      }
      await saveLocalMap(entry);
      track({ event: "feature_used", feature: "map_saved" });
      router.push("/maps");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "The browser could not save this map. Check free storage and permissions.",
      );
      setBusy(false);
    }
  }
  const transform = map.transform ?? IDENTITY_TRANSFORM;
  const scale = (units: number, metres: number) => {
    setScanDistance(units);
    setRealDistance(metres);
    change({ ...map, transform: { ...transform, scale: metres / units } });
  };
  const updateBox = (id: string, value: Partial<ArenaBox>) =>
    change({ ...map, boxes: map.boxes.map((b) => (b.id === id ? { ...b, ...value } : b)) });
  const editor = (
    <div className="import-layout">
      <form
        className="import-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className="import-section">
          <h2>
            <span>01</span>
            {tr("yourFiles")}
          </h2>
          <p className="field-hint">{tr("scanSplatUpTo400000Splats")}</p>
          <label className="file-field">
            <FileUp size={20} />
            <span>{filename || tr("chooseAGaussianScan")}</span>
            <input
              type="file"
              aria-label={tr("gaussianScan")}
              accept=".splat,.glb"
              disabled={busy}
              onChange={(e) => void readScan(e.target.files?.[0])}
            />
          </label>
          <label className="field">
            {tr("collisionMeshSameSourceCoordinates")}
            <input
              type="file"
              accept=".obj,.json"
              disabled={busy}
              onChange={(e) => void readCollision(e.target.files?.[0])}
            />
          </label>
          {map.mesh && (
            <button
              type="button"
              className="text-button"
              onClick={() => change({ ...map, mesh: undefined, softwareMesh: undefined })}
            >
              {tr("removeCollisionMesh")}
            </button>
          )}
          <p className="field-hint">{tr("noMeshYetAddAGroundPlane")}</p>
          <label className="field">
            {tr("placeName")}
            <input
              autoComplete="off"
              maxLength={100}
              value={map.name}
              onChange={(e) => change({ ...map, name: e.target.value })}
              required
            />
          </label>
          {!onContinue && (
            <div className="field-pair">
              <label className="field">
                {tr("author")}
                <input
                  maxLength={100}
                  value={map.author ?? ""}
                  onChange={(e) => change({ ...map, author: e.target.value })}
                />
              </label>
              <label className="field">
                {tr("usageLicense")}
                <select value={map.license} onChange={(e) => change({ ...map, license: e.target.value })}>
                  <option value="Private use">{tr("privateUse")}</option>
                  <option value="CC0-1.0">{tr("cc010")}</option>
                  <option value="CC-BY-4.0">{tr("ccBy40")}</option>
                  <option value="All rights reserved">{tr("allRightsReserved")}</option>
                </select>
              </label>
            </div>
          )}
        </section>
        <section className="import-section">
          <h2>{tr("coverAndSound")}</h2>
          <label className="field">
            {tr("coverHint")}
            <input
              type="file"
              accept=".webp"
              disabled={busy}
              onChange={(e) => void optional("cover", e.target.files?.[0])}
            />
          </label>
          {cover && (
            <div className="cover-choice" ref={poster}>
              <Button type="button" variant="secondary" onClick={() => setCover(undefined)}>
                {tr("removeCover")}
              </Button>
            </div>
          )}
          <label className="field">
            {tr("ambientHint")}
            <input
              type="file"
              accept=".wav"
              disabled={busy}
              onChange={(e) => void optional("audio", e.target.files?.[0])}
            />
          </label>
          {audio && (
            <Button type="button" variant="ghost" onClick={() => setAudio(undefined)}>
              {tr("removeSound")}
            </Button>
          )}
        </section>
        <section className="import-section">
          <h2>
            <span>02</span>
            {tr("orientationRealScale")}
          </h2>
          <label className="field">
            {tr("sourceUpAxis")}
            <select
              aria-label={tr("sourceUpAxis")}
              value={transform.rotation.x === 90 ? "y" : "z"}
              onChange={(e) =>
                change({
                  ...map,
                  transform: {
                    ...transform,
                    rotation: { ...transform.rotation, x: e.target.value === "y" ? 90 : 0 },
                  },
                })
              }
            >
              <option value="z">{tr("zUp")}</option>
              <option value="y">{tr("yUp")}</option>
            </select>
          </label>
          <VectorFields
            label={tr("fineRotationDegreesXyz")}
            value={transform.rotation}
            onChange={(rotation) => change({ ...map, transform: { ...transform, rotation } })}
          />
          <div className="field-pair">
            <label className="field">
              {tr("knownDistanceInScanUnits")}
              <input
                type="number"
                min="0.001"
                step="any"
                value={scanDistance}
                onChange={(e) => scale(e.currentTarget.valueAsNumber, realDistance)}
              />
            </label>
            <label className="field">
              {tr("realDistanceMetres")}
              <input
                type="number"
                min="0.001"
                step="any"
                value={realDistance}
                onChange={(e) => scale(scanDistance, e.currentTarget.valueAsNumber)}
              />
            </label>
          </div>
          <p className="field-hint">
            {tr("useADistanceMeasuredOnSiteBetween")}{" "}
            {Number.isFinite(transform.scale) ? transform.scale.toFixed(4) : tr("invalid")}{" "}
            {tr("mPerSourceUnit")}
          </p>
          <VectorFields
            label={tr("moveScanCollisionsMetresEnu")}
            value={transform.offset}
            onChange={(offset) => change({ ...map, transform: { ...transform, offset } })}
          />
        </section>
        <section className="import-section">
          <h2>
            <span>03</span>
            {tr("groundObstaclesLaunch")}
          </h2>
          <label className="check-field">
            <input
              type="checkbox"
              checked={!!map.ground}
              onChange={(e) =>
                change({ ...map, ground: e.target.checked ? { height: 0, halfSize: 15 } : undefined })
              }
            />
            {tr("addAFlatGroundPlane")}
          </label>
          {map.ground && (
            <div className="field-pair">
              <label className="field">
                {tr("groundHeightM")}
                <input
                  type="number"
                  step="any"
                  value={map.ground.height}
                  onChange={(e) =>
                    change({ ...map, ground: { ...map.ground!, height: e.currentTarget.valueAsNumber } })
                  }
                />
              </label>
              <label className="field">
                {tr("groundHalfWidthM")}
                <input
                  type="number"
                  min="1"
                  max="250"
                  step="any"
                  value={map.ground.halfSize}
                  onChange={(e) =>
                    change({ ...map, ground: { ...map.ground!, halfSize: e.currentTarget.valueAsNumber } })
                  }
                />
              </label>
            </div>
          )}
          <VectorFields
            label={tr("launchPointMetresEnu")}
            value={map.spawn}
            onChange={(spawn) => change({ ...map, spawn })}
          />
          <p className="field-hint">{tr("xEastYNorthZUpPlace")}</p>
          {map.boxes.map((box, index) => (
            <details key={box.id} className="box-editor">
              <summary>
                {tr("collisionBox")} {index + 1}
              </summary>
              <VectorFields
                label={tr("sourcePosition")}
                value={box.position}
                onChange={(position) => updateBox(box.id, { position })}
              />
              <VectorFields
                label={tr("sourceHalfSize")}
                value={box.half}
                onChange={(half) => updateBox(box.id, { half })}
              />
              <button
                type="button"
                className="text-button"
                onClick={() => change({ ...map, boxes: map.boxes.filter((b) => b.id !== box.id) })}
              >
                <Trash2 size={14} />
                {tr("removeBox")}
              </button>
            </details>
          ))}
          <Button
            type="button"
            variant="outline"
            disabled={map.boxes.length >= 128}
            onClick={() =>
              change({
                ...map,
                boxes: [
                  ...map.boxes,
                  {
                    id: `box-${crypto.randomUUID()}`,
                    position: { x: 2, y: 0, z: 1 },
                    half: { x: 0.5, y: 0.5, z: 1 },
                    color: "#ee875b",
                    collision: true,
                  },
                ],
              })
            }
          >
            <Plus size={16} />
            {tr("addCollisionBox")}
          </Button>
        </section>
        <label className="check-field">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          {tr("iCheckedTheScaleLaunchPointAnd")}
        </label>
        {error && (
          <p role="alert" className="form-error">
            {localize(error)}
          </p>
        )}
        {!valid && (
          <p role="alert" className="form-error">
            {tr("checkFiniteDimensionsPositiveScaleAndComplete")}
          </p>
        )}
        <Button type="submit" size="lg" disabled={busy || !scan || !valid || !checked}>
          <Save size={17} />
          {busy ? tr("processingLocally") : onContinue ? tr("nextStep") : tr("saveToThisBrowser")}
        </Button>
      </form>
      <aside className="import-preview">
        <div className="preview-toolbar">
          <span className="eyebrow">{tr("alignmentPreview")}</span>
          <label className="check-field">
            <input
              type="checkbox"
              checked={showCollisions}
              onChange={(e) => setShowCollisions(e.target.checked)}
            />
            {tr("collisions")}
          </label>
        </div>
        {valid ? (
          <MapPreview flightMap={flightMap} diagnostics={showCollisions} />
        ) : (
          <div className="map-preview loading-screen">{tr("correctTheAlignmentValuesToRestoreThe")}</div>
        )}
        <p role="status" className="import-status">
          {localize(message)}
        </p>
        <div className="local-banner">
          <p>{tr("checkWallsThinObjectsAndUncapturedAreas")}</p>
        </div>
      </aside>
    </div>
  );
  if (onContinue) return editor;
  return (
    <div className="home-shell">
      <SiteHeader />
      <main id="main" className="library-main">
        <Link className="text-button" href="/maps">
          {tr("backToMaps")}
        </Link>
        <div className="library-heading">
          <div>
            <h1>{tr("importAPlace")}</h1>
            <p>{tr("aScanSuppliesTheViewYouSupply")}</p>
          </div>
        </div>
        {editor}
      </main>
    </div>
  );
}
