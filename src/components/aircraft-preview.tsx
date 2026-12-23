"use client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { aircraft } from "../modules/render/aircraft";
import { disposeScene } from "../modules/render/scene";
import { productLight } from "../modules/render/product-light";
import { workshop } from "../modules/render/hangar";
import { loadModel } from "@flyground/editor/modules/render/load-model";
import { fittedModel } from "../modules/render/appearance";
import { modelBytes, visualFor, type Visual } from "@/modules/drones/visual";
import type { DroneProfile } from "../modules/sim/contracts";

const views = { Perspective: [1, 0.74, 0.77], Front: [1, 0.1, 0], Side: [0, 0.1, 1], Top: [0.00001, 1, 0] };
const previewMinDistance = 1.6;
type View = keyof typeof views;
function stage(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(33, 1, 0.02, 36);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.maxDistance = 8;
  const overviewTarget = new T.Vector3(0, 0.06, 0);
  const center = new T.Vector3();
  let overviewDistance = 0;
  let selectedId: string | undefined;
  const releaseLight = productLight(renderer, scene);
  const mount = new T.Group();
  scene.add(mount);
  let hangar: ReturnType<typeof workshop> | undefined;
  let cleanup: (() => void) | undefined;
  let pending: number | undefined;
  const draw = () => {
    // Scene replacement, resize and OrbitControls can invalidate the same frame.
    if (pending !== undefined || document.hidden) return;
    pending = requestAnimationFrame(() => {
      pending = undefined;
      if (hangar) {
        // Keep the grid fixed in the overview and orbit the aircraft up close.
        // Translate both points together to preserve the pilot's viewing angle.
        const distance = controls.getDistance();
        const blend = T.MathUtils.smoothstep(distance, overviewDistance / 2, overviewDistance);
        camera.position.sub(controls.target);
        controls.target.lerpVectors(center, overviewTarget, blend);
        camera.position.add(controls.target);
      }
      renderer.render(scene, camera);
    });
  };
  function orient(view: View) {
    const [x, y, z] = views[view];
    const distance = hangar ? 4.35 : view === "Perspective" ? 3.44 : 3.98;
    // Keep the rear benches in frame when the viewer narrows beside the specs.
    const overview = hangar && view === "Perspective";
    camera.zoom = overview ? Math.min(1, camera.aspect / 1.6) : 1;
    camera.updateProjectionMatrix();
    camera.position
      .set(x, y, z)
      .normalize()
      .multiplyScalar(overview ? distance : Math.max(distance, 4.7 / camera.aspect));
    controls.target.copy(overviewTarget);
    controls.update();
    overviewDistance = controls.getDistance();
    draw();
  }
  let width = 0, height = 0;
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    const ratio = Math.min(1.7, window.devicePixelRatio);
    if (!w || !h || (w === width && h === height && renderer.getPixelRatio() === ratio)) return;
    width = w;
    height = h;
    renderer.setDrawingBufferSize(w, h, ratio);
    camera.aspect = w / h;
    orient("Perspective");
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  controls.addEventListener("change", draw);
  document.addEventListener("visibilitychange", draw);
  function show(root: T.Group, release: () => void) {
    cleanup?.();
    const placement = hangar?.place(root);
    if (placement) {
      center.copy(placement.center);
      // Allow closer inspection of small frames while leaving space for the view buttons.
      controls.minDistance = Math.min(previewMinDistance, placement.span * 2.25);
      controls.update();
    } else controls.minDistance = previewMinDistance;
    mount.clear().add(root);
    cleanup = release;
    draw();
  }
  function removeWorkshop() {
    if (!hangar) return;
    scene.remove(hangar.room);
    disposeScene(hangar.room);
    hangar = undefined;
  }
  return {
    orient,
    update(profile: DroneProfile, tilt: number, neighbors?: DroneProfile[]) {
      removeWorkshop();
      if (neighbors) {
        hangar = workshop(neighbors);
        scene.add(hangar.room);
        // A close-up of a micro drone can put the camera inside a larger replacement.
        if (selectedId !== profile.id && controls.getDistance() < overviewDistance) {
          camera.position.sub(controls.target).setLength(overviewDistance).add(controls.target);
        }
      }
      selectedId = profile.id;
      controls.zoomSpeed = neighbors ? 2 : 1;
      controls.maxPolarAngle = neighbors ? Math.PI * 0.49 : Math.PI;
      scene.background = neighbors ? new T.Color("#243940") : null;
      scene.fog = neighbors ? new T.Fog("#293942", 5.2, 13) : null;
      mount.scale.setScalar(neighbors ? 1 : 1 / profile.collisionHalfExtents.y);
      const root = aircraft(profile, true, tilt);
      show(root, () => disposeScene(root));
      resize();
    },
    show,
    dispose() {
      if (pending !== undefined) cancelAnimationFrame(pending);
      observer.disconnect();
      document.removeEventListener("visibilitychange", draw);
      controls.removeEventListener("change", draw);
      controls.dispose();
      cleanup?.();
      removeWorkshop();
      releaseLight();
      renderer.dispose();
    },
  };
}
export default function AircraftPreview({
  profile,
  tilt,
  visual = visualFor(profile),
  neighbors,
  fallback,
  children,
}: {
  profile: DroneProfile;
  tilt: number;
  visual?: Visual;
  neighbors?: DroneProfile[];
  fallback: ReactNode;
  children?: ReactNode;
}) {
  const tr = useTranslations();
  const ref = useRef<HTMLCanvasElement>(null),
    studio = useRef<ReturnType<typeof stage> | null>(null);
  const [failed, setFailed] = useState(false);
  const [warning, setWarning] = useState(false);
  useEffect(() => {
    if (!ref.current || failed) return;
    const canvas = ref.current,
      lost = () => setFailed(true);
    canvas.addEventListener("webglcontextlost", lost);
    try {
      studio.current = stage(canvas);
    } catch {
      queueMicrotask(lost);
    }
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      studio.current?.dispose();
      studio.current = null;
    };
  }, [failed]);
  const source = visual?.file ?? visual?.appearance?.importId ?? profile.catalog?.model.sha256;
  const alignment = visual?.alignment ?? visual?.appearance;
  const resourceId = visual?.resourceId;
  useEffect(() => {
    const current = studio.current;
    if (!current) return;
    const abort = new AbortController();
    const { signal } = abort;
    current.update(profile, tilt, neighbors);
    const timer = setTimeout(async () => {
      setWarning(false);
      try {
        const bytes = await modelBytes(profile, tilt, signal, visual);
        if (!bytes || signal.aborted) return;
        // Native exports already use the simulator origin. Fit external GLBs to the physical profile.
        const model = source ? await fittedModel(bytes, profile, alignment) : await loadModel(bytes);
        if (signal.aborted) model.dispose();
        else current.show("root" in model ? model.root : model.scene, model.dispose);
      } catch {
        if (!signal.aborted && source) setWarning(true);
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [profile, tilt, neighbors, source, alignment, resourceId, visual]);
  if (failed) return <>{fallback}</>;
  return (
    <div className="model-viewer">
      <canvas ref={ref} aria-label={tr("picture3d", { name: profile.name })} />
      <div role="group" aria-label={tr("aircraftView")}>
        {(Object.keys(views) as View[]).map((v) => (
          <button type="button" key={v} onClick={() => studio.current?.orient(v)}>
            {tr(
              ({ Perspective: "perspective", Front: "viewFront", Side: "viewSide", Top: "viewTop" } as const)[
                v
              ],
            )}
          </button>
        ))}
      </div>
      <small role={warning ? "status" : undefined}>
        {warning ? tr("appearanceUnavailable") : tr("dragToRotateScrollOrPinchTo")}
      </small>
      {children}
    </div>
  );
}
