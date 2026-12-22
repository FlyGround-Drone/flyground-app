import { memo, useEffect, useRef } from "react";
import * as T from "three";
import { objects, dispose } from "@/modules/studio/scene";
import { buildKit, type Kit } from "@/modules/studio/kits";
// One shared renderer for every preview, including on devices with few contexts.
const images = new Map<Kit, HTMLCanvasElement>();
let renderer: T.WebGLRenderer | undefined;
let release: ReturnType<typeof setTimeout>;
function thumbnail(kind: Kit) {
  const copy = document.createElement("canvas");
  copy.width = 152;
  copy.height = 96;
  renderer ??= new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(152, 96);
  const scene = new T.Scene(),
    group = objects(buildKit(kind, 0, 0, 0)),
    bounds = new T.Box3().setFromObject(group);
  const span = bounds.getSize(new T.Vector3()).length() * 0.54;
  group.position.sub(bounds.getCenter(new T.Vector3()));
  const camera = new T.OrthographicCamera(-1.58 * span, 1.58 * span, span, -span, 0.01, 500);
  camera.up.set(0, 0, 1);
  camera.position.set(-80, -105, 65);
  camera.lookAt(0, 0, 0);
  const sun = new T.DirectionalLight("#fff5db", 2.4);
  sun.position.set(-1, -0.2, 1);
  scene.add(group, sun, new T.AmbientLight("#ffffff", 1.3));
  renderer.render(scene, camera);
  copy.getContext("2d")?.drawImage(renderer.domElement, 0, 0);
  dispose(group);
  clearTimeout(release);
  release = setTimeout(() => {
    renderer?.dispose();
    renderer = undefined;
  }, 1200);
  images.set(kind, copy);
  return copy;
}
export const KitIcon = memo(function KitIcon({ kind }: { kind: Kit }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    if (canvas.closest(".st-editor")?.querySelector(".st-plan")) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        canvas.getContext("2d")?.drawImage(images.get(kind) ?? thumbnail(kind), 0, 0);
        observer.disconnect();
      }
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [kind]);
  return <canvas aria-hidden ref={ref} width={152} height={96} />;
});
