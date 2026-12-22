import { type BufferGeometry, LoadingManager, type Material, Mesh, Texture } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export async function loadModel(bytes: ArrayBuffer) {
  const manager = new LoadingManager().setURLModifier((url) => {
    if (!url.startsWith("blob:")) throw new Error("External model references are not allowed.");
    return url;
  });
  const { scene, scenes } = await new GLTFLoader(manager).parseAsync(bytes, "");
  // Distinct scenes may share geometries, materials and even the same decoded image.
  // Keep the entire asset alive until the displayed scene is detached.
  function dispose() {
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    const textures = new Set<Texture>();
    const images = new Set<unknown>();
    for (const root of scenes) {
      root.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        geometries.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material])
          materials.add(material);
      });
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      material.dispose();
    }
    for (const texture of textures) {
      images.add(texture.image);
      texture.dispose();
    }
    for (const image of images) {
      if (image && typeof image === "object" && "close" in image && typeof image.close === "function")
        image.close();
    }
  }
  return { scene, dispose };
}
