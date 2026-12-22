import { type Piece, key, pointAt } from "./project";
export const kits = [
  "box",
  "cylinder",
  "ball",
  "cone",
  "wall",
  "floor",
  "roof",
  "ramp",
  "stairs",
  "door",
  "window",
  "hangar",
  "house",
  "tower",
  "desk",
  "chair",
  "bed",
  "shelf",
  "container",
  "car",
  "tree",
  "fir",
  "rock",
  "arch",
  "tunnel",
  "slalom",
  "barrier",
  "ring",
] as const;
export type Kit = (typeof kits)[number];
export function buildKit(kind: Kit, x: number, y: number, z: number, yaw = 0) {
  const items: Piece[] = [],
    group = key(),
    a = (yaw * Math.PI) / 180,
    wood = "#b58a62",
    steel = "#526875",
    white = "#e6dfcd",
    orange = "#ee743e",
    dark = "#313f44";
  function put(
    dx: number,
    dy: number,
    dz: number,
    w: number,
    d: number,
    h: number,
    color = white,
    shape: Piece["kind"] = "box",
    pitch = 0,
    roll = 0,
  ) {
    items.push({
      id: key(),
      kind: shape,
      position: pointAt(
        x + dx * Math.cos(a) - dy * Math.sin(a),
        y + dx * Math.sin(a) + dy * Math.cos(a),
        z + dz,
      ),
      dimensions: pointAt(w, d, h),
      color,
      yaw,
      roll,
      pitch,
      collision: "shape",
      group,
    });
  }
  function arch(at: number, width = 3, h = 3) {
    for (const s of [-1, 1]) put(at, (s * width) / 2, h / 2, 0.22, 0.22, h, orange);
    put(at, 0, h, 0.22, width + 0.22, 0.22, white);
  }
  switch (kind) {
    case "wall":
      put(0, 0, 1.5, 0.2, 5, 3);
      break;
    case "floor":
      put(0, 0, 0.1, 5, 5, 0.2, wood);
      break;
    case "roof":
      for (const s of [-1, 1]) put(0, 1.25 * s, 0.65, 6, 2.9, 0.2, "#a65c44", "box", 0, -s * 24);
      break;
    case "ramp":
      put(0, 0, 1, 6, 3, 0.18, steel, "box", 19);
      break;
    case "stairs":
      for (let i = 0; i < 10; i++) put(i * 0.3 - 1.5, 0, (i + 1) * 0.12, 0.3, 2, (i + 1) * 0.24, wood);
      break;
    case "door":
    case "window":
      for (const s of [-1, 1]) put(0, 1.5 * s, 1.5, 0.25, 1.8, 3);
      put(0, 0, 2.7, 0.25, 1.2, 0.6);
      if (kind === "window") put(0, 0, 0.55, 0.25, 1.2, 1.1);
      break;
    case "hangar":
      for (const s of [-1, 1]) {
        put(0, s * 8, 3, 26, 0.18, 6, "#889b9f");
        put(0, s * 4, 7.4, 26.8, 8.7, 0.22, steel, "box", 0, -s * 19);
        for (let i = -12; i <= 12; i += 4) {
          put(i, s * 7.7, 3, 0.25, 0.35, 6, orange);
          put(i, s * 3.9, 7.1, 0.22, 8.3, 0.24, white, "box", 0, -s * 19);
        }
        put(s * 12.9, 0, 5.7, 0.25, 16, 0.6, steel);
      }
      put(0, 0, -0.08, 26, 16, 0.16, "#9da4a0");
      break;
    case "house":
      put(0, 0, 0.04, 10, 8, 0.08, wood);
      for (const s of [-1, 1]) {
        put(0, s * 4, 1.6, 10, 0.2, 3.2);
        put(s * 5, 2.6, 1.6, 0.2, 3, 3.2);
        put(s * 5, -2.6, 1.6, 0.2, 3, 3.2);
        put(s * 5, 0, 2.9, 0.2, 2.2, 0.6);
        put(0, 2 * s, 4, 10.8, 4.6, 0.2, "#a65c44", "box", 0, -s * 22);
      }
      put(0, 2.2, 1.6, 0.2, 3.6, 3.2);
      put(0, -2.8, 1.6, 0.2, 2.4, 3.2);
      break;
    case "tower":
      for (let i = 0; i < 7; i++) {
        put(0, 0, 3 * i + 0.1, 9, 9, 0.2);
        for (const s of [-4, 4]) for (const d of [-4, 4]) put(s, d, 3 * i + 1.5, 0.4, 0.4, 3, steel);
      }
      break;
    case "chair":
    case "desk": {
      const w = kind === "desk" ? 1.8 : 0.54,
        h = kind === "desk" ? 0.8 : 0.48;
      put(0, 0, h, w, 0.65, 0.08, wood);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) put(i * (w / 2 - 0.06), j * 0.25, h / 2, 0.06, 0.06, h, steel);
      if (kind === "chair") put(0, 0.29, 0.8, 0.54, 0.06, 0.65, wood);
      break;
    }
    case "bed":
      put(0, 0, 0.25, 2, 1.4, 0.5, wood);
      put(0, 0, 0.6, 2, 1.4, 0.2);
      put(-0.75, 0, 0.77, 0.48, 1.18, 0.14, "#d8e8ec");
      break;
    case "shelf":
      for (const i of [-1, 1]) put(i * 0.78, 0, 1, 0.08, 0.56, 2, steel);
      for (let i = 0; i < 5; i++) put(0, 0, 0.15 + i * 0.45, 1.6, 0.56, 0.08, wood);
      break;
    case "container":
      put(0, 0, 1.3, 6, 2.4, 2.6, "#ac513c");
      for (const i of [-1, 1])
        for (let j = -2.9; j < 3; j += 0.45) put(j, 1.2 * i, 1.3, 0.09, 0.08, 2.6, "#863f31");
      break;
    case "car":
      put(0, 0, 0.63, 4, 1.8, 0.7, orange);
      put(-0.2, 0, 1.18, 2, 1.65, 0.56, steel);
      for (const i of [-1, 1])
        for (const j of [-1, 1]) put(i * 1.25, j * 0.85, 0.35, 0.7, 0.7, 0.22, dark, "cylinder", 0, 90);
      break;
    case "tree":
    case "fir":
      put(0, 0, 1.7, 0.38, 0.38, 3.4, "#725337", "cylinder");
      put(
        0,
        0,
        4,
        3.7,
        3.7,
        kind === "tree" ? 3.7 : 5,
        kind === "tree" ? "#6b924d" : "#355d49",
        kind === "tree" ? "ball" : "cone",
      );
      break;
    case "rock":
      put(0, 0, 0.35, 1.55, 1.55, 1.55, "#827e75", "ball");
      break;
    case "barrier":
      for (const i of [-1, 1]) put(0, i * 1.4, 0.55, 0.14, 0.14, 1.1, dark);
      put(0, 0, 0.85, 0.18, 3, 0.4, orange);
      break;
    case "arch":
      arch(0);
      break;
    case "tunnel":
      for (let i = -3; i <= 3; i++) arch(i);
      break;
    case "slalom":
      for (let i = -2; i <= 2; i++) put(3 * i, 0, 1.8, 0.26, 0.26, 3.6, orange, "cylinder");
      break;
    case "ring":
      for (let i = 0; i < 16; i++) {
        const t = (i * Math.PI) / 8;
        put(
          0,
          1.5 * Math.cos(t),
          1.6 + 1.5 * Math.sin(t),
          0.2,
          0.18,
          0.61,
          i % 2 ? white : orange,
          "box",
          0,
          i * 22.5,
        );
      }
      break;
    default:
      put(0, 0, 1, 2, 2, 2, kind === "box" ? wood : steel, kind);
  }
  return items.map((o) => (items.length === 1 ? { ...o, group: undefined } : o));
}
