import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// One light rig for the thumbnails, the library and the workbench. The soft
// reflection cards pick out black mouldings, machined edges and coated lenses.
export function productLight(renderer: T.WebGLRenderer, scene: T.Scene, size: 64 | 256 = 64) {
  const studio = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  // Interactive views only need a small probe for these broad reflection cards.
  // The offline thumbnail pass amortizes a larger one over the whole fleet.
  const target = generator.fromScene(studio, 0.04, 0.1, 100, { size });
  studio.dispose();
  generator.dispose();
  scene.environment = target.texture;
  scene.environmentIntensity = 0.56;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 0.94;
  const key = new T.DirectionalLight("#fff5e8", 1.68);
  key.position.set(5, 6, 2);
  const rim = new T.DirectionalLight("#d3e6ff", 2.4);
  rim.position.set(-2, 3, -4);
  scene.add(key, rim, new T.HemisphereLight("#f0f7ff", "#ddd9d2", 0.55));
  return () => {
    scene.environment = null;
    target.dispose();
  };
}
