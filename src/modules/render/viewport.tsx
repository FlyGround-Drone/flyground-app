"use client";
import { attachAppearance } from "./appearance";
import { useTranslations } from "next-intl";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import dynamic from "next/dynamic";
import * as THREE from "three";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { useScenery, adaptiveWorld, softwareWorld } from "@/platform/scenery";
import { FrameBudget } from "./quality";
import { disposeScene, makeScene, updateView, setFieldOfView, type FlightFrames } from "./scene";
import type { Settings } from "../input/settings";
import { goggleVideo } from "./goggle-video";
import { progress, type Goggles } from "../osd/video";
import { paintSvg, VideoCanvas } from "../osd/software";
import type { FlightMap } from "@/modules/maps/load";
import type { DroneProfile } from "../sim/contracts";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";
const StudioScene = dynamic(() => import("./studio-scene"), { ssr: false });
const ModelScene = dynamic(() => import("./model-scene"), { ssr: false });
const SparkScene = dynamic(() => import("@flyground/editor/modules/render/spark-scene"), { ssr: false });
export interface RenderStats {
  fps: number;
  p95: number;
  level: number;
  renderer: "WebGL2" | "Software";
}
interface Props {
  goggles?: Goggles | null;
  training?: boolean;
  active?: boolean;
  ready?: boolean;
  cursor?: number;
  frames: RefObject<FlightFrames>;
  onFrame?: (drawn: boolean) => void;
  settings: Settings;
  onStats: (stats: RenderStats) => void;
  onContextLoss: () => void;
  onSlowRenderer?: () => void;
  flightMap: FlightMap;
  profile: DroneProfile;
  diagnostics: boolean;
  onScanStatus: (state: ScanStatus) => void;
  preview?: boolean;
}
const ignoreStatus = () => {};
function displayGeometry(world: ReturnType<typeof makeScene>, hasScan: boolean, diagnostics: boolean) {
  world.terrain.visible = !hasScan || diagnostics;
  world.axes.visible = diagnostics;
  world.terrain.traverse((object) => {
    if (object instanceof THREE.Mesh)
      object.material.wireframe = diagnostics && (hasScan || object instanceof THREE.InstancedMesh);
  });
}
function GpuScene({
  goggles,
  frames,
  onFrame,
  settings,
  onStats,
  flightMap,
  profile,
  diagnostics,
  onScanStatus,
  onSlowRenderer,
  onContextLoss,
  preview,
  active,
  cursor,
  ready: engineReady,
  training,
}: Props) {
  const highDetail = settings.quality === "high";
  const world = useMemo(
      () => makeScene(flightMap.manifest, profile, false, highDetail, settings.tilt),
      [flightMap, profile, highDetail, settings.tilt],
    ),
    budget = useRef(new FrameBudget()),
    lastReport = useRef(0),
    [level, setLevel] = useState(0);
  const { camera, gl, size, invalidate, scene } = useThree();
  const supportsGoggles = goggles !== undefined;
  const video = useMemo(() => supportsGoggles ? goggleVideo(gl) : null, [supportsGoggles, gl]);
  useEffect(() => {
    video?.prepare();
    invalidate();
    return () => video?.dispose();
  }, [video, invalidate]);
  useEffect(() => attachAppearance(world.drone, profile, invalidate), [world, profile, invalidate]);
  const manifest = flightMap.manifest;
  const mode = settings.quality;
  const ready = useRef(!flightMap.scan && !flightMap.model && manifest.version === 1 && !manifest.studio),
    slowSince = useRef(0);
  useEffect(() => {
    invalidate();
  }, [invalidate, settings, engineReady, diagnostics, world, cursor]);
  useEffect(() => {
    budget.current.resetWindow(performance.now());
    slowSince.current = 0;
  }, [active]);
  const scanStatus = useCallback(
    (status: ScanStatus) => {
      if (status.ready && !ready.current) budget.current.resetWindow(performance.now());
      ready.current = status.ready;
      onScanStatus(status);
    },
    [onScanStatus],
  );
  const { queue, autoCeiling, update } = useScenery({
    flightMap, settings, level, frames, drone: world.drone, scanStatus, active, training, diagnostics, onSlowRenderer,
  });
  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => {
      event.preventDefault();
      onContextLoss();
    };
    canvas.addEventListener("webglcontextlost", lost);
    // R3F intentionally loses the context after Canvas unmount. Remove our
    // listener first so disposal cannot overwrite a deliberate fallback reason.
    return () => canvas.removeEventListener("webglcontextlost", lost);
  }, [gl, onContextLoss]);
  useEffect(() => () => disposeScene(world.root), [world]);
  useEffect(() => {
    setFieldOfView(camera as THREE.PerspectiveCamera, settings.fov);
  }, [camera, settings.fov]);
  useEffect(() => {
    displayGeometry(world, !!(flightMap.scan || flightMap.model), diagnostics);
    if (!flightMap.scan && !flightMap.model && flightMap.manifest.version === 1 && !flightMap.manifest.studio)
      onScanStatus({ ready: true, text: "Geometric arena" });
  }, [diagnostics, flightMap, onScanStatus, world]);
  // Positive priority owns the draw for adaptive scenery. Preserve the normal
  // fiber loop for the other locations, scans and archived replays.
  useFrame(
    (_, delta) => {
      let deltaMs = delta * 1000;
      if (queue) {
        if (!ready.current) return;
        deltaMs = queue.begin(gl.getContext() as WebGL2RenderingContext, deltaMs);
        if (!deltaMs) {
          onFrame?.(false);
          if (mode === "auto" && queue.stalled) onSlowRenderer?.();
          else invalidate();
          return;
        }
      }
      if (!preview)
        updateView(
          camera as THREE.PerspectiveCamera,
          world.drone,
          frames.current,
          goggles ? "fpv" : settings.view,
          settings.tilt,
        );
      const f = frames.current;
      update();
      if (!ready.current && manifest.version === 2) return;
      const now = performance.now(),
        b = budget.current;
      const nextLevel = b.record(deltaMs, now, settings.quality, autoCeiling);
      if (now - lastReport.current >= 1000) {
        const pixelCap = Math.sqrt(
          (adaptiveWorld(manifest.id) && nextLevel === 2 ? 3_200_000 : 1_400_000) /
            Math.max(1, size.width * size.height),
        );
        const low = settings.quality === "auto" && b.p95 > 42 ? 0.55 : 0.75;
        const ratio = Math.min(
          [low, 1, 1.5][adaptiveWorld(manifest.id) ? nextLevel : level],
          devicePixelRatio || 1,
          pixelCap,
        );
        if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
        onStats({ fps: b.fps, p95: b.p95, level, renderer: "WebGL2" });
        setLevel(nextLevel);
        lastReport.current = now;
        if (
          (active || manifest.version === 1) &&
          ready.current &&
          settings.quality === "auto" &&
          level === 0 &&
          b.p95 > 65
        ) {
          if (!slowSince.current) slowSince.current = now;
          if (now - slowSince.current >= 4000) onSlowRenderer?.();
        } else slowSince.current = 0;
      }
      if (queue || goggles) {
        gl.render(scene, camera);
        if (goggles) video?.draw(goggles, f.current?.signal ?? 1, now);
        queue?.submitted(gl.getContext() as WebGL2RenderingContext);
      }
      onFrame?.(true);
    },
    queue || goggles ? 1 : 0,
  );
  return (
    <>
      <primitive object={world.root} />
      {manifest.version === 1 && manifest.studio && (
        <StudioScene
          project={manifest.studio}
          library={flightMap.library}
          onStatus={flightMap.scan ? ignoreStatus : scanStatus}
        />
      )}
      {preview && <OrbitControls makeDefault target={[0, 1, 0]} maxDistance={150} />}{" "}
      {flightMap.model && flightMap.manifest.version === 1 && (
        <ModelScene bytes={flightMap.model} map={flightMap.manifest} onStatus={scanStatus} />
      )}
      {flightMap.scan && flightMap.manifest.version === 1 && (
        <SparkScene asset={flightMap.scan} map={flightMap.manifest} level={level} onStatus={scanStatus} />
      )}
    </>
  );
}
function SoftwareScene({
  goggles,
  frames,
  onFrame,
  settings,
  onStats,
  flightMap,
  profile,
  diagnostics,
  onScanStatus,
  preview,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    glasses = useRef(goggles),
    latest = useRef(settings),
    callback = useRef(onStats);
  useEffect(() => {
    latest.current = settings;
    glasses.current = goggles;
    callback.current = onStats;
  }, [settings, onStats, goggles]);
  useEffect(() => {
    if (!host.current) return;
    const element = host.current,
      renderer = new SVGRenderer(),
      scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(90, 1, 0.035, 400);
    const world = makeScene(flightMap.manifest, profile, true, false, latest.current.tilt);
    let dirty = true;
    const detach = attachAppearance(world.drone, profile, () => {
      dirty = true;
    });
    scene.add(world.root);
    const simple =
      flightMap.manifest.version === 2 ? softwareWorld(flightMap.manifest.id, world.terrain) : null;
    scene.background = new THREE.Color("#dce6db");
    world.axes.visible = diagnostics;
    if (preview) {
      camera.position.set(-10, 10, 12);
      camera.lookAt(0, 1, 0);
    }
    onScanStatus({
      ready: true,
      text: flightMap.scan || flightMap.model ? "Software · geometry preview, same physics" : "Simple graphics · same physics",
    });
    renderer.setQuality("low");
    renderer.setPrecision(2);
    element.appendChild(renderer.domElement);
    const canvas = document.createElement("canvas");
    canvas.hidden = true;
    element.appendChild(canvas);
    let video: VideoCanvas | undefined;
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", "Software-rendered flight scene");
    let previous: FlightFrames | undefined,
      previousSettings: Settings | undefined;
    const resize = new ResizeObserver(([entry]) => {
      dirty = true;
      const { width, height } = entry.contentRect;
      renderer.setSize(width, height);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    });
    resize.observe(element);
    let raf = 0,
      last = performance.now(),
      report = 0;
    const budget = new FrameBudget();
    const draw = (now: number) => {
      const settings = latest.current;
      if (
        !dirty &&
        !glasses.current && canvas.hidden &&
        previous === frames.current &&
        previousSettings === settings &&
        now - frames.current.receivedAt > 100
      ) {
        raf = requestAnimationFrame(draw);
        last = now;
        return;
      }
      dirty = false;
      previous = frames.current;
      previousSettings = settings;
      budget.record(now - last, now, "low");
      last = now;
      if (camera.fov !== settings.fov) {
        camera.fov = settings.fov;
        camera.updateProjectionMatrix();
      }
      const g = glasses.current;
      if (!preview) updateView(camera, world.drone, frames.current, g ? "fpv" : settings.view, settings.tilt);
      world.studioTiles?.(world.drone.position.x, -world.drone.position.z);
      if (simple) {
        const { x, y, z } = world.drone.position;
        simple({ x, y: -z, z: y }, Number(world.drone.userData.time) || 0);
      }
      renderer.render(scene, camera);
      onFrame?.(true);
      if (g) {
        video ??= new VideoCanvas(canvas);
        const svg = renderer.domElement as SVGSVGElement;
        video.resize(svg.viewBox.baseVal.width, svg.viewBox.baseVal.height);
        paintSvg(video.source, svg);
        video.draw(g.profile, frames.current.current?.signal ?? 1, now, g.reduced, progress(g.motion, now));
      }
      canvas.hidden = !g;
      renderer.domElement.style.display = g ? "none" : "";
      if (now - report >= 1000) {
        callback.current({ fps: budget.fps, p95: budget.p95, level: 0, renderer: "Software" });
        report = now;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      renderer.domElement.remove();
      canvas.remove();
      detach?.();
      disposeScene(world.root);
    };
  }, [frames, flightMap, profile, diagnostics, onScanStatus, preview, onFrame]);
  return <div className="software-canvas" ref={host} data-testid="software-renderer" />;
}
function Viewport(props: Props) {
  const tr = useTranslations();
  const highPower =
    adaptiveWorld(props.flightMap.manifest.id) && ["auto", "high"].includes(props.settings.quality);
  const powerPreference = highPower ? "high-performance" : "low-power";
  const [capability] = useState(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", {
        powerPreference,
        failIfMajorPerformanceCaveat: true,
      });
      if (!gl) return false;
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const device = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(device) ? "emulated" : "native";
    } catch {
      return false;
    }
  });
  // Sample the frame budget once on entry, then only render a paused scene on demand.
  const [warming, setWarming] = useState(true);
  const {
    onStats,
    settings: { quality },
  } = props;
  const report = useCallback(
    (stats: RenderStats) => {
      onStats(stats);
      if (stats.fps > 0 && (props.flightMap.manifest.version === 2 || quality !== "auto" || stats.p95 <= 65))
        setWarming(false);
    },
    [onStats, quality, props.flightMap.manifest.version],
  );
  const [lost, setLost] = useState(false);
  const [slow, setSlow] = useState(false);
  const { onSlowRenderer, onContextLoss } = props;
  const slowRenderer = useCallback(() => {
    onSlowRenderer?.();
    setSlow(true);
  }, [onSlowRenderer]);
  const contextLost = useCallback(() => {
    onContextLoss();
    setLost(true);
  }, [onContextLoss]);
  // Some browsers accept the performance caveat flag even with a CPU rasterizer.
  // Skip the large texture transfer in Auto. An explicit quality can still try WebGL.
  const emulate = capability === "emulated" && props.flightMap.manifest.version === 2;
  if (!capability || props.settings.software || lost || ((slow || emulate) && quality === "auto"))
    return <SoftwareScene {...props} />;
  return (
    <Canvas
      frameloop={props.active === false && !warming ? "demand" : "always"}
      shadows={props.flightMap.manifest.version === 2 ? { type: THREE.PCFShadowMap } : false}
      dpr={0.75}
      camera={{
        fov: props.settings.fov,
        near: 0.04,
        far: props.flightMap.manifest.version === 2 || props.flightMap.manifest.studio ? 6000 : 600,
        position: [-12, 2, 5],
      }}
      gl={{ antialias: false, alpha: false, powerPreference }}
      onCreated={({ scene }) => {
        scene.background = new THREE.Color("#dce6db");
      }}
      fallback={<p>{tr("detailedGraphicsAreUnavailableChooseSimpleGraphics")}</p>}
    >
      {/* Give each adaptive world quality selection a fresh budget, detail level and GPU queue. */}
      <GpuScene
        key={adaptiveWorld(props.flightMap.manifest.id) ? quality : undefined}
        {...props}
        onStats={report}
        onSlowRenderer={slowRenderer}
        onContextLoss={contextLost}
      />
    </Canvas>
  );
}

export default memo(Viewport);
