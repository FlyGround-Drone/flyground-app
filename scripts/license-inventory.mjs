// Capture licenses from the actual lockfile/install, not package-name assumptions.
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const inventory = [], notices = ["FlyGround — Third-party notices\nProject-authored code is source-available under LICENSE.\n\nPX4 1.17.0 control libraries — BSD-3-Clause\n" + await readFile("vendor/px4/LICENSE", "utf8")];
const px4 = JSON.parse(await readFile("vendor/px4-source.json", "utf8"));
const px4Notices = new Set();
for (const name of Object.keys(px4.files)) {
  const source = await readFile(`vendor/px4/${name}`, "utf8");
  for (const block of source.match(/\/\*[\s\S]*?\*\//g) ?? []) {
    if (/Redistribution and use|Permission is hereby granted/.test(block)) px4Notices.add(block);
  }
}
notices.push(...px4Notices);
notices.push("\nBasis Universal transcoder, Binomial LLC. https://github.com/BinomialLLC/basis_universal\n" + await readFile("docs/licenses/basis-Apache-2.0.txt", "utf8"));
notices.push("\nManrope (Latin variable font)\n" + await readFile("docs/licenses/manrope-OFL.txt","utf8"));
notices.push("\nGenerated/adapted shadcn/ui Button and Dialog\n" + await readFile("docs/licenses/shadcn-MIT.txt", "utf8"));
for (const name of ["emscripten", "musl"]) notices.push(`\nWasm toolchain runtime: ${name}\n` + await readFile(`docs/licenses/${name}.txt`, "utf8"));
for (const name of ["spark-MIT", "spark-wasm-notices", "vdgs-MIT", "unity-gaussian-MIT"]) notices.push(`\nScan rendering / preparation: ${name}\n` + await readFile(`docs/licenses/${name}.txt`, "utf8"));
notices.push("\nDepth Anything 3 Small and Base, © 2025 ByteDance Ltd. and/or its affiliates. DINOv2, © Meta Platforms, Inc. and affiliates. Modified for four-view inference and half-precision weight storage. https://github.com/ByteDance-Seed/Depth-Anything-3\n" + await readFile("docs/licenses/da3-Apache-2.0.txt", "utf8"));
for (const name of ["onnxruntime-MIT", "onnxruntime-notices"])
  notices.push("\nONNX Runtime Web 1.31.1\n" + await readFile(`docs/licenses/${name}.txt`, "utf8"));
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev) continue;
  let pkg;
  try { pkg = JSON.parse(await readFile(`${path}/package.json`, "utf8")); } catch { continue; } // Optional other-platform binaries are not installed.
  const licenses = (await readdir(path)).filter(name => /^(licen[cs]e|copying|notice)(\.|$)/i.test(name));
  const hashes = {};
  for (const name of licenses) {
    try {
      const text = await readFile(`${path}/${name}`, "utf8");
      hashes[name] = createHash("sha256").update(text).digest("hex");
      notices.push(`\n\n--- ${pkg.name}@${pkg.version} / ${name} ---\n${text}`);
    } catch { /* A license directory is listed in the inventory for manual review. */ }
  }
  const reviewedLicense = pkg.name === "webgl-constants" && pkg.version === "1.1.1" && licenses.includes("LICENSE") ? "MIT (verified LICENSE; manifest omits license field)" : "UNKNOWN";
  inventory.push({ name: pkg.name, version: pkg.version, license: pkg.license ?? reviewedLicense, repository: pkg.repository?.url ?? pkg.repository ?? null, resolved: entry.resolved, integrity: entry.integrity, notices: hashes });
}
inventory.sort((a, b) => a.name.localeCompare(b.name));
await mkdir("docs", { recursive: true }); await mkdir("public", { recursive: true });
await writeFile("docs/dependencies.json", JSON.stringify({ source: "package-lock.json + installed package manifests", dependencies: inventory }, null, 2) + "\n");
await writeFile("public/open-source-notices.txt", notices.join("\n").split(/\r?\n/).map(line=>line.trimEnd()).join("\n"));
console.log(`Recorded ${inventory.length} installed production dependency licenses.`);
console.log("Missing SPDX metadata:", inventory.filter(x => x.license === "UNKNOWN").map(x => x.name));
