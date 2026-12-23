import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { access, mkdir, copyFile } from "node:fs/promises";
await access("public/firmware/controller.wasm").catch(() => {
  throw new Error("Firmware is missing. Run npm run setup:toolchain and npm run build:firmware first.");
});
await mkdir("public/worlds/v1",{recursive:true});
for(const ext of ["js","wasm"])await copyFile("node_modules/three/examples/jsm/libs/basis/basis_transcoder."+ext,"public/worlds/v1/basis_transcoder."+ext);
await build({
  entryPoints: [fileURLToPath(new URL("../src/modules/sim/simulation.worker.ts", import.meta.url))],
  outfile: "public/simulation-worker.mjs",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "chrome111",
  minify: true,
  plugins: [
    {
      name: "firmware-external",
      setup(build) {
        build.onResolve({ filter: /controller\.mjs$/ }, () => ({
          path: "./firmware/controller.mjs",
          external: true,
        }));
      },
    },
  ],
});

await import(pathToFileURL("packages/editor/scripts/build-editor.mjs"));
await import(pathToFileURL("packages/video/scripts/build-video.mjs"));
