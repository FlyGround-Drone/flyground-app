import { mkdir, copyFile } from "node:fs/promises";
await mkdir("public/studio", { recursive: true });
for (const file of ["manifold.js", "manifold.wasm"])
  await copyFile("node_modules/manifold-3d/" + file, "public/studio/" + file);
