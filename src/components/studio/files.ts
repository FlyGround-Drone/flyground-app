import { validateMapFile } from "@/modules/maps/assets";
import { MAX_SCAN_BYTES } from "@/modules/maps/schema";
import { download, restore, type Draft } from "@/modules/studio/drafts";
import { pack, unpack } from "@/modules/studio/library";
import { embed, importPieces } from "@/modules/studio/models";
import { key } from "@/modules/studio/project";
import { dispose, fullScene, palette } from "@/modules/studio/scene";
import type { Vec3 } from "@/modules/maps/contracts";

export async function insert(d: Draft, files: File[], at: Vec3) {
  const file = files.find((f) => /\.gltf$/i.test(f.name)) ?? files[0];
  if (/\.json$/i.test(file.name)) return restore(file);
  if (files.reduce((n, f) => n + f.size, 0) > MAX_SCAN_BYTES) throw Error("budget");
  if (/\.obj$/i.test(file.name)) {
    const { readCollisionFile, softwarePreview } = await import("@/modules/maps/import"),
      mesh = await readCollisionFile(file);
    return { ...d, manifest: { ...d.manifest, mesh, softwareMesh: await softwarePreview(mesh) } };
  }
  const image = /\.(png|jpe?g)$/i.test(file.name);
  const data = /\.gltf$/i.test(file.name) ? await embed(files) : await file.arrayBuffer();
  if (/\.(glb|gltf)$/i.test(file.name) || image) {
    const imported = image ? undefined : await importPieces(data, at);
    const assets: Draft["assets"] = [
      ...d.assets,
      imported?.asset ?? { id: key(), type: /\.png$/i.test(file.name) ? "png" : "jpeg", data },
    ];
    unpack(await pack(assets).arrayBuffer());
    const p = d.manifest.studio;
    return {
      ...d,
      assets,
      manifest: { ...d.manifest, studio: { ...p, objects: [...p.objects, ...(imported?.objects ?? [])] } },
    };
  }
  const kind = /\.wav$/i.test(file.name) ? "audio" : /\.webp$/i.test(file.name) ? "cover" : "scan";
  validateMapFile(kind, data);
  return { ...d, [kind]: file };
}

export async function glb(d: Draft) {
  const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
  const lib = await palette(d.assets);
  const scene = fullScene(d.manifest.studio, lib, false, false);
  try {
    scene.remove(scene.children.at(-1)!);
    scene.updateMatrixWorld(true);
    const bytes = await new GLTFExporter().parseAsync(scene, {
      binary: true,
      trs: false,
      maxTextureSize: 4096,
    });
    download(new Blob([bytes as ArrayBuffer]), d.manifest.name + ".glb");
  } finally {
    dispose(scene);
    lib.release();
  }
}
