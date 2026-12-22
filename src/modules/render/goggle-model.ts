import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { smooth } from "../osd/video";

// Pilot-facing view, millimetres. The eyepieces share one live video texture.
export function makeGoggles(lens: T.ShaderMaterial) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 1, 800),
    shell = new T.Group();
  scene.add(shell);
  const key = new T.DirectionalLight(0xffefd8, 2.25),
    edge = new T.DirectionalLight(0x9ec9ff, 3);
  key.position.set(-80, 120, 100);
  edge.position.set(65, 90, -110);
  scene.add(key, edge, new T.HemisphereLight(0xdce9ff, 0x765844, 1.3));
  const plastic = new T.MeshStandardMaterial({ color: 0x30363c, roughness: 0.45 });
  const black = new T.MeshStandardMaterial({ color: 0x11151c, roughness: 0.63 });
  const metal = new T.MeshStandardMaterial({ color: 0x67717c, metalness: 0.46, roughness: 0.35 });
  const foam = new T.MeshStandardMaterial({ color: 0x202126, roughness: 0.98 });
  const flecks = new Uint8Array(128 * 128);
  for (let i = 0; i < flecks.length; i++) flecks[i] = Math.random() * 255;
  const fabric = new T.DataTexture(flecks, 128, 128, T.RedFormat);
  fabric.wrapS = fabric.wrapT = T.RepeatWrapping;
  fabric.repeat.set(10, 2);
  fabric.needsUpdate = true;
  foam.bumpMap = fabric;
  foam.bumpScale = 0.16;
  function add(shape: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
    const part = new T.Mesh(shape, material);
    part.position.set(x, y, z);
    shell.add(part);
    return part;
  }
  // The cutout below the bridge follows the pilot's nose. Side cushions wrap back towards the temples.
  const contour = [
    [-79, 2],
    [-70, 28],
    [-43, 34],
    [0, 32],
    [43, 34],
    [70, 28],
    [79, 2],
    [70, -26],
    [36, -31],
    [20, -27],
    [12, -12],
    [0, -3],
    [-12, -12],
    [-20, -27],
    [-36, -31],
    [-70, -26],
  ];
  const rim = new T.CatmullRomCurve3(
    contour.map(([x, y]) => new T.Vector3(x, y, Math.pow(x / 80, 4) * 14)),
    true,
  );
  const face = new T.Shape(rim.getPoints(96).map((p) => new T.Vector2(p.x, p.y)));
  add(
    new T.ExtrudeGeometry(face, { depth: 22, bevelSize: 3, bevelThickness: 4, bevelSegments: 4 }),
    plastic,
    0,
    0,
    -29,
  );
  add(new T.TubeGeometry(rim, 112, 7, 16, true), foam, 0, 0, 6);
  add(new T.TubeGeometry(rim, 112, 7.3, 12, true), black, 0, 0, 1.5);
  add(new RoundedBoxGeometry(30, 5, 14, 2, 2), black, 0, 36, -21);
  for (const side of [-1, 1]) {
    const x = side * 34;
    add(new RoundedBoxGeometry(21, 8, 13, 2, 3), plastic, x, 37, -12);
    add(new T.CylinderGeometry(5, 5, 4, 24), metal, x, 42, -12);
    add(new RoundedBoxGeometry(15, 35, 15, 2, 4), black, side * 82, 1, -7);
    add(new RoundedBoxGeometry(7, 28, 40, 2, 3), foam, side * 87, 1, 4).rotation.y = -0.3 * side;
    add(new RoundedBoxGeometry(52, 49, 9, 3, 13), black, x, 1, -1);
    add(new T.CylinderGeometry(23, 24, 7, 56), plastic, x, 1, 6).rotation.x = Math.PI / 2;
    for (const [radius, thickness, z, material] of [
      [22, 1.7, 9, black],
      [20.7, 0.42, 10, metal],
      [19.9, 0.7, 10, black],
      [19, 0.38, 10, plastic],
    ] as const)
      add(new T.TorusGeometry(radius, thickness, 8, 64), material, x, 1, z);
    // Convex optical surface with planar UV coordinates, inverted in the lens shader.
    const glass = new T.CircleGeometry(19, 64);
    const pos = glass.attributes.position;
    pos.setZ(0, 2.6);
    add(glass, lens, x, 1, 9.7);
    for (const y of [-20, 21]) {
      add(new T.CircleGeometry(1.7, 16), metal, side * 63, y, -1);
      add(new RoundedBoxGeometry(2.2, 0.42, 0.4, 1, 0.1), black, side * 63, y, -0.8).rotation.z = side * 0.52;
    }
  }
  return {
    scene,
    camera,
    position(p: number, aspect: number) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const raise = smooth(0, 0.49, p),
        fit = smooth(0.35, 1, p),
        nod = Math.sin(p * Math.PI);
      const start = Math.max(138, 208 / aspect);
      const depth = T.MathUtils.lerp(start, 34, fit);
      camera.position.set(2 * nod, 3 * nod, 0);
      camera.rotation.set(-0.09 * nod, 0.025 * nod, 0.03 * nod);
      shell.position.set(
        -16 * (1 - raise) + 3 * Math.sin(6 * p),
        -depth * (1 - raise) * 1.12 - 0.085 * depth * nod,
        -depth,
      );
      shell.rotation.set(
        0.36 * (1 - raise) + 0.04 * nod,
        0.18 * (1 - fit),
        -0.2 * (1 - raise) + 0.04 * Math.sin(5 * p),
      );
    },
    dispose() {
      shell.traverse((node) => {
        if (node instanceof T.Mesh) node.geometry.dispose();
      });
      [plastic, black, metal, foam, fabric, lens].forEach((m) => m.dispose());
    },
  };
}
