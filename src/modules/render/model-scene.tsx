"use client";
import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { Group, Quaternion, Vector3 } from "three";
import { loadModel } from "@flyground/editor/modules/render/load-model";
import { alignmentQuaternion, IDENTITY_TRANSFORM } from "@flyground/editor/modules/maps/geometry";
import { enuToView } from "@flyground/editor/modules/sim/math";
import type { MapManifest } from "../sim/contracts";
import type { ScanStatus } from "@flyground/editor/modules/render/spark-scene";

export default function ModelScene({
  bytes,
  map,
  onStatus,
}: {
  bytes: ArrayBuffer;
  map: MapManifest;
  onStatus: (status: ScanStatus) => void;
}) {
  const { scene, invalidate } = useThree(),
    group = useRef<Group>(null);
  useEffect(() => {
    const t = map.transform ?? IDENTITY_TRANSFORM,
      q = alignmentQuaternion(t),
      root = group.current!;
    root.quaternion
      .setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
      .multiply(new Quaternion(q.x, q.y, q.z, q.w));
    root.position.set(...enuToView(t.offset));
    root.scale.setScalar(t.scale);
    invalidate();
  }, [map, invalidate]);
  useEffect(() => {
    let cancelled = false,
      model: Awaited<ReturnType<typeof loadModel>> | undefined;
    const root = group.current!;
    onStatus({ ready: false, text: "Preparing preview…" });
    void loadModel(bytes)
      .then((loaded) => {
        if (cancelled) return loaded.dispose();
        model = loaded;
        root.add(model.scene);
        invalidate();
        onStatus({ ready: true, text: "3D model" });
      })
      .catch(() => {
        if (!cancelled)
          onStatus({ ready: false, text: "", error: "Choose a static GLB with embedded textures." });
      });
    return () => {
      cancelled = true;
      if (model) {
        root.remove(model.scene);
        model.dispose();
      }
    };
  }, [bytes, scene, invalidate, onStatus]);
  return <group ref={group} />;
}
