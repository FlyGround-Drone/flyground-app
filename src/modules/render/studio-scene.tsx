"use client";
import { useEffect, useRef } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import { Color, FogExp2 } from "three";
import { baseTiles, dispose, fullScene, palette } from "@flyground/editor/modules/studio/scene";
import { unpack } from "@flyground/editor/modules/studio/library";
import type { MapProjectV3 } from "@flyground/editor/modules/studio/project";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";
export default function StudioScene({
  project,
  library,
  onStatus,
}: {
  project: MapProjectV3;
  library?: ArrayBuffer;
  onStatus: (s: ScanStatus) => void;
}) {
  const { scene, invalidate } = useThree(),
    tick = useRef<ReturnType<typeof baseTiles> | null>(null);
  useFrame(({ camera }) => tick.current?.(camera.position.x, -camera.position.z));
  useEffect(() => {
    let closed = false,
      remove = () => {};
    const background = scene.background,
      fog = scene.fog;
    void Promise.resolve()
      .then(() => palette(library ? unpack(library) : []))
      .then((lib) => {
        if (closed) return lib.release();
        try {
          const root = fullScene(project, lib);
          scene.add(root);
          scene.background = new Color(project.atmosphere.sky);
          scene.fog = new FogExp2(project.atmosphere.sky, project.atmosphere.fog);
          tick.current = baseTiles(project, root);
          remove = () => {
            tick.current = null;
            scene.remove(root);
            dispose(root);
            lib.release();
            scene.background = background;
            scene.fog = fog;
          };
          onStatus({ ready: true, text: "Geometric arena" });
          invalidate();
        } catch (e) {
          lib.release();
          throw e;
        }
      })
      .catch(() => {
        if (!closed)
          onStatus({
            ready: false,
            text: "",
            error: "Scenery could not load. Retry or use simple graphics.",
          });
      });
    return () => {
      closed = true;
      remove();
    };
  }, [scene, project, library, invalidate, onStatus]);
  return null;
}
