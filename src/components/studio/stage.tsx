import { Canvas, useThree, useFrame } from "@react-three/fiber";

import { useEffect, useRef, useState, useMemo, useCallback, lazy, Suspense } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { Vec3 } from "@/modules/maps/contracts";
import { resolveMapGeometry } from "@/modules/maps/geometry";
import { baseTiles, dispose, land, light, objects, palette, type Palette } from "@/modules/studio/scene";
import { parts, pointAt, type Marker, type Stroke, direction } from "@/modules/studio/project";
import { resizeFrame, selectionHandle, type Delta } from "@/modules/studio/transforms";
import type { Draft } from "@/modules/studio/drafts";
import { useWords } from "./words";
import { markers } from "./route";
import { Plan } from "./plan";
const Spark = lazy(() => import("@/modules/render/spark-scene"));
type Mode = "move" | "rotate" | "resize";
export type StageProps = {
  d: Draft;
  ids: string[];
  mode: Mode;
  snap: number;
  diagnostic: boolean;
  top: boolean;
  focus: { at: Vec3; zoom: number };
  brush?: Omit<Stroke, "points" | "level">;
  painting: (stroke: Stroke) => void;
  hit: (v: Vec3, id?: string, multi?: boolean) => void;
  selectMarker: (m: Marker) => void;
  change: (delta: Delta) => void;
  fail: () => void;
};
const vec = (v: Vec3) => new T.Vector3(v.x, v.y, v.z);
const point = (v: T.Vector3) => pointAt(v.x, v.y, v.z);
function Workbench(props: StageProps) {
  const { d, ids, top, focus, mode, snap, diagnostic, brush } = props,
    p = d.manifest.studio,
    c = p.course;
  const { gl, scene, camera, invalidate } = useThree();
  const [lib, setLib] = useState<Palette>(),
    [asset, preview] = useState<{ previewUrl: string; local: true }>();
  const live = useRef(props);
  const root = useMemo(() => {
    const g = new T.Group();
    g.rotation.x = -Math.PI / 2;
    return g;
  }, []);
  const orbit = useRef<OrbitControls | null>(null);
  const dragging = useRef(false);
  useEffect(() => {
    live.current = props;
  }, [props]);
  useEffect(() => {
    let stop = false,
      loaded: Palette | undefined;
    palette(d.assets)
      .then((l) => {
        if (stop) l.release();
        else {
          loaded = l;
          setLib(l);
        }
      })
      .catch(() => live.current.fail());
    return () => {
      stop = true;
      loaded?.release();
    };
  }, [d.assets]);
  useEffect(() => {
    if (!d.scan) return;
    const previewUrl = URL.createObjectURL(d.scan);
    let closed = false;
    queueMicrotask(() => {
      if (!closed) preview({ previewUrl, local: true });
    });
    return () => {
      closed = true;
      URL.revokeObjectURL(previewUrl);
    };
  }, [d.scan]);
  const status = useCallback((s: { error?: string }) => {
    if (s.error) live.current.fail();
  }, []);
  useEffect(() => {
    const controls = (orbit.current = new OrbitControls(camera, gl.domElement));
    controls.maxPolarAngle = Math.PI * 0.94;
    controls.minDistance = 0.2;
    controls.maxDistance = 4500;
    const render = () => invalidate();
    controls.addEventListener("change", render);
    scene.add(root);
    return () => {
      controls.removeEventListener("change", render);
      controls.dispose();
      scene.remove(root);
    };
  }, [gl, camera, invalidate, root, scene]);
  useEffect(() => {
    const controls = orbit.current!;
    const { x, y, z } = focus.at;
    controls.target.set(x, z, -y);
    camera.position
      .copy(controls.target)
      .add((top ? new T.Vector3(0, 1, 0.0001) : new T.Vector3(-0.69, 0.55, 0.72)).multiplyScalar(focus.zoom));
    controls.update();
    invalidate();
  }, [top, focus, camera, invalidate]);
  useEffect(() => {
    const controls = orbit.current!;
    const base = new T.Group(),
      update = baseTiles(live.current.d.manifest.studio, base);
    const onChange = () => update(controls.target.x, -controls.target.z);
    root.add(base);
    onChange();
    controls.addEventListener("change", onChange);
    invalidate();
    return () => {
      controls.removeEventListener("change", onChange);
      root.remove(base);
      dispose(base);
    };
  }, [p.world, p.removed, camera, root, invalidate]);
  useEffect(() => {
    const ground = land(live.current.d.manifest.studio, lib);
    const lines = new T.GridHelper(p.span, Math.min(160, Math.ceil(p.span / 2)), 0x445848, 0x405e4e);
    lines.material.transparent = true;
    lines.material.opacity = 0.16;
    lines.rotation.x = Math.PI / 2;
    lines.position.z = 0.02;
    ground.add(lines);
    root.add(ground);
    invalidate();
    return () => {
      root.remove(ground);
      dispose(ground);
    };
  }, [p.strokes, p.world, p.atmosphere.water, p.relief, p.span, p.seed, lib, invalidate, root]);
  useEffect(() => {
    const lights = light(live.current.d.manifest.studio);
    root.add(lights);
    invalidate();
    return () => {
      root.remove(lights);
      dispose(lights);
    };
  }, [p.atmosphere, root, invalidate]);
  useEffect(() => {
    const { mesh, boxes } = resolveMapGeometry(live.current.d.manifest);
    const group = new T.Group(),
      m = new T.MeshBasicMaterial({ color: 0xff6935, wireframe: true });
    if (diagnostic && mesh) {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(mesh.vertices, 3));
      g.setIndex(mesh.indices);
      group.add(new T.Mesh(g, m));
    }
    for (const b of boxes) {
      const v = new T.Mesh(
        new T.BoxGeometry(2 * b.half.x, 2 * b.half.y, 2 * b.half.z),
        diagnostic
          ? m
          : new T.MeshStandardMaterial({ color: b.color, transparent: true, opacity: d.scan ? 0.22 : 1 }),
      );
      v.position.copy(b.position);
      if (b.rotation) v.quaternion.copy(b.rotation);
      group.add(v);
    }
    root.add(group);
    invalidate();
    return () => {
      root.remove(group);
      dispose(group);
      m.dispose();
    };
  }, [
    root,
    invalidate,
    d.manifest.boxes,
    d.manifest.mesh,
    d.manifest.transform,
    d.manifest.ground,
    d.scan,
    diagnostic,
  ]);
  useEffect(() => {
    const controls = orbit.current!;
    const all = parts(live.current.d.manifest.studio),
      active = all.filter((o) => ids.includes(o.id) && !o.locked);
    const group = new T.Group();
    let shapes: T.Group | undefined;
    try {
      group.add(
        objects(
          all.filter((o) => !active.includes(o)),
          lib,
          [],
          diagnostic,
        ),
      );
      if (active.length) shapes = objects(active, lib, ids, diagnostic);
      if (c)
        for (const g of [c.start, ...c.gates, c.finish])
          group.add(new T.ArrowHelper(vec(direction(g)), vec(g.position), 2, 0xff6611, 0.6, 0.4));
    } catch {
      live.current.fail();
    }
    root.add(group);
    invalidate();
    let end = () => {};
    if (shapes) {
      const pivot = active[0].position,
        resize = mode === "resize" ? resizeFrame(active) : undefined,
        handle = selectionHandle(shapes, pivot, resize?.frame);
      group.add(handle);
      const gizmo = new TransformControls(camera, gl.domElement);
      gizmo.setMode(mode === "move" ? "translate" : mode === "resize" ? "scale" : "rotate");
      gizmo.setSpace("local");
      gizmo.setSize(0.85);
      gizmo.translationSnap = snap || null;
      gizmo.rotationSnap = snap ? Math.PI / 12 : null;
      gizmo.attach(handle);
      scene.add(gizmo.getHelper());
      gizmo.addEventListener("change", () => invalidate());
      if (resize) gizmo.addEventListener("objectChange", () => resize.constrain(handle.scale));
      gizmo.addEventListener("mouseDown", () => {
        dragging.current = true;
        controls.enabled = false;
      });
      gizmo.addEventListener("mouseUp", () => {
        controls.enabled = true;
        requestAnimationFrame(() => {
          dragging.current = false;
        });
        live.current.change({
          move: point(handle.position.clone().sub(vec(pivot))),
          rotate: mode === "rotate" ? handle.quaternion.clone() : undefined,
          scale: point(handle.scale),
        });
      });
      end = () => {
        controls.enabled = true;
        dragging.current = false;
        scene.remove(gizmo.getHelper());
        gizmo.dispose();
      };
    }
    return () => {
      end();
      root.remove(group);
      dispose(group);
    };
  }, [scene, camera, gl, p.objects, c, diagnostic, lib, ids, mode, snap, root, invalidate]);
  const drawing = !!brush;
  useEffect(() => {
    const controls = orbit.current!;
    const el = gl.domElement,
      ray = new T.Raycaster(),
      plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    let start: PointerEvent | undefined, stroke: Stroke | undefined;
    const pointers = new Set<number>();
    const pointer = new T.Mesh(
      new T.RingGeometry(0.96, 1, 48),
      new T.MeshBasicMaterial({ color: 0xff7617, depthTest: false, side: T.DoubleSide }),
    );
    pointer.visible = false;
    pointer.renderOrder = 10;
    root.add(pointer);
    controls.mouseButtons.LEFT = drawing ? null : T.MOUSE.ROTATE;
    controls.touches.ONE = drawing ? null : T.TOUCH.ROTATE;
    function hit(e: PointerEvent) {
      const box = el.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - box.left) * 2) / box.width - 1,
          1 - ((e.clientY - box.top) * 2) / box.height,
        ),
        camera,
      );
      const found = ray
        .intersectObject(root, true)
        .find(
          (h) => h.object.userData.land || (!drawing && h.object instanceof T.Mesh && h.object !== pointer),
        );
      const v = found?.point ?? ray.ray.intersectPlane(plane, new T.Vector3());
      if (!v) return;
      const data = found?.object.userData;
      return {
        v: pointAt(v.x, -v.z, v.y),
        id: found?.instanceId === undefined ? data?.id : data?.ids?.[found.instanceId],
      };
    }
    function move(e: PointerEvent) {
      const brush = live.current.brush;
      if (!brush || pointers.size > 1) return;
      const at = hit(e)?.v;
      if (!at) return;
      pointer.visible = true;
      pointer.position.copy(at);
      pointer.scale.setScalar(brush.radius);
      invalidate();
      if (!start) return;
      stroke ??= { ...brush, level: at.z, points: [] };
      const last = stroke.points.at(-1);
      if (
        stroke.points.length < 256 &&
        (!last || Math.hypot(last[0] - at.x, last[1] - at.y) > brush.radius * 0.18)
      )
        stroke.points.push([at.x, at.y]);
    }
    function down(e: PointerEvent) {
      pointers.add(e.pointerId);
      if (pointers.size > 1) {
        stroke = start = undefined;
        return;
      }
      if (e.button === 0 && !dragging.current) {
        el.setPointerCapture(e.pointerId);
        start = e;
        move(e);
      }
    }
    function up(e: PointerEvent) {
      pointers.delete(e.pointerId);
      if (start && e.type !== "pointercancel" && !dragging.current) {
        if (stroke) live.current.painting(stroke);
        else if (Math.hypot(start.clientX - e.clientX, start.clientY - e.clientY) < 6) {
          const result = hit(e);
          if (result) live.current.hit(result.v, result.id, e.shiftKey);
        }
      }
      stroke = start = undefined;
    }
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      root.remove(pointer);
      dispose(pointer);
    };
  }, [camera, gl, root, drawing, invalidate]);
  const pins = useMemo(() => markers(p), [p]);
  useFrame(({ size }) => {
    camera.updateMatrixWorld();
    for (const m of pins) {
      const el = document.getElementById("pin-" + m.id);
      if (!el) continue;
      const v = new T.Vector3(m.position.x, m.position.z + 0.45, -m.position.y).project(camera);
      el.hidden = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) > 1;
      el.style.transform =
        "translate(-50%,-50%) translate(" +
        ((1 + v.x) * size.width) / 2 +
        "px," +
        ((1 - v.y) * size.height) / 2 +
        "px)";
    }
  });
  return (
    <>
      <color attach="background" args={[p.atmosphere.sky]} />
      <fogExp2 attach="fog" args={[p.atmosphere.sky, p.atmosphere.fog]} />
      {asset && d.scan && (
        <Suspense>
          <Spark asset={asset} map={d.manifest} level={1} onStatus={status} />
        </Suspense>
      )}
    </>
  );
}
export default function Stage(props: StageProps) {
  const p = props.d.manifest.studio,
    c = p.course,
    w = useWords();
  const [available] = useState(() => {
    const ctx = document.createElement("canvas").getContext("webgl2");
    ctx?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!ctx;
  });
  if (!available) return <Plan {...props} />;
  function pin(m: Marker, label: string) {
    return (
      <button key={m.id} id={"pin-" + m.id} className="st-pin" onClick={() => props.selectMarker(m)}>
        {label}
      </button>
    );
  }
  return (
    <>
      <Canvas
        frameloop="demand"
        dpr={[1, 1.5]}
        camera={{ fov: 48, near: 0.045, far: 7200 }}
        gl={{ antialias: true }}
      >
        <Workbench {...props} />
      </Canvas>
      {p.starts.map((m, i) =>
        c && vec(c.start.position).distanceTo(vec(m.position)) < 0.2
          ? null
          : pin(m, w("spawn") + " " + (i + 1)),
      )}
      {c && (
        <>
          {pin(c.start, w("start"))}
          {c.gates.map((m, i) => pin(m, String(i + 1)))}
          {pin(c.finish, w("finish"))}
        </>
      )}
    </>
  );
}
