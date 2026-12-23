import { Mesh } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { DroneBuild } from "../drones/schema";
import { validateAircraftModel } from "@flyground/editor/modules/drones/model";
import { aircraft } from "./aircraft";

/** Bake only the static presentation. Simulation properties never come from the file. */
export async function exportAircraft(build: DroneBuild) {
  const root = aircraft(build.profile, true, build.camera.tilt);
  root.traverse((node) => {
    node.userData = {};
    if (node instanceof Mesh && node.visible) {
      if (!node.material.map) node.geometry.deleteAttribute("uv");
      node.geometry = mergeVertices(node.geometry);
    }
  });
  const result = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true });
  if (!(result instanceof ArrayBuffer)) throw new Error("Expected a binary model.");
  validateAircraftModel(result);
  return result;
}
